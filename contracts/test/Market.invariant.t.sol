// SPDX-License-Identifier: AGPL-3.0-or-later
pragma solidity 0.8.33;

import {Collection} from '../src/Collection.sol';
import {CollectionFactory} from '../src/CollectionFactory.sol';
import {Terms} from '../src/IEditions.sol';
import {Market} from '../src/Market.sol';
import {Picky, Stuck} from './Mocks.sol';
import {Test} from 'forge-std/Test.sol';

/// @dev Five people, one of them a contract that takes money only some of the time, do whatever comes to mind.
/// Now and then the collection they trade stops all transfers. The first of them also sells copies of a print.
contract Crowd is Test {
  uint256 public constant TOKENS = 5;
  uint32 public constant COPIES = 60;
  Market public immutable market;
  Stuck public immutable token;
  Collection public immutable prints;
  Picky public immutable picky;
  address[] public people;
  uint256 public offers;
  mapping(uint256 offerId => bytes) private _sets;

  constructor(Market market_, Stuck token_) {
    market = market_;
    token = token_;
    picky = new Picky();
    people = [makeAddr('a'), makeAddr('b'), makeAddr('c'), makeAddr('d'), address(picky)];
    for (uint256 i; i < 5; ++i) {
      token.mint(people[i]);
      vm.prank(people[i]);
      token.setApprovalForAll(address(market), true);
      vm.deal(people[i], 10_000 ether);
    }
    token.setRoyalty(address(picky), 700);

    CollectionFactory factory = new CollectionFactory(address(market));
    Collection.Work memory work;
    Terms memory terms = Terms(1 ether, 1 ether, 0, 0, uint48(block.timestamp + 100 days));
    vm.startPrank(people[0]);
    prints = factory.create(Collection.Details('Prints', '', '', '', ''), 800);
    prints.publishEdition(work, new bytes[](0), Collection.Release(COPIES, 0, terms));
    prints.setRoyalty(address(picky), 300);
    vm.stopPrank();
  }

  function list(uint256 id, uint256 who, uint96 high, uint96 low, uint32 wait, uint32 time) external {
    id = bound(id, 1, TOKENS);
    Market.ListingInput[] memory inputs = new Market.ListingInput[](1);
    address buyer = who % 4 == 0 ? _who(who / 4) : address(0);
    inputs[0] = Market.ListingInput(address(token), id, buyer, _terms(high, low, wait, time));
    vm.prank(_holder(id));
    market.list(inputs);
  }

  function listEdition(uint96 high, uint96 low, uint32 wait, uint32 time) external {
    vm.prank(people[0]);
    market.listEdition(address(prints), 1, _terms(high / 20, low, wait, time));
  }

  function unlistEdition(uint256 chance) external {
    vm.assume(chance % 4 == 0);
    vm.prank(people[0]);
    market.unlistEdition(address(prints), 1);
  }

  function buyCopies(uint256 who, uint256 count, uint256 more) external {
    count = bound(count, 1, 3);
    uint256 price = market.editionPriceOf(address(prints), 1);
    vm.prank(_who(who));
    market.buyCopies{value: price * count + bound(more, 0, 1 ether)}(address(prints), 1, count, type(uint96).max);
  }

  function giveCopy(uint256 who) external {
    vm.assume(who % 3 == 0);
    vm.prank(people[0]);
    prints.mintCopies(_who(who / 3), 1, 1);
  }

  /// Waits until the first of them is open, and is often the one it was set aside for.
  function buy(uint256 who, uint256 a, uint256 b, uint256 value) external {
    a = bound(a, 1, TOKENS);
    (,,, uint48 start,,,, address buyer) = market.listings(address(token), a);
    if (start > block.timestamp) vm.warp(start);
    Market.Purchase[] memory purchases = new Market.Purchase[](2);
    purchases[0] = Market.Purchase(address(token), a, type(uint96).max);
    purchases[1] = Market.Purchase(address(token), bound(b, 1, TOKENS), type(uint96).max);
    vm.prank(buyer != address(0) && who % 2 == 0 ? buyer : _who(who));
    market.buy{value: bound(value, 0, 120 ether)}(purchases);
  }

  function offer(uint256 who, uint256 id, uint8 scope, bytes2 set, uint256 value, uint256 amount) external {
    value = bound(value, 1, 50 ether);
    Market.OfferInput memory input = _offer(uint96(bound(amount, 1, value)), 0);
    input.scope = Market.OfferScope(scope % 3);
    input.tokenId = bound(id, 1, TOKENS);
    if (input.scope == Market.OfferScope.Set) input.tokens = abi.encodePacked(set);
    vm.prank(_who(who));
    offers = market.makeOffer{value: value}(input);
    _sets[offers] = input.tokens;
  }

  function changeOffer(uint256 number, uint256 value, uint256 amount) external {
    number = bound(number, 1, offers + 1);
    (address maker, uint96 before,,,,,) = market.offers(number);
    value = bound(value, 0, 20 ether);
    vm.prank(maker);
    offers = market.makeOffer{value: value}(_offer(uint96(bound(amount, 1, value + before)), number));
  }

  function withdraw(uint256 number) external {
    number = bound(number, 1, offers + 1);
    (address maker,,,,,,) = market.offers(number);
    vm.prank(maker);
    market.cancelOffer(number);
  }

  function accept(uint256 number, uint256 id) external {
    id = bound(id, 1, TOKENS);
    number = bound(number, 1, offers + 1);
    vm.prank(_holder(id));
    market.acceptOffer(number, id, _sets[number]);
  }

  function open(uint256 id, uint96 reserve, uint32 wait) external {
    id = bound(id, 1, TOKENS);
    uint48 start = uint48(block.timestamp + (wait % 3 == 0 ? bound(wait, 0, 2 days) : 0));
    vm.prank(_holder(id));
    market.startAuction(address(token), id, uint96(bound(reserve, 1, 5 ether)), start, 1 days);
  }

  function bid(uint256 who, uint256 id, uint256 more) external {
    id = bound(id, 1, TOKENS);
    uint256 least = market.minimumBid(address(token), id);
    vm.prank(_who(who));
    market.placeBid{value: least + bound(more, 0, 3 ether)}(address(token), id);
  }

  function settle(uint256 id) external {
    market.settleAuction(address(token), _over(id, 0));
  }

  function cancel(uint256 id) external {
    id = bound(id, 1, TOKENS);
    (address seller,,,,,,,) = market.auctions(address(token), id);
    vm.prank(seller);
    market.cancelAuction(address(token), id);
  }

  function returnBid(uint256 id) external {
    market.rescueBid(address(token), _over(id, market.RESCUE_DELAY()));
  }

  function freeze(uint256 chance) external {
    token.freeze(chance % 8 == 0);
  }

  function collect(uint256 who) external {
    market.withdraw(_who(who));
  }

  function mood(bool open_) external {
    picky.setOpen(open_);
  }

  function wait_(uint256 time) external {
    vm.warp(block.timestamp + bound(time, 1 minutes, 2 days));
  }

  /// Waits until an auction with a bid has been over for some time.
  function _over(uint256 id, uint256 time) private returns (uint256) {
    id = bound(id, 1, TOKENS);
    (,, address bidder,,, uint48 endsAt,,) = market.auctions(address(token), id);
    vm.assume(bidder != address(0));
    if (block.timestamp < endsAt + time) vm.warp(endsAt + time);
    return id;
  }

  /// While a token is in an auction the market holds it, and the market never trades on its own.
  function _holder(uint256 id) private view returns (address holder) {
    holder = token.ownerOf(id);
    vm.assume(holder != address(market));
  }

  function _who(uint256 n) private view returns (address) {
    return people[n % 5];
  }

  /// Half of the prices fall, and a third of the listings open later.
  function _terms(uint96 high, uint96 low, uint32 wait, uint32 time) private view returns (Terms memory) {
    high = uint96(bound(high, 1, 50 ether));
    low = low % 2 == 0 ? high : uint96(bound(low, 1, high));
    uint48 start = uint48(block.timestamp + (wait % 3 == 0 ? bound(wait, 0, 2 days) : 0));
    uint48 fallsUntil = start + uint48(bound(time, 1, 20 days));
    return Terms(high, low, start, fallsUntil, fallsUntil + 90 days);
  }

  function _offer(uint96 amount, uint256 replaced) private view returns (Market.OfferInput memory) {
    Market.OfferScope any = Market.OfferScope.Collection;
    return Market.OfferInput(address(token), any, 0, '', amount, uint48(block.timestamp + 60 days), replaced);
  }
}

contract MarketInvariantTest is Test {
  Market market;
  Stuck token;
  Crowd crowd;
  address treasury = makeAddr('treasury');

  function setUp() public {
    vm.warp(1_800_000_000);
    market = new Market(address(this), treasury);
    token = new Stuck();
    crowd = new Crowd(market, token);
    targetContract(address(crowd));
    // Foundry takes the coins of whoever it picks as a sender.
    for (uint256 i; i < 5; ++i) {
      excludeSender(crowd.people(i));
    }
  }

  /// The market holds exactly the open offers, the highest bids and what is waiting to be collected.
  function invariant_EveryCoinIsAccountedFor() public view {
    uint256 held;
    for (uint256 i = 1; i <= market.offerCount(); ++i) {
      (, uint96 amount,,,,,) = market.offers(i);
      held += amount;
    }
    for (uint256 id = 1; id <= crowd.TOKENS(); ++id) {
      (,,, uint96 best,,,,) = market.auctions(address(token), id);
      held += best;
    }
    for (uint256 i; i < 5; ++i) {
      held += market.owed(crowd.people(i));
    }
    held += market.owed(treasury);
    assertEq(address(market).balance, held);
  }

  function invariant_NoCoinIsLost() public view {
    uint256 all = address(market).balance + treasury.balance;
    for (uint256 i; i < 5; ++i) {
      all += crowd.people(i).balance;
    }
    assertEq(all, 50_000 ether);
  }

  function invariant_NoMoreCopiesThanPromised() public view {
    (uint256 limit, uint256 minted,) = crowd.prints().editions(1);
    assertEq(limit, crowd.COPIES());
    assertEq(minted, crowd.prints().totalSupply());
    assertLe(minted, limit);
    for (uint256 id = 1; id <= minted; ++id) {
      (, uint128 number) = crowd.prints().copies(id);
      assertEq(number, id);
    }
  }

  /// The market holds a token exactly when there is an auction for it.
  function invariant_TokensInAuctionAreHeldHere() public view {
    for (uint256 id = 1; id <= crowd.TOKENS(); ++id) {
      (address seller,,,,,,,) = market.auctions(address(token), id);
      assertEq(token.ownerOf(id) == address(market), seller != address(0));
    }
  }
}
