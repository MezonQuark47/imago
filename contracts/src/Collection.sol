// SPDX-License-Identifier: AGPL-3.0-or-later
pragma solidity 0.8.33;

import {CodeStorage} from './CodeStorage.sol';
import {IEditionMarket, IEditions, Terms} from './IEditions.sol';
import {MarketApproved} from './MarketApproved.sol';
import {Ownable} from '@openzeppelin/contracts/access/Ownable.sol';
import {Initializable} from '@openzeppelin/contracts/proxy/utils/Initializable.sol';
import {ERC721} from '@openzeppelin/contracts/token/ERC721/ERC721.sol';
import {ERC2981} from '@openzeppelin/contracts/token/common/ERC2981.sol';
import {Base64} from '@openzeppelin/contracts/utils/Base64.sol';
import {Strings} from '@openzeppelin/contracts/utils/Strings.sol';

/// @title Collection
/// @notice One artist's tokens. A minted work can never be changed, and its picture can live on the chain itself
contract Collection is IEditions, MarketApproved, ERC2981, Ownable, Initializable {
  using Strings for string;
  using Strings for uint256;

  struct Details {
    string name;
    string symbol;
    string description;
    string cover;
    string folder;
  }

  struct Trait {
    string name;
    string value;
  }

  // `image` is a link, or the MIME type of the file that is minted along.
  struct Work {
    string name;
    string description;
    string image;
    Trait[] traits;
  }

  // How many copies there can ever be, or 0 for as many as are sold before `closesAt`. Without a price it is not listed.
  struct Release {
    uint32 limit;
    uint48 closesAt;
    Terms terms;
  }

  struct Edition {
    uint32 limit;
    uint32 minted;
    uint48 closesAt;
    string name;
    string metadata;
    address[] file;
  }

  struct Copy {
    uint128 editionId;
    uint128 number;
  }

  uint96 public constant MAX_ROYALTY_BPS = 1000;

  uint256 public totalSupply;
  uint256 public editionCount;

  Details private _details;
  mapping(uint256 tokenId => string) private _metadata;
  mapping(uint256 tokenId => address[]) private _files;
  mapping(uint256 editionId => Edition) private _editions;
  mapping(uint256 tokenId => Copy) public copies;

  event Minted(uint256 indexed tokenId, Work work, address[] file);
  event EditionPublished(uint256 indexed editionId, Work work, address[] file, uint256 limit, uint256 closesAt);
  event CopiesMinted(uint256 indexed editionId, uint256 firstTokenId, uint256 firstNumber, uint256 count);
  event FolderUpdated(string folder);
  event BatchMetadataUpdate(uint256 fromTokenId, uint256 toTokenId);

  error RoyaltyTooHigh();
  error FolderMissing();
  error EditionEndless();
  error EditionClosed();
  error SoldOut();

  constructor(address market_) ERC721('', '') MarketApproved(market_) Ownable(msg.sender) {
    _disableInitializers();
  }

  function initialize(
    address initialOwner,
    address artist,
    uint96 royaltyBps,
    Details calldata details
  ) external initializer {
    _transferOwnership(initialOwner);
    _setRoyalty(artist, royaltyBps);
    _details = details;
  }

  function mint(address to, Work calldata work, bytes[] calldata file) external onlyOwner returns (uint256 tokenId) {
    tokenId = ++totalSupply;
    address[] memory parts = _write(file);
    _metadata[tokenId] = string.concat('{"name":"', work.name.escapeJSON(), _describe(work, parts.length != 0));
    if (parts.length != 0) _files[tokenId] = parts;
    _mint(to, tokenId);
    emit Minted(tokenId, work, parts);
  }

  function publishEdition(
    Work calldata work,
    bytes[] calldata file,
    Release calldata release
  ) external onlyOwner returns (uint256 editionId) {
    if (release.limit == 0 && release.closesAt == 0) revert EditionEndless();
    if (release.closesAt != 0 && release.closesAt <= block.timestamp) revert EditionClosed();
    editionId = ++editionCount;
    address[] memory parts = _write(file);
    uint32 limit = release.limit == 0 ? type(uint32).max : release.limit;
    _editions[editionId] =
      Edition(limit, 0, release.closesAt, work.name.escapeJSON(), _describe(work, parts.length != 0), parts);
    emit EditionPublished(editionId, work, parts, release.limit, release.closesAt);
    if (release.terms.price != 0) IEditionMarket(market).listEdition(address(this), editionId, release.terms);
  }

  function mintCopies(address to, uint256 editionId, uint256 count) external returns (uint256 firstTokenId) {
    if (msg.sender != market) _checkOwner();
    Edition storage edition = _editions[editionId];
    (uint256 minted, uint256 closesAt) = (edition.minted, edition.closesAt);
    if (closesAt != 0 && block.timestamp >= closesAt) revert EditionClosed();
    if (count > edition.limit - minted) revert SoldOut();
    edition.minted = uint32(minted + count);
    firstTokenId = totalSupply + 1;
    totalSupply += count;
    emit CopiesMinted(editionId, firstTokenId, minted + 1, count);
    for (uint256 i; i < count; ++i) {
      copies[firstTokenId + i] = Copy(uint128(editionId), uint128(minted + 1 + i));
      _mint(to, firstTokenId + i);
    }
  }

  function mintSeries(address to, uint256 count) external onlyOwner {
    if (bytes(_details.folder).length == 0) revert FolderMissing();
    uint256 tokenId = totalSupply;
    totalSupply = tokenId + count;
    for (uint256 i; i < count; ++i) {
      _mint(to, ++tokenId);
    }
  }

  function setFolder(string calldata newFolder) external onlyOwner {
    _details.folder = newFolder;
    emit FolderUpdated(newFolder);
    emit BatchMetadataUpdate(1, type(uint256).max);
  }

  function setRoyalty(address receiver, uint96 royaltyBps) external onlyOwner {
    _setRoyalty(receiver, royaltyBps);
  }

  function name() public view override returns (string memory) {
    return _details.name;
  }

  function symbol() public view override returns (string memory) {
    return _details.symbol;
  }

  function folder() external view returns (string memory) {
    return _details.folder;
  }

  function editions(uint256 editionId) external view returns (uint256 limit, uint256 minted, uint256 closesAt) {
    Edition storage edition = _editions[editionId];
    return (edition.limit, edition.minted, edition.closesAt);
  }

  function tokenURI(uint256 tokenId) public view override returns (string memory) {
    _requireOwned(tokenId);
    Copy memory copy = copies[tokenId];
    if (copy.editionId != 0) {
      Edition storage edition = _editions[copy.editionId];
      string memory start = string.concat('{"name":"', edition.name, ' #', uint256(copy.number).toString());
      return _compose(string.concat(start, edition.metadata), edition.file);
    }
    string memory metadata = _metadata[tokenId];
    if (bytes(metadata).length == 0) return string.concat(_details.folder, tokenId.toString(), '.json');
    return _compose(metadata, _files[tokenId]);
  }

  function contractURI() external view returns (string memory) {
    Details memory details = _details;
    return _toDataURI(
      string.concat(
        '{"name":"',
        details.name.escapeJSON(),
        '","symbol":"',
        details.symbol.escapeJSON(),
        '","description":"',
        details.description.escapeJSON(),
        '","image":"',
        details.cover.escapeJSON(),
        '"}'
      )
    );
  }

  function supportsInterface(bytes4 interfaceId) public view override(ERC721, ERC2981) returns (bool) {
    return interfaceId == 0x49064906 || super.supportsInterface(interfaceId);
  }

  function _setRoyalty(address receiver, uint96 royaltyBps) private {
    if (royaltyBps > MAX_ROYALTY_BPS) revert RoyaltyTooHigh();
    _setDefaultRoyalty(receiver, royaltyBps);
  }

  function _write(bytes[] calldata file) private returns (address[] memory parts) {
    parts = new address[](file.length);
    for (uint256 i; i < file.length; ++i) {
      parts[i] = CodeStorage.write(file[i]);
    }
  }

  function _compose(string memory metadata, address[] memory parts) private view returns (string memory) {
    if (parts.length == 0) return _toDataURI(string.concat(metadata, '"}'));
    bytes memory file;
    for (uint256 i; i < parts.length; ++i) {
      file = bytes.concat(file, CodeStorage.read(parts[i]));
    }
    return _toDataURI(string.concat(metadata, ';base64,', Base64.encode(file), '"}'));
  }

  // Starts after the name and ends inside the image value. A copy adds its number to the one and its file to the other.
  function _describe(Work calldata work, bool embedded) private pure returns (string memory) {
    string memory traits;
    for (uint256 i; i < work.traits.length; ++i) {
      traits = string.concat(
        traits,
        i == 0 ? '{"trait_type":"' : ',{"trait_type":"',
        work.traits[i].name.escapeJSON(),
        '","value":"',
        work.traits[i].value.escapeJSON(),
        '"}'
      );
    }
    return string.concat(
      '","description":"',
      work.description.escapeJSON(),
      '","attributes":[',
      traits,
      '],"image":"',
      embedded ? 'data:' : '',
      work.image.escapeJSON()
    );
  }

  function _toDataURI(string memory json) private pure returns (string memory) {
    return string.concat('data:application/json;base64,', Base64.encode(bytes(json)));
  }
}
