// SPDX-License-Identifier: AGPL-3.0-or-later
pragma solidity 0.8.33;

import {CodeStorage} from './CodeStorage.sol';
import {MarketApproved} from './MarketApproved.sol';
import {Ownable} from '@openzeppelin/contracts/access/Ownable.sol';
import {Initializable} from '@openzeppelin/contracts/proxy/utils/Initializable.sol';
import {ERC721} from '@openzeppelin/contracts/token/ERC721/ERC721.sol';
import {ERC2981} from '@openzeppelin/contracts/token/common/ERC2981.sol';
import {Base64} from '@openzeppelin/contracts/utils/Base64.sol';
import {Strings} from '@openzeppelin/contracts/utils/Strings.sol';

/// @title Collection
/// @notice One artist's tokens. A minted work can never be changed, and its picture can live on the chain itself
contract Collection is MarketApproved, ERC2981, Ownable, Initializable {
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

  uint96 public constant MAX_ROYALTY_BPS = 1000;

  uint256 public totalSupply;

  Details private _details;
  mapping(uint256 tokenId => string) private _metadata;
  mapping(uint256 tokenId => address[]) private _files;

  event Minted(uint256 indexed tokenId, Work work, address[] file);
  event FolderUpdated(string folder);
  event BatchMetadataUpdate(uint256 fromTokenId, uint256 toTokenId);

  error RoyaltyTooHigh();
  error FolderMissing();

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
    address[] memory parts = new address[](file.length);
    for (uint256 i; i < file.length; ++i) {
      parts[i] = CodeStorage.write(file[i]);
    }
    _metadata[tokenId] = _describe(work, parts.length != 0);
    if (parts.length != 0) _files[tokenId] = parts;
    _mint(to, tokenId);
    emit Minted(tokenId, work, parts);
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

  function tokenURI(uint256 tokenId) public view override returns (string memory) {
    _requireOwned(tokenId);
    string memory metadata = _metadata[tokenId];
    if (bytes(metadata).length == 0) return string.concat(_details.folder, tokenId.toString(), '.json');
    address[] memory parts = _files[tokenId];
    if (parts.length == 0) return _toDataURI(string.concat(metadata, '"}'));
    bytes memory file;
    for (uint256 i; i < parts.length; ++i) {
      file = bytes.concat(file, CodeStorage.read(parts[i]));
    }
    return _toDataURI(string.concat(metadata, ';base64,', Base64.encode(file), '"}'));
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

  // Ends inside the image value, so that a file can be appended to it when the token is read.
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
      '{"name":"',
      work.name.escapeJSON(),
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
