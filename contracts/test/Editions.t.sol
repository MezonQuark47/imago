// SPDX-License-Identifier: AGPL-3.0-or-later
pragma solidity 0.8.33;

import {Collection} from '../src/Collection.sol';
import {CollectionFactory} from '../src/CollectionFactory.sol';
import {Terms} from '../src/IEditions.sol';
import {Market} from '../src/Market.sol';
import {Greedy, Picky, Plain} from './Mocks.sol';
import {Ownable} from '@openzeppelin/contracts/access/Ownable.sol';
import {Base64} from '@openzeppelin/contracts/utils/Base64.sol';
import {Test} from 'forge-std/Test.sol';

contract EditionsTest is Test {
  Market market;
  CollectionFactory factory;
  Collection prints;
  address admin = makeAddr('admin');
  address treasury = makeAddr('treasury');
  address sara = makeAddr('sara');
  address omar = makeAddr('omar');
  address lena = makeAddr('lena');
  uint48 soon;

  function setUp() public {
    vm.warp(1_800_000_000);
    soon = uint48(block.timestamp + 7 days);
    market = new Market(admin, treasury);
    factory = new CollectionFactory(address(market));
    vm.deal(omar, 100 ether);
    vm.deal(lena, 100 ether);
    vm.prank(sara);
    prints = factory.createAndPublish(_details(), 500, _work(), _file(), Collection.Release(5, 0, _flat(1 ether)));
  }

  function test_PublishInOneStep() public view {
    assertEq(prints.owner(), sara);
    assertEq(prints.totalSupply(), 0, 'copies are made when they are sold');
    (uint256 limit, uint256 minted, uint256 closesAt) = prints.editions(1);
    assertEq(limit, 5);
    assertEq(minted, 0);
    assertEq(closesAt, 0);
    assertEq(market.editionPriceOf(address(prints), 1), 1 ether);
    (address seller,,,,,,, address buyer) = market.editionListings(address(prints), 1);
    assertEq(seller, address(0));
    assertEq(buyer, address(0));
  }

  function test_BuyCopies() public {
    vm.expectEmit(address(prints));
    emit Collection.CopiesMinted(1, 1, 1, 2);
    vm.expectEmit(address(market));
    emit Market.Sold(address(prints), 1, omar, sara, 1 ether, 0.01 ether, 0.05 ether, Market.SaleKind.Edition);
    vm.expectEmit(address(market));
    emit Market.Sold(address(prints), 2, omar, sara, 1 ether, 0.01 ether, 0.05 ether, Market.SaleKind.Edition);
    _buy(omar, 2, 1 ether, 2.5 ether);
    assertEq(prints.ownerOf(1), omar);
    assertEq(prints.ownerOf(2), omar);
    assertEq(omar.balance, 98 ether, 'the change comes back');
    assertEq(sara.balance, 1.98 ether);
    assertEq(treasury.balance, 0.02 ether);
    assertEq(address(market).balance, 0);

    _buy(lena, 3, 1 ether, 3 ether);
    assertEq(prints.balanceOf(lena), 3);
    (uint128 editionId, uint128 number) = prints.copies(5);
    assertEq(editionId, 1);
    assertEq(number, 5);
    vm.prank(lena);
    vm.expectRevert(Collection.SoldOut.selector);
    market.buyCopies{value: 1 ether}(address(prints), 1, 1, 1 ether);
  }

  function test_NobodyGetsMoreThanAreLeft() public {
    _buy(omar, 4, 1 ether, 4 ether);
    vm.prank(lena);
    vm.expectRevert(Collection.SoldOut.selector);
    market.buyCopies{value: 2 ether}(address(prints), 1, 2, 1 ether);
    vm.prank(lena);
    vm.expectRevert();
    market.buyCopies{value: 2 ether}(address(prints), 1, type(uint256).max, 1 ether);
    _buy(lena, 1, 1 ether, 1 ether);
  }

  function test_CopiesShareThePictureAndHaveTheirOwnNumber() public {
    _buy(omar, 2, 1 ether, 2 ether);
    vm.startPrank(sara);
    prints.mint(sara, _work(), _file());
    prints.publishEdition(_work(), _file(), Collection.Release(2, 0, _flat(0)));
    prints.mintCopies(sara, 2, 1);
    vm.stopPrank();
    string memory second = _decode(prints.tokenURI(2));
    assertEq(vm.parseJsonString(second, '.name'), 'Wave "1" #2');
    assertEq(vm.parseJsonString(second, '.description'), 'Says "hello"');
    assertEq(vm.parseJsonString(second, '.attributes[0].value'), 'Blue');
    assertEq(vm.parseJsonString(_decode(prints.tokenURI(3)), '.name'), 'Wave "1"');
    assertEq(vm.parseJsonString(_decode(prints.tokenURI(4)), '.name'), 'Wave "1" #1');
    for (uint256 id = 1; id <= 4; ++id) {
      assertEq(
        vm.parseJsonString(_decode(prints.tokenURI(id)), '.image'),
        string.concat('data:image/webp;base64,', Base64.encode('one half, other half'))
      );
    }
  }

  function test_CopiesTradeLikeAnythingElse() public {
    _buy(omar, 1, 1 ether, 1 ether);
    Market.ListingInput[] memory inputs = new Market.ListingInput[](1);
    inputs[0] = Market.ListingInput(address(prints), 1, address(0), _flat(3 ether));
    vm.prank(omar);
    market.list(inputs);
    Market.Purchase[] memory purchases = new Market.Purchase[](1);
    purchases[0] = Market.Purchase(address(prints), 1, 3 ether);
    vm.prank(lena);
    market.buy{value: 3 ether}(purchases);
    assertEq(prints.ownerOf(1), lena);
    assertEq(sara.balance, 0.99 ether + 0.15 ether, 'the artist gets a share of the second sale');
  }

  function test_EditionThatClosesInTime() public {
    uint48 closes = uint48(block.timestamp + 1 days);
    Terms memory terms = Terms(1 ether, 1 ether, 0, 0, soon);
    vm.startPrank(sara);
    prints.publishEdition(_work(), _file(), Collection.Release(0, closes, terms));
    vm.stopPrank();
    vm.warp(closes - 1);
    vm.prank(omar);
    market.buyCopies{value: 30 ether}(address(prints), 2, 30, 1 ether);
    vm.warp(closes);
    vm.prank(omar);
    vm.expectRevert(Collection.EditionClosed.selector);
    market.buyCopies{value: 1 ether}(address(prints), 2, 1, 1 ether);
    vm.prank(sara);
    vm.expectRevert(Collection.EditionClosed.selector);
    prints.mintCopies(sara, 2, 1);
  }

  function test_EveryEditionEnds() public {
    vm.startPrank(sara);
    vm.expectRevert(Collection.EditionEndless.selector);
    prints.publishEdition(_work(), _file(), Collection.Release(0, 0, _flat(1 ether)));
    vm.expectRevert(Collection.EditionClosed.selector);
    prints.publishEdition(_work(), _file(), Collection.Release(9, uint48(block.timestamp), _flat(1 ether)));
    vm.stopPrank();
  }

  function test_FallingPriceForCopies() public {
    uint256 start = block.timestamp;
    Terms memory terms = Terms(5 ether, 1 ether, uint48(start + 1 days), uint48(start + 5 days), soon);
    vm.prank(sara);
    market.listEdition(address(prints), 1, terms);
    vm.prank(omar);
    vm.expectRevert(Market.NotStarted.selector);
    market.buyCopies{value: 5 ether}(address(prints), 1, 1, 5 ether);
    vm.warp(start + 3 days);
    vm.prank(omar);
    vm.expectRevert(Market.PriceIncreased.selector);
    market.buyCopies{value: 10 ether}(address(prints), 1, 2, 3 ether - 1);
    vm.prank(omar);
    vm.expectRevert(Market.InsufficientPayment.selector);
    market.buyCopies{value: 6 ether - 1}(address(prints), 1, 2, 5 ether);
    _buy(omar, 2, 3 ether, 8 ether);
    assertEq(omar.balance, 94 ether);
    vm.warp(soon + 1);
    vm.prank(omar);
    vm.expectRevert(Market.Expired.selector);
    market.buyCopies{value: 5 ether}(address(prints), 1, 1, 5 ether);
  }

  function test_OnlyTheArtistSells() public {
    vm.startPrank(omar);
    vm.expectRevert(Market.NotAuthorized.selector);
    market.listEdition(address(prints), 1, _flat(1));
    vm.expectRevert(Market.NotAuthorized.selector);
    market.unlistEdition(address(prints), 1);
    vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, omar));
    prints.mintCopies(omar, 1, 1);
    vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, omar));
    prints.publishEdition(_work(), _file(), Collection.Release(1, 0, _flat(1)));
    vm.stopPrank();

    vm.startPrank(sara);
    market.unlistEdition(address(prints), 1);
    vm.expectRevert(Market.NotListed.selector);
    market.unlistEdition(address(prints), 1);
    prints.mintCopies(lena, 1, 2);
    vm.stopPrank();
    assertEq(prints.balanceOf(lena), 2);
    vm.prank(omar);
    vm.expectRevert(Market.NotListed.selector);
    market.buyCopies{value: 1 ether}(address(prints), 1, 1, 1 ether);
    vm.prank(sara);
    market.listEdition(address(prints), 1, _flat(2 ether));
    _buy(omar, 3, 2 ether, 6 ether);
    vm.prank(sara);
    vm.expectRevert(Collection.SoldOut.selector);
    prints.mintCopies(sara, 1, 1);
  }

  function test_WhoeverOwnsTheCollectionIsPaid() public {
    vm.prank(sara);
    prints.transferOwnership(lena);
    _buy(omar, 1, 1 ether, 1 ether);
    assertEq(lena.balance, 100.94 ether);
    assertEq(sara.balance, 0.05 ether, 'the share of the artist stays where it was');
    vm.prank(sara);
    vm.expectRevert(Market.NotAuthorized.selector);
    market.unlistEdition(address(prints), 1);

    vm.prank(lena);
    prints.renounceOwnership();
    vm.prank(omar);
    vm.expectRevert(Market.NotListed.selector);
    market.buyCopies{value: 1 ether}(address(prints), 1, 1, 1 ether);
  }

  function test_FeeOfAnEditionIsFixedWhenListed() public {
    vm.prank(admin);
    market.setFee(500);
    _buy(omar, 1, 1 ether, 1 ether);
    assertEq(treasury.balance, 0.01 ether);
  }

  function test_PausedMarketSellsNoCopies() public {
    vm.prank(admin);
    market.setPaused(true);
    vm.prank(omar);
    vm.expectRevert(Market.MarketPaused.selector);
    market.buyCopies{value: 1 ether}(address(prints), 1, 1, 1 ether);
    vm.startPrank(sara);
    vm.expectRevert(Market.MarketPaused.selector);
    market.listEdition(address(prints), 1, _flat(1));
    market.unlistEdition(address(prints), 1);
    prints.mintCopies(sara, 1, 1);
    vm.stopPrank();
  }

  function test_NothingForNothing() public {
    vm.prank(omar);
    vm.expectRevert(Market.NothingPurchased.selector);
    market.buyCopies{value: 1 ether}(address(prints), 1, 0, 1 ether);
    vm.prank(omar);
    vm.expectRevert(Market.NotListed.selector);
    market.buyCopies{value: 1 ether}(address(prints), 2, 1, 1 ether);
    vm.prank(sara);
    vm.expectRevert(Collection.SoldOut.selector);
    prints.mintCopies(sara, 2, 1);
  }

  function test_ArtistWhoRefusesMoney() public {
    Picky picky = new Picky();
    vm.prank(sara);
    prints.transferOwnership(address(picky));
    _buy(omar, 2, 1 ether, 2 ether);
    assertEq(prints.balanceOf(omar), 2);
    assertEq(market.owed(address(picky)), 1.88 ether);
  }

  function test_NoCopiesDuringPayment() public {
    Greedy greedy = new Greedy(market);
    vm.prank(sara);
    prints.transferOwnership(address(greedy));
    vm.deal(address(greedy), 10 ether);
    greedy.plan(abi.encodeCall(market.unlistEdition, (address(prints), 1)));
    _buy(omar, 1, 1 ether, 1 ether);
    assertTrue(greedy.tried());
    greedy.plan(abi.encodeCall(market.buyCopies, (address(prints), 1, 1, 1 ether)));
    vm.prank(address(greedy));
    market.listEdition(address(prints), 1, _flat(1 ether));
    _buy(omar, 1, 1 ether, 1 ether);
    assertFalse(greedy.worked());
    assertEq(prints.totalSupply(), 2);
    assertEq(address(market).balance, 0);
  }

  // Collections that do not play by the rules

  function test_BuyerGetsWhatTheyPayFor() public {
    Swindler swindler = new Swindler();
    swindler.sell(market, 1 ether);
    vm.prank(omar);
    vm.expectRevert(Market.TransferFailed.selector);
    market.buyCopies{value: 2 ether}(address(swindler), 1, 2, 1 ether);

    Plain plain = new Plain();
    vm.expectRevert();
    market.listEdition(address(plain), 1, _flat(1));
  }

  function testFuzz_CopiesAddUp(uint96 price, uint8 count, uint16 fee, uint96 royalty, uint96 extra) public {
    price = uint96(bound(price, 1, 1000 ether));
    count = uint8(bound(count, 1, 40));
    extra = uint96(bound(extra, 0, 1000 ether));
    vm.prank(admin);
    market.setFee(uint16(bound(fee, 0, 500)));
    address artist = makeAddr('artist');
    vm.startPrank(sara);
    prints.publishEdition(_work(), _file(), Collection.Release(40, 0, _flat(price)));
    prints.setRoyalty(artist, uint96(bound(royalty, 0, 1000)));
    vm.stopPrank();
    uint256 total = uint256(price) * count;
    vm.deal(omar, total + extra);
    vm.prank(omar);
    market.buyCopies{value: total + extra}(address(prints), 2, count, price);
    assertEq(omar.balance, extra);
    assertEq(sara.balance + artist.balance + treasury.balance, total);
    assertGe(sara.balance, total * 85 / 100);
    assertEq(prints.balanceOf(omar), count);
    assertEq(address(market).balance, 0);
  }

  // Helpers

  function _buy(address who, uint256 count, uint96 most, uint256 value) internal {
    vm.prank(who);
    market.buyCopies{value: value}(address(prints), 1, count, most);
  }

  function _flat(uint96 price) internal view returns (Terms memory) {
    return Terms(price, price, 0, 0, soon);
  }

  function _details() internal pure returns (Collection.Details memory) {
    return Collection.Details('Prints', 'PRNT', '', '', '');
  }

  function _work() internal pure returns (Collection.Work memory work) {
    work.name = 'Wave "1"';
    work.description = 'Says "hello"';
    work.image = 'image/webp';
    work.traits = new Collection.Trait[](1);
    work.traits[0] = Collection.Trait('Color', 'Blue');
  }

  function _file() internal pure returns (bytes[] memory file) {
    file = new bytes[](2);
    file[0] = 'one half, ';
    file[1] = 'other half';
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

/// @dev Sells copies that it keeps for itself.
contract Swindler {
  address public owner = msg.sender;

  function sell(Market market, uint96 price) external {
    market.listEdition(address(this), 1, Terms(price, price, 0, 0, uint48(block.timestamp + 1 days)));
  }

  function mintCopies(address, uint256, uint256) external pure returns (uint256) {
    return 1;
  }

  function ownerOf(uint256) external view returns (address) {
    return owner;
  }
}
