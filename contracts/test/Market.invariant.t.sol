// SPDX-License-Identifier: AGPL-3.0-or-later
pragma solidity 0.8.33;

import {Market} from '../src/Market.sol';
import {Picky, Stuck} from './Mocks.sol';
import {Test} from 'forge-std/Test.sol';

/// @dev Five people, one of them a contract that takes money only some of the time, do whatever comes to mind.
/// Now and then the collection they trade stops all transfers.
contract Crowd is Test {
  Market public immutable market;
  Stuck public immutable token;
  Picky public immutable picky;
  address[] public people;
  uint256 public offers;
  uint256 public trades;

  constructor(Market market_, Stuck token_) {
    market = market_;
    token = token_;
    picky = new Picky();
    people = [makeAddr('a'), makeAddr('b'), makeAddr('c'), makeAddr('d'), address(picky)];
    for (uint256 i; i < 10; ++i) {
      token.mint(people[i % 5]);
    }
    for (uint256 i; i < 5; ++i) {
      vm.prank(people[i]);
      token.setApprovalForAll(address(market), true);
      vm.deal(people[i], 10_000 ether);
    }
    token.setRoyalty(address(picky), 700);
  }

  function list(uint256 id, uint96 price, uint32 time) external {
    id = bound(id, 1, 10);
    Market.ListingInput[] memory inputs = new Market.ListingInput[](1);
    inputs[0] = Market.ListingInput(
      address(token), id, uint96(bound(price, 1, 50 ether)), uint48(block.timestamp + bound(time, 1, 100 days))
    );
    vm.prank(_holder(id));
    market.list(inputs);
  }

  function buy(uint256 who, uint256 a, uint256 b, uint256 value) external {
    Market.Purchase[] memory purchases = new Market.Purchase[](2);
    purchases[0] = Market.Purchase(address(token), bound(a, 1, 10), type(uint96).max);
    purchases[1] = Market.Purchase(address(token), bound(b, 1, 10), type(uint96).max);
    vm.prank(_who(who));
    market.buy{value: bound(value, 0, 120 ether)}(purchases);
    ++trades;
  }

  function offer(uint256 who, uint256 id, bool any, uint256 value, uint256 amount) external {
    value = bound(value, 1, 50 ether);
    vm.prank(_who(who));
    offers = market.makeOffer{value: value}(
      address(token), bound(id, 1, 10), any, uint96(bound(amount, 1, value)), uint48(block.timestamp + 5 days), 0
    );
  }

  function changeOffer(uint256 number, uint256 value, uint256 amount) external {
    number = bound(number, 1, offers + 1);
    (address maker, uint96 before,,,,,) = market.offers(number);
    value = bound(value, 0, 20 ether);
    vm.prank(maker);
    offers = market.makeOffer{value: value}(
      address(token), 1, true, uint96(bound(amount, 1, value + before)), uint48(block.timestamp + 5 days), number
    );
  }

  function withdraw(uint256 number) external {
    number = bound(number, 1, offers + 1);
    (address maker,,,,,,) = market.offers(number);
    vm.prank(maker);
    market.cancelOffer(number);
  }

  function accept(uint256 number, uint256 id) external {
    id = bound(id, 1, 10);
    vm.prank(_holder(id));
    market.acceptOffer(bound(number, 1, offers + 1), id);
    ++trades;
  }

  function open(uint256 id, uint96 reserve) external {
    id = bound(id, 1, 10);
    vm.prank(_holder(id));
    market.startAuction(address(token), id, uint96(bound(reserve, 1, 5 ether)), 1 days);
  }

  function bid(uint256 who, uint256 id, uint256 more) external {
    id = bound(id, 1, 10);
    uint256 least = market.minimumBid(address(token), id);
    vm.prank(_who(who));
    market.placeBid{value: least + bound(more, 0, 3 ether)}(address(token), id);
  }

  function settle(uint256 id) external {
    market.settleAuction(address(token), _over(id, 0));
    ++trades;
  }

  function cancel(uint256 id) external {
    id = bound(id, 1, 10);
    (address seller,,,,,,) = market.auctions(address(token), id);
    vm.prank(seller);
    market.cancelAuction(address(token), id);
  }

  function returnBid(uint256 id) external {
    market.rescueBid(address(token), _over(id, market.RESCUE_DELAY()));
  }

  function freeze(uint256 chance) external {
    token.freeze(chance % 4 == 0);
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
    id = bound(id, 1, 10);
    (,, address bidder,, uint48 endsAt,,) = market.auctions(address(token), id);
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
  }

  /// The market holds exactly the open offers, the highest bids and what is waiting to be collected.
  function invariant_EveryCoinIsAccountedFor() public view {
    uint256 held;
    for (uint256 i = 1; i <= market.offerCount(); ++i) {
      (, uint96 amount,,,,,) = market.offers(i);
      held += amount;
    }
    for (uint256 id = 1; id <= 10; ++id) {
      (,,, uint96 best,,,) = market.auctions(address(token), id);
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

  /// The market holds a token exactly when there is an auction for it.
  function invariant_TokensInAuctionAreHeldHere() public view {
    for (uint256 id = 1; id <= 10; ++id) {
      (address seller,,,,,,) = market.auctions(address(token), id);
      assertEq(token.ownerOf(id) == address(market), seller != address(0));
    }
  }
}
