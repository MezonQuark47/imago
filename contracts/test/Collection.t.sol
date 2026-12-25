// SPDX-License-Identifier: AGPL-3.0-or-later
pragma solidity 0.8.33;

import {CodeStorage} from '../src/CodeStorage.sol';
import {Collection} from '../src/Collection.sol';
import {CollectionFactory} from '../src/CollectionFactory.sol';
import {Terms} from '../src/IEditions.sol';
import {Market} from '../src/Market.sol';
import {Initializable} from '@openzeppelin/contracts/proxy/utils/Initializable.sol';
import {Base64} from '@openzeppelin/contracts/utils/Base64.sol';
import {Test} from 'forge-std/Test.sol';

contract CollectionTest is Test {
  Market market;
  CollectionFactory factory;
  address sara = makeAddr('sara');
  address omar = makeAddr('omar');

  function setUp() public {
    vm.warp(1_800_000_000);
    market = new Market(address(this), makeAddr('treasury'));
    factory = new CollectionFactory(address(market));
    vm.deal(omar, 100 ether);
  }

  function test_CreateAndMint() public {
    bytes[] memory file = new bytes[](2);
    file[0] = 'first half, ';
    file[1] = 'second half';
    vm.prank(sara);
    Collection made = factory.createAndMint(_details('Dunes'), 500, _work('Dawn'), file);
    assertEq(made.owner(), sara);
    assertEq(made.ownerOf(1), sara);
    assertEq(made.name(), 'Dunes');
    assertEq(made.symbol(), 'DUN');
    assertEq(made.totalSupply(), 1);
    (address artist, uint256 royalty) = made.royaltyInfo(1, 1 ether);
    assertEq(artist, sara);
    assertEq(royalty, 0.05 ether);

    string memory json = _decode(made.tokenURI(1));
    assertEq(vm.parseJsonString(json, '.name'), 'Dawn');
    assertEq(vm.parseJsonString(json, '.description'), 'Says "hello"\nand more \\ here');
    assertEq(vm.parseJsonString(json, '.attributes[0].trait_type'), 'Hour');
    assertEq(vm.parseJsonString(json, '.attributes[1].value'), 'Glass');
    assertEq(
      vm.parseJsonString(json, '.image'),
      string.concat('data:image/webp;base64,', Base64.encode('first half, second half'))
    );
    json = _decode(made.contractURI());
    assertEq(vm.parseJsonString(json, '.name'), 'Dunes');
    assertEq(vm.parseJsonString(json, '.image'), 'https://example.org/cover.png');
  }

  function test_MintWithALink() public {
    vm.startPrank(sara);
    Collection made = factory.create(_details('Dunes'), 0);
    Collection.Work memory work = _work('Dusk');
    work.image = 'https://example.org/dusk.png';
    delete work.traits;
    made.mint(omar, work, new bytes[](0));
    vm.stopPrank();
    string memory json = _decode(made.tokenURI(1));
    assertEq(vm.parseJsonString(json, '.image'), 'https://example.org/dusk.png');
    assertEq(made.ownerOf(1), omar);
  }

  function test_MintSeries() public {
    Collection.Details memory details = _details('Set');
    details.folder = 'ipfs://folder/';
    vm.startPrank(sara);
    Collection made = factory.create(details, 0);
    made.mintSeries(sara, 3);
    made.mint(sara, _work('By hand'), new bytes[](0));
    assertEq(made.totalSupply(), 4);
    assertEq(made.tokenURI(3), 'ipfs://folder/3.json');
    made.setFolder('https://example.org/');
    assertEq(made.tokenURI(3), 'https://example.org/3.json');
    assertEq(vm.parseJsonString(_decode(made.tokenURI(4)), '.name'), 'By hand');
    vm.expectRevert();
    made.tokenURI(5);

    Collection bare = factory.create(_details('Bare'), 0);
    vm.expectRevert(Collection.FolderMissing.selector);
    bare.mintSeries(sara, 1);
    vm.stopPrank();
  }

  function test_OnlyTheArtistControlsTheCollection() public {
    vm.prank(sara);
    Collection made = factory.create(_details('Dunes'), 0);
    vm.startPrank(omar);
    vm.expectRevert();
    made.mint(omar, _work('Fake'), new bytes[](0));
    vm.expectRevert();
    made.mintSeries(omar, 1);
    vm.expectRevert();
    made.setFolder('x');
    vm.expectRevert();
    made.setRoyalty(omar, 1000);
    vm.expectRevert(Initializable.InvalidInitialization.selector);
    made.initialize(omar, omar, 0, _details('Mine'));
    vm.stopPrank();
    Collection implementation = Collection(factory.implementation());
    vm.expectRevert(Initializable.InvalidInitialization.selector);
    implementation.initialize(omar, omar, 0, _details('Mine'));
    vm.expectRevert();
    vm.prank(address(factory));
    made.mint(omar, _work('Fake'), new bytes[](0));
  }

  function test_RoyaltyIsCapped() public {
    vm.startPrank(sara);
    vm.expectRevert(Collection.RoyaltyTooHigh.selector);
    factory.create(_details('Greedy'), 1001);
    Collection made = factory.create(_details('Fair'), 1000);
    vm.expectRevert(Collection.RoyaltyTooHigh.selector);
    made.setRoyalty(sara, 1001);
    made.setRoyalty(omar, 250);
    (address artist, uint256 royalty) = made.royaltyInfo(1, 1 ether);
    assertEq(artist, omar);
    assertEq(royalty, 0.025 ether);
  }

  function test_SellingNeedsNoApprovalUntilRevoked() public {
    vm.startPrank(sara);
    Collection made = factory.createAndMint(_details('Dunes'), 500, _work('Dawn'), new bytes[](0));
    assertTrue(made.isApprovedForAll(sara, address(market)));
    assertFalse(made.isApprovedForAll(sara, omar));
    Market.ListingInput[] memory inputs = new Market.ListingInput[](1);
    Terms memory terms = Terms(1 ether, 1 ether, 0, 0, uint48(block.timestamp + 1 days));
    inputs[0] = Market.ListingInput(address(made), 1, address(0), terms);
    market.list(inputs);

    made.setApprovalForAll(address(market), false);
    assertFalse(made.isApprovedForAll(sara, address(market)));
    vm.expectRevert(Market.MarketNotApproved.selector);
    market.list(inputs);
    vm.stopPrank();

    Market.Purchase[] memory purchases = new Market.Purchase[](1);
    purchases[0] = Market.Purchase(address(made), 1, 1 ether);
    vm.prank(omar);
    vm.expectRevert();
    market.buy{value: 1 ether}(purchases);

    vm.prank(sara);
    made.setApprovalForAll(address(market), true);
    vm.prank(omar);
    market.buy{value: 1 ether}(purchases);
    assertEq(made.ownerOf(1), omar);
    assertEq(sara.balance, 0.99 ether);
  }

  function testFuzz_CodeStorageKeepsEveryByte(bytes memory data) public {
    assertEq(CodeStorage.read(CodeStorage.write(data)), data);
  }

  function test_CodeStorageLimits() public {
    bytes memory largest = new bytes(CodeStorage.MAX_SIZE);
    largest[largest.length - 1] = 0x7f;
    assertEq(CodeStorage.read(CodeStorage.write(largest)), largest);
    vm.expectRevert(abi.encodeWithSelector(CodeStorage.FileTooLarge.selector, CodeStorage.MAX_SIZE + 1));
    this.write(new bytes(CodeStorage.MAX_SIZE + 1));
  }

  function write(bytes calldata data) external returns (address) {
    return CodeStorage.write(data);
  }

  function _details(string memory name) internal pure returns (Collection.Details memory) {
    return Collection.Details(name, 'DUN', 'Sand and light', 'https://example.org/cover.png', '');
  }

  function _work(string memory name) internal pure returns (Collection.Work memory work) {
    work.name = name;
    work.description = 'Says "hello"\nand more \\ here';
    work.image = 'image/webp';
    work.traits = new Collection.Trait[](2);
    work.traits[0] = Collection.Trait('Hour', 'Dawn');
    work.traits[1] = Collection.Trait('Material', 'Glass');
  }

  function _decode(string memory uri) internal pure returns (string memory) {
    bytes memory from = bytes(uri);
    bytes memory rest = new bytes(from.length - 29);
    for (uint256 i; i < rest.length; ++i) {
      rest[i] = from[29 + i];
    }
    return string(Base64.decode(string(rest)));
  }
}
