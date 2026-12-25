// SPDX-License-Identifier: AGPL-3.0-or-later
pragma solidity 0.8.33;

import {Terms} from '../src/IEditions.sol';
import {Market} from '../src/Market.sol';
import {Careless, Greedy, Liar, Picky, Plain, Stuck, WithRoyalty} from './Mocks.sol';
import {ReentrancyGuardTransient} from '@openzeppelin/contracts/utils/ReentrancyGuardTransient.sol';
import {Test} from 'forge-std/Test.sol';

contract MarketTest is Test {
  Market market;
  Plain plain;
  address admin = makeAddr('admin');
  address treasury = makeAddr('treasury');
  address sara = makeAddr('sara');
  address omar = makeAddr('omar');
  address lena = makeAddr('lena');
  address artist = makeAddr('artist');
  uint48 soon;

  function setUp() public {
    vm.warp(1_800_000_000);
    soon = uint48(block.timestamp + 7 days);
    market = new Market(admin, treasury);
    plain = new Plain();
    for (uint256 i; i < 5; ++i) {
      plain.mint(sara);
    }
    vm.prank(sara);
    plain.setApprovalForAll(address(market), true);
    vm.deal(sara, 100 ether);
    vm.deal(omar, 100 ether);
    vm.deal(lena, 100 ether);
  }

  // Fixed price

  function test_ListAndBuy() public {
    _list(plain, 1, 2 ether);
    assertEq(plain.ownerOf(1), sara, 'a listed token stays with its seller');
    _buy(omar, address(plain), 1, 2 ether, 2 ether);
    assertEq(plain.ownerOf(1), omar);
    assertEq(sara.balance, 101.98 ether);
    assertEq(treasury.balance, 0.02 ether);
    assertEq(omar.balance, 98 ether);
    assertEq(address(market).balance, 0);
    (address seller,,,,,,,) = market.listings(address(plain), 1);
    assertEq(seller, address(0));
  }

  function test_BuyReturnsChange() public {
    _list(plain, 1, 2 ether);
    _buy(omar, address(plain), 1, 3 ether, 3 ether);
    assertEq(omar.balance, 98 ether);
  }

  function test_RelistingChangesThePrice() public {
    _list(plain, 1, 2 ether);
    _list(plain, 1, 1 ether);
    _buy(omar, address(plain), 1, 2 ether, 2 ether);
    assertEq(omar.balance, 99 ether, 'the buyer pays the lower price');
  }

  function test_BuyerIsProtectedFromAPriceIncrease() public {
    _list(plain, 1, 2 ether);
    Market.Purchase[] memory purchases = _purchases(address(plain), 1, 2 ether);
    _list(plain, 1, 9 ether);
    vm.prank(omar);
    vm.expectRevert(Market.PriceIncreased.selector);
    market.buy{value: 9 ether}(purchases);
  }

  function test_BuyRequiresFullPayment() public {
    _list(plain, 1, 2 ether);
    vm.deal(address(market), 50 ether);
    vm.prank(omar);
    vm.expectRevert(Market.InsufficientPayment.selector);
    market.buy{value: 1 ether}(_purchases(address(plain), 1, 2 ether));
  }

  function test_InvalidListingsRevert() public {
    Market.ListingInput[] memory inputs = _inputs(plain, 1, 1 ether);
    vm.prank(omar);
    vm.expectRevert(Market.NotTokenOwner.selector);
    market.list(inputs);

    inputs[0].terms = _flat(0);
    vm.prank(sara);
    vm.expectRevert(Market.InvalidPrice.selector);
    market.list(inputs);

    inputs[0].terms = _flat(1);
    inputs[0].terms.expiry = uint48(block.timestamp);
    vm.prank(sara);
    vm.expectRevert(Market.InvalidTime.selector);
    market.list(inputs);

    inputs[0].terms.expiry = uint48(block.timestamp + 181 days);
    vm.prank(sara);
    vm.expectRevert(Market.InvalidTime.selector);
    market.list(inputs);

    inputs[0].terms.expiry = soon;
    vm.startPrank(sara);
    plain.setApprovalForAll(address(market), false);
    vm.expectRevert(Market.MarketNotApproved.selector);
    market.list(inputs);
    plain.approve(address(market), 1);
    market.list(inputs);
    vm.stopPrank();
  }

  function test_ListingExpires() public {
    _list(plain, 1, 1 ether);
    vm.warp(soon);
    uint256 before = vm.snapshotState();
    _buy(omar, address(plain), 1, 1 ether, 1 ether);
    vm.revertToState(before);
    vm.warp(soon + 1);
    vm.prank(omar);
    vm.expectRevert(Market.Expired.selector);
    market.buy{value: 1 ether}(_purchases(address(plain), 1, 1 ether));
  }

  function test_ListingFailsAfterTheTokenLeaves() public {
    _list(plain, 1, 1 ether);
    vm.prank(sara);
    plain.transferFrom(sara, lena, 1);
    vm.prank(lena);
    plain.setApprovalForAll(address(market), true);
    vm.prank(omar);
    vm.expectRevert(Market.NotTokenOwner.selector);
    market.buy{value: 1 ether}(_purchases(address(plain), 1, 1 ether));
  }

  function test_Unlist() public {
    _list(plain, 1, 1 ether);
    vm.prank(omar);
    vm.expectRevert(Market.NotAuthorized.selector);
    market.unlist(_tokens(plain, 1));

    vm.prank(sara);
    market.unlist(_tokens(plain, 1));
    vm.prank(omar);
    vm.expectRevert(Market.NotListed.selector);
    market.buy{value: 1 ether}(_purchases(address(plain), 1, 1 ether));

    vm.prank(sara);
    vm.expectRevert(Market.NotListed.selector);
    market.unlist(_tokens(plain, 1));
  }

  function test_AnyoneClearsAStaleListing() public {
    _list(plain, 1, 1 ether);
    vm.prank(sara);
    plain.transferFrom(sara, lena, 1);
    vm.prank(lena);
    market.unlist(_tokens(plain, 1));
    vm.prank(lena);
    plain.transferFrom(lena, sara, 1);
    vm.prank(omar);
    vm.expectRevert(Market.NotListed.selector);
    market.buy{value: 1 ether}(_purchases(address(plain), 1, 1 ether));
  }

  // Falling prices and later starts

  function test_PriceFallsAndThenStays() public {
    uint256 start = block.timestamp;
    _listAs(plain, 1, address(0), Terms(10 ether, 4 ether, 0, uint48(start + 3 days), soon));
    assertEq(market.priceOf(address(plain), 1), 10 ether);
    vm.warp(start + 1 days);
    assertEq(market.priceOf(address(plain), 1), 8 ether);
    vm.warp(start + 3 days);
    assertEq(market.priceOf(address(plain), 1), 4 ether);
    vm.warp(soon);
    assertEq(market.priceOf(address(plain), 1), 4 ether);
    vm.warp(soon + 1);
    vm.expectRevert(Market.Expired.selector);
    market.priceOf(address(plain), 1);
  }

  function test_BuyerPaysThePriceOfTheMoment() public {
    uint256 start = block.timestamp;
    _listAs(plain, 1, address(0), Terms(10 ether, 4 ether, 0, uint48(start + 3 days), soon));
    vm.warp(start + 1 days - 1);
    vm.prank(omar);
    vm.expectRevert(Market.PriceIncreased.selector);
    market.buy{value: 10 ether}(_purchases(address(plain), 1, 8 ether));
    vm.prank(omar);
    vm.expectRevert(Market.InsufficientPayment.selector);
    market.buy{value: 8 ether}(_purchases(address(plain), 1, 10 ether));
    vm.warp(start + 1 days);
    _buy(omar, address(plain), 1, 9 ether, 9 ether);
    assertEq(omar.balance, 92 ether, 'what the price has fallen by comes back');
    assertEq(sara.balance, 107.92 ether);
    assertEq(treasury.balance, 0.08 ether);
    assertEq(address(market).balance, 0);
  }

  function test_NothingSellsBeforeItsTime() public {
    uint48 opens = uint48(block.timestamp + 2 days);
    _listAs(plain, 1, address(0), Terms(2 ether, 2 ether, opens, 0, soon));
    _listAs(plain, 2, address(0), Terms(3 ether, 1 ether, opens, opens + 1 days, soon));
    _list(plain, 3, 1 ether);
    vm.warp(opens - 1);
    vm.expectRevert(Market.NotStarted.selector);
    market.priceOf(address(plain), 1);
    vm.prank(omar);
    vm.expectRevert(Market.NotStarted.selector);
    market.buy{value: 2 ether}(_purchases(address(plain), 1, 2 ether));
    Market.Purchase[] memory cart = new Market.Purchase[](3);
    for (uint256 i; i < 3; ++i) {
      cart[i] = Market.Purchase(address(plain), i + 1, 3 ether);
    }
    vm.prank(omar);
    market.buy{value: 9 ether}(cart);
    assertEq(omar.balance, 99 ether, 'only the open one is bought');

    vm.warp(opens);
    assertEq(market.priceOf(address(plain), 2), 3 ether, 'the fall begins when it opens');
    _buy(omar, address(plain), 1, 2 ether, 2 ether);
    vm.prank(sara);
    market.unlist(_tokens(plain, 2));
    vm.expectRevert(Market.NotListed.selector);
    market.priceOf(address(plain), 2);
  }

  function test_AStartInThePastMeansNow() public {
    _listAs(plain, 1, address(0), Terms(3 ether, 1 ether, 5, uint48(block.timestamp + 2 days), soon));
    (,,, uint48 start, uint48 fallsUntil,,,) = market.listings(address(plain), 1);
    assertEq(start, block.timestamp);
    assertEq(fallsUntil, block.timestamp + 2 days);
    assertEq(market.priceOf(address(plain), 1), 3 ether);
  }

  function test_ImpossibleTermsRevert() public {
    uint48 time = uint48(block.timestamp);
    _refused(Terms(2 ether, 0, 0, time + 1 days, soon), Market.InvalidPrice.selector);
    _refused(Terms(2 ether, 2 ether + 1, 0, time + 1 days, soon), Market.InvalidPrice.selector);
    _refused(Terms(2 ether, 1 ether, 0, time, soon), Market.InvalidTime.selector);
    _refused(Terms(2 ether, 1 ether, 0, soon + 1, soon), Market.InvalidTime.selector);
    _refused(Terms(2 ether, 1 ether, time + 2 days, time + 1 days, soon), Market.InvalidTime.selector);
    _refused(Terms(2 ether, 2 ether, soon, 0, soon), Market.InvalidTime.selector);
    _refused(Terms(2 ether, 2 ether, time + 179 days, 0, time + 181 days), Market.InvalidTime.selector);
  }

  // For one buyer

  function test_ReservedListing() public {
    _listAs(plain, 1, lena, _flat(2 ether));
    _list(plain, 2, 1 ether);
    vm.prank(omar);
    vm.expectRevert(Market.ReservedForAnother.selector);
    market.buy{value: 2 ether}(_purchases(address(plain), 1, 2 ether));

    Market.Purchase[] memory cart = new Market.Purchase[](2);
    cart[0] = Market.Purchase(address(plain), 1, 2 ether);
    cart[1] = Market.Purchase(address(plain), 2, 1 ether);
    uint256 before = vm.snapshotState();
    vm.prank(omar);
    market.buy{value: 3 ether}(cart);
    assertEq(plain.ownerOf(1), sara, 'a cart does not get around it');
    assertEq(omar.balance, 99 ether);
    vm.revertToState(before);
    vm.prank(lena);
    market.buy{value: 3 ether}(cart);
    assertEq(plain.ownerOf(1), lena);
    assertEq(plain.ownerOf(2), lena);
  }

  function test_RelistingForEveryone() public {
    _listAs(plain, 1, lena, _flat(2 ether));
    _list(plain, 1, 2 ether);
    _buy(omar, address(plain), 1, 2 ether, 2 ether);
    assertEq(plain.ownerOf(1), omar);
  }

  // Cart

  function test_CartSkipsUnavailableTokens() public {
    for (uint256 id = 1; id <= 4; ++id) {
      _list(plain, id, uint96(id * 1 ether));
    }
    _buy(lena, address(plain), 2, 2 ether, 2 ether);
    _list(plain, 3, 7 ether);

    Market.Purchase[] memory purchases = new Market.Purchase[](5);
    for (uint256 i; i < 4; ++i) {
      purchases[i] = Market.Purchase(address(plain), i + 1, uint96((i + 1) * 1 ether));
    }
    purchases[4] = purchases[0];
    vm.prank(omar);
    market.buy{value: 11 ether}(purchases);
    assertEq(plain.ownerOf(1), omar);
    assertEq(plain.ownerOf(2), lena);
    assertEq(plain.ownerOf(3), sara);
    assertEq(plain.ownerOf(4), omar);
    assertEq(omar.balance, 95 ether, 'pays for two and gets the rest back');
    assertEq(address(market).balance, 0);
  }

  function test_CartWithNothingAvailableReverts() public {
    Market.Purchase[] memory purchases = new Market.Purchase[](2);
    purchases[0] = Market.Purchase(address(plain), 1, 1 ether);
    purchases[1] = Market.Purchase(address(plain), 2, 1 ether);
    vm.prank(omar);
    vm.expectRevert(Market.NothingPurchased.selector);
    market.buy{value: 2 ether}(purchases);
    vm.prank(omar);
    vm.expectRevert(Market.NothingPurchased.selector);
    market.buy{value: 2 ether}(new Market.Purchase[](0));
  }

  function test_CartNeverSpendsEscrowedCoins() public {
    vm.prank(lena);
    market.makeOffer{value: 50 ether}(_offer(address(plain), 5, false, 50 ether, soon, 0));
    _list(plain, 1, 1 ether);
    _list(plain, 2, 1 ether);
    Market.Purchase[] memory purchases = new Market.Purchase[](2);
    purchases[0] = Market.Purchase(address(plain), 1, 1 ether);
    purchases[1] = Market.Purchase(address(plain), 2, 1 ether);
    vm.prank(omar);
    market.buy{value: 1.5 ether}(purchases);
    assertEq(plain.ownerOf(1), omar);
    assertEq(plain.ownerOf(2), sara);
    assertEq(address(market).balance, 50 ether);
    assertEq(omar.balance, 99 ether);
  }

  function test_BuyForIsInternal() public {
    _list(plain, 1, 1 ether);
    vm.deal(address(market), 5 ether);
    vm.prank(omar);
    vm.expectRevert(Market.NotAuthorized.selector);
    market.buyFor(omar, Market.Purchase(address(plain), 1, 1 ether), 1 ether);
  }

  // Offers

  function test_OfferAndAccept() public {
    _list(plain, 1, 9 ether);
    vm.prank(omar);
    uint256 number = market.makeOffer{value: 3 ether}(_offer(address(plain), 1, false, 3 ether, soon, 0));
    assertEq(address(market).balance, 3 ether);
    vm.prank(sara);
    market.acceptOffer(number, 1, '');
    assertEq(plain.ownerOf(1), omar);
    assertEq(sara.balance, 102.97 ether);
    assertEq(treasury.balance, 0.03 ether);
    assertEq(address(market).balance, 0);
    (address seller,,,,,,,) = market.listings(address(plain), 1);
    assertEq(seller, address(0), 'the listing goes with the token');
    vm.prank(sara);
    vm.expectRevert(Market.OfferNotFound.selector);
    market.acceptOffer(number, 1, '');
  }

  function test_CollectionOffer() public {
    vm.prank(omar);
    uint256 number = market.makeOffer{value: 3 ether}(_offer(address(plain), 99, true, 3 ether, soon, 0));
    vm.prank(sara);
    market.acceptOffer(number, 4, '');
    assertEq(plain.ownerOf(4), omar);
  }

  function test_OfferOnlyCoversItsToken() public {
    vm.prank(omar);
    uint256 number = market.makeOffer{value: 3 ether}(_offer(address(plain), 1, false, 3 ether, soon, 0));
    vm.prank(sara);
    vm.expectRevert(Market.WrongToken.selector);
    market.acceptOffer(number, 2, '');
    vm.prank(lena);
    vm.expectRevert(Market.NotTokenOwner.selector);
    market.acceptOffer(number, 1, '');
  }

  function test_CancelOffer() public {
    vm.prank(omar);
    uint256 number = market.makeOffer{value: 3 ether}(_offer(address(plain), 1, false, 3 ether, soon, 0));
    vm.prank(lena);
    vm.expectRevert(Market.NotAuthorized.selector);
    market.cancelOffer(number);
    vm.warp(soon + 1);
    vm.prank(sara);
    vm.expectRevert(Market.Expired.selector);
    market.acceptOffer(number, 1, '');
    vm.prank(omar);
    market.cancelOffer(number);
    assertEq(omar.balance, 100 ether);
    vm.prank(omar);
    vm.expectRevert(Market.OfferNotFound.selector);
    market.cancelOffer(number);
  }

  function test_ReplacingAnOfferOnlyMovesTheDifference() public {
    vm.startPrank(omar);
    uint256 first = market.makeOffer{value: 3 ether}(_offer(address(plain), 1, false, 3 ether, soon, 0));
    uint256 second = market.makeOffer{value: 2 ether}(_offer(address(plain), 1, false, 5 ether, soon, first));
    assertEq(address(market).balance, 5 ether);
    (address maker,,,,,,) = market.offers(first);
    assertEq(maker, address(0));
    vm.expectRevert(Market.InsufficientPayment.selector);
    market.makeOffer{value: 1 ether}(_offer(address(plain), 1, false, 7 ether, soon, second));
    uint256 third = market.makeOffer(_offer(address(plain), 0, true, 1 ether, soon, second));
    vm.stopPrank();
    assertEq(omar.balance, 99 ether);
    assertEq(address(market).balance, 1 ether);

    vm.prank(lena);
    vm.expectRevert(Market.NotAuthorized.selector);
    market.makeOffer(_offer(address(plain), 1, false, 1 ether, soon, third));
  }

  function test_InvalidOffersRevert() public {
    vm.startPrank(omar);
    vm.expectRevert(Market.InvalidPrice.selector);
    market.makeOffer(_offer(address(plain), 1, false, 0, soon, 0));
    vm.expectRevert(Market.InvalidTime.selector);
    market.makeOffer{value: 1}(_offer(address(plain), 1, false, 1, uint48(block.timestamp), 0));
    vm.expectRevert(Market.InvalidAddress.selector);
    market.makeOffer{value: 1}(_offer(lena, 1, false, 1, soon, 0));
    vm.stopPrank();
  }

  // Offers for some of the tokens

  function test_OfferForASetOfTokens() public {
    bytes memory set = _set(2, 5);
    vm.prank(omar);
    uint256 number = market.makeOffer{value: 3 ether}(_setOffer(set, 3 ether));
    vm.startPrank(sara);
    vm.expectRevert(Market.WrongToken.selector);
    market.acceptOffer(number, 1, set);
    vm.expectRevert(Market.WrongToken.selector);
    market.acceptOffer(number, 1, _set(1, 5));
    vm.expectRevert(Market.WrongToken.selector);
    market.acceptOffer(number, 2, '');
    vm.expectRevert(Market.WrongToken.selector);
    market.acceptOffer(number, 4000, set);
    vm.expectRevert(Market.WrongToken.selector);
    market.acceptOffer(number, 0, set);
    market.acceptOffer(number, 5, set);
    vm.expectRevert(Market.OfferNotFound.selector);
    market.acceptOffer(number, 2, set);
    vm.stopPrank();
    assertEq(plain.ownerOf(5), omar);
    assertEq(sara.balance, 102.97 ether);
    assertEq(address(market).balance, 0);
  }

  function test_SetIsAnnounced() public {
    bytes memory set = _set(2, 5);
    vm.expectEmit(address(market));
    emit Market.OfferMade(1, address(plain), omar, Market.OfferScope.Set, 0, set, 3 ether, soon);
    vm.prank(omar);
    market.makeOffer{value: 3 ether}(_setOffer(set, 3 ether));
    (,,,,, Market.OfferScope scope, uint256 target) = market.offers(1);
    assertEq(uint8(scope), uint8(Market.OfferScope.Set));
    assertEq(target, uint256(keccak256(set)));
  }

  function test_TheSameHashAsATokenIsNotASet() public {
    bytes memory set = _set(2, 5);
    vm.prank(omar);
    uint256 number = market.makeOffer{value: 1}(_offer(address(plain), uint256(keccak256(set)), false, 1, soon, 0));
    vm.prank(sara);
    vm.expectRevert(Market.WrongToken.selector);
    market.acceptOffer(number, 2, set);
  }

  function test_InvalidSetsRevert() public {
    vm.startPrank(omar);
    vm.expectRevert(Market.InvalidSet.selector);
    market.makeOffer{value: 1}(_setOffer('', 1));
    vm.expectRevert(Market.InvalidSet.selector);
    market.makeOffer{value: 1}(_setOffer(new bytes(4097), 1));
    market.makeOffer{value: 1}(_setOffer(new bytes(4096), 1));
    Market.OfferInput memory input = _offer(address(plain), 1, false, 1, soon, 0);
    input.tokens = _set(1, 2);
    vm.expectRevert(Market.InvalidSet.selector);
    market.makeOffer{value: 1}(input);
    input.scope = Market.OfferScope.Collection;
    vm.expectRevert(Market.InvalidSet.selector);
    market.makeOffer{value: 1}(input);
    vm.stopPrank();
  }

  function test_ReplacingASetWithATokenAndBack() public {
    vm.startPrank(omar);
    uint256 first = market.makeOffer{value: 3 ether}(_setOffer(_set(2, 5), 3 ether));
    uint256 second = market.makeOffer(_offer(address(plain), 3, false, 2 ether, soon, first));
    Market.OfferInput memory input = _setOffer(_set(1, 4), 5 ether);
    input.replacedOfferId = second;
    uint256 third = market.makeOffer{value: 3 ether}(input);
    vm.stopPrank();
    assertEq(omar.balance, 95 ether);
    vm.prank(sara);
    market.acceptOffer(third, 4, _set(1, 4));
    assertEq(plain.ownerOf(4), omar);
  }

  // Auctions

  function test_AuctionLifecycle() public {
    _open(1, 1 ether, 1 days);
    assertEq(plain.ownerOf(1), address(market));
    assertEq(market.minimumBid(address(plain), 1), 1 ether);

    vm.warp(block.timestamp + 30 days);
    _bid(omar, 1, 1 ether);
    assertEq(_ends(1), block.timestamp + 1 days, 'the first bid starts the clock');

    assertEq(market.minimumBid(address(plain), 1), 1.05 ether);
    vm.prank(lena);
    vm.expectRevert(abi.encodeWithSelector(Market.BidTooLow.selector, 1.05 ether));
    market.placeBid{value: 1.04 ether}(address(plain), 1);
    _bid(lena, 1, 2 ether);
    assertEq(omar.balance, 100 ether, 'the bidder before is paid back at once');
    assertEq(address(market).balance, 2 ether);

    vm.expectRevert(Market.AuctionActive.selector);
    market.settleAuction(address(plain), 1);
    vm.warp(_ends(1));
    vm.prank(omar);
    vm.expectRevert(Market.AuctionEnded.selector);
    market.placeBid{value: 5 ether}(address(plain), 1);

    market.settleAuction(address(plain), 1);
    assertEq(plain.ownerOf(1), lena);
    assertEq(sara.balance, 101.98 ether);
    assertEq(address(market).balance, 0);
    vm.expectRevert(Market.AuctionNotFound.selector);
    market.settleAuction(address(plain), 1);
  }

  function test_LateBidExtendsTheAuction() public {
    _open(1, 1 ether, 1 days);
    _bid(omar, 1, 1 ether);
    uint256 ends = _ends(1);
    vm.warp(ends - 10 minutes);
    _bid(lena, 1, 2 ether);
    assertEq(_ends(1), ends, 'exactly ten minutes left is not late');
    vm.warp(ends - 3);
    _bid(omar, 1, 3 ether);
    assertEq(_ends(1), ends - 3 + 10 minutes);
  }

  function test_CancelOnlyBeforeTheFirstBid() public {
    _open(1, 1 ether, 1 days);
    vm.prank(omar);
    vm.expectRevert(Market.NotAuthorized.selector);
    market.cancelAuction(address(plain), 1);
    vm.prank(sara);
    market.cancelAuction(address(plain), 1);
    assertEq(plain.ownerOf(1), sara);

    _open(1, 1 ether, 1 days);
    _bid(omar, 1, 1 ether);
    vm.prank(sara);
    vm.expectRevert(Market.AuctionActive.selector);
    market.cancelAuction(address(plain), 1);
  }

  function test_AuctionThatOpensLater() public {
    uint48 opens = uint48(block.timestamp + 3 days);
    vm.prank(sara);
    market.startAuction(address(plain), 1, 1 ether, opens, 1 days);
    assertEq(plain.ownerOf(1), address(market));
    vm.warp(opens - 1);
    vm.prank(omar);
    vm.expectRevert(Market.NotStarted.selector);
    market.placeBid{value: 1 ether}(address(plain), 1);
    uint256 before = vm.snapshotState();
    vm.prank(sara);
    market.cancelAuction(address(plain), 1);
    assertEq(plain.ownerOf(1), sara);
    vm.revertToState(before);
    vm.warp(opens);
    _bid(omar, 1, 1 ether);
    assertEq(_ends(1), opens + 1 days);
  }

  function test_InvalidAuctionsRevert() public {
    vm.startPrank(sara);
    vm.expectRevert(Market.InvalidTime.selector);
    market.startAuction(address(plain), 1, 1, uint48(block.timestamp + 181 days), 1 days);
    vm.expectRevert(Market.InvalidPrice.selector);
    market.startAuction(address(plain), 1, 0, 0, 1 days);
    vm.expectRevert(Market.InvalidDuration.selector);
    market.startAuction(address(plain), 1, 1, 0, 9 minutes);
    vm.expectRevert(Market.InvalidDuration.selector);
    market.startAuction(address(plain), 1, 1, 0, 31 days);
    vm.stopPrank();
    vm.prank(omar);
    vm.expectRevert(Market.NotTokenOwner.selector);
    market.startAuction(address(plain), 1, 1, 0, 1 days);
    vm.expectRevert(Market.AuctionNotFound.selector);
    market.placeBid{value: 1}(address(plain), 1);
    vm.expectRevert(Market.AuctionNotFound.selector);
    market.settleAuction(address(plain), 1);
    _open(1, 1 ether, 1 days);
    vm.expectRevert(Market.AuctionActive.selector);
    market.settleAuction(address(plain), 1);
    vm.expectRevert(Market.AuctionNotFound.selector);
    market.rescueBid(address(plain), 1);
  }

  function test_StartingAnAuctionUnlists() public {
    _list(plain, 1, 1 ether);
    _open(1, 1 ether, 1 days);
    vm.prank(omar);
    vm.expectRevert(Market.NotListed.selector);
    market.buy{value: 1 ether}(_purchases(address(plain), 1, 1 ether));
  }

  function test_RescueBidWhenTheTokenCannotMove() public {
    Stuck stuck = new Stuck();
    stuck.mint(sara);
    vm.startPrank(sara);
    stuck.setApprovalForAll(address(market), true);
    market.startAuction(address(stuck), 1, 1 ether, 0, 1 days);
    vm.stopPrank();
    vm.prank(omar);
    market.placeBid{value: 4 ether}(address(stuck), 1);
    stuck.freeze(true);
    vm.warp(block.timestamp + 1 days);
    vm.expectRevert('frozen');
    market.settleAuction(address(stuck), 1);
    vm.expectRevert(Market.AuctionActive.selector);
    market.rescueBid(address(stuck), 1);
    vm.warp(block.timestamp + 7 days);
    market.rescueBid(address(stuck), 1);
    assertEq(omar.balance, 100 ether);
    assertEq(address(market).balance, 0);
    stuck.freeze(false);
    vm.prank(sara);
    market.cancelAuction(address(stuck), 1);
    assertEq(stuck.ownerOf(1), sara);
  }

  // Collections that do not play by the rules

  function test_DishonestCollectionCannotEraseABid() public {
    Liar liar = new Liar();
    liar.setHolder(address(this));
    vm.expectRevert(Market.TransferFailed.selector);
    market.startAuction(address(liar), 1, 1 ether, 0, 1 days);

    // It could still move the token for real once and lie later.
    Shifty shifty = new Shifty();
    market.startAuction(address(shifty), 1, 1 ether, 0, 1 days);
    vm.prank(omar);
    market.placeBid{value: 5 ether}(address(shifty), 1);
    vm.expectRevert(Market.AuctionActive.selector);
    market.startAuction(address(shifty), 1, 1 ether, 0, 1 days);
    vm.warp(block.timestamp + 9 days);
    market.rescueBid(address(shifty), 1);
    assertEq(omar.balance, 100 ether);
  }

  function test_OnlyTheOwnerCanSell() public {
    Careless careless = new Careless();
    careless.give(sara, 1);
    vm.prank(omar);
    vm.expectRevert(Market.NotTokenOwner.selector);
    market.startAuction(address(careless), 1, 1, 0, 1 days);
    vm.prank(omar);
    uint256 number = market.makeOffer{value: 1}(_offer(address(careless), 1, false, 1, soon, 0));
    vm.prank(omar);
    vm.expectRevert(Market.NotTokenOwner.selector);
    market.acceptOffer(number, 1, '');
    assertEq(careless.ownerOf(1), sara);
  }

  // Royalties and fees

  function test_RoyaltyIsPaidAndCapped() public {
    WithRoyalty token = new WithRoyalty();
    token.setRoyalty(artist, 500);
    token.mint(sara);
    token.mint(sara);
    vm.prank(sara);
    token.setApprovalForAll(address(market), true);
    _list(token, 1, 10 ether);
    _buy(omar, address(token), 1, 10 ether, 10 ether);
    assertEq(artist.balance, 0.5 ether);
    assertEq(sara.balance, 109.4 ether);

    token.setRoyalty(artist, 9000);
    _list(token, 2, 10 ether);
    _buy(omar, address(token), 2, 10 ether, 10 ether);
    assertEq(artist.balance, 1.5 ether, 'ten percent at most');
  }

  function test_CollectionWithoutRoyaltiesStillSells() public {
    Careless careless = new Careless(); // has no royaltyInfo at all
    careless.give(sara, 1);
    _listAt(address(careless), 1, 1 ether);
    _buy(omar, address(careless), 1, 1 ether, 1 ether);
    assertEq(careless.ownerOf(1), omar);
    assertEq(sara.balance, 100.99 ether);

    Silent silent = new Silent();
    (address to, uint256 amount) = market.royaltyOf(address(silent), 1, 1 ether);
    assertEq(to, address(0));
    assertEq(amount, 0);
  }

  function test_FeeIsFixedWhenListed() public {
    _list(plain, 1, 10 ether);
    vm.prank(admin);
    market.setFee(500);
    _buy(omar, address(plain), 1, 10 ether, 10 ether);
    assertEq(treasury.balance, 0.1 ether);
    _list(plain, 2, 10 ether);
    _buy(omar, address(plain), 2, 10 ether, 10 ether);
    assertEq(treasury.balance, 0.6 ether);
  }

  // People and contracts that refuse money

  function test_RejectedRefundIsHeld() public {
    Picky picky = new Picky();
    vm.deal(address(picky), 10 ether);
    _open(1, 1 ether, 1 days);
    picky.run(address(market), 2 ether, abi.encodeCall(market.placeBid, (address(plain), 1)));
    _bid(omar, 1, 3 ether);
    assertEq(market.owed(address(picky)), 2 ether, 'a bidder that refuses money cannot block the next bid');
    assertEq(address(market).balance, 5 ether);
    (uint256 balance, uint256 waiting) = market.purse(address(picky));
    assertEq(balance, 8 ether);
    assertEq(waiting, 2 ether);
    vm.expectRevert(Market.TransferFailed.selector);
    market.withdraw(address(picky));
    picky.setOpen(true);
    market.withdraw(address(picky));
    assertEq(address(picky).balance, 10 ether);
    vm.expectRevert(Market.NothingOwed.selector);
    market.withdraw(address(picky));
  }

  function test_RejectedProceedsAreHeld() public {
    Picky picky = new Picky();
    uint256 id = plain.mint(address(picky));
    picky.run(address(plain), 0, abi.encodeCall(plain.setApprovalForAll, (address(market), true)));
    picky.run(address(market), 0, abi.encodeCall(market.list, (_inputs(plain, id, 1 ether))));
    _buy(omar, address(plain), id, 1 ether, 1 ether);
    assertEq(plain.ownerOf(id), omar);
    assertEq(market.owed(address(picky)), 0.99 ether);
  }

  function test_NoReentrancyDuringPayment() public {
    Greedy greedy = new Greedy(market);
    uint256 id = plain.mint(address(greedy));
    vm.prank(omar);
    uint256 number = market.makeOffer{value: 5 ether}(_offer(address(plain), id, false, 5 ether, soon, 0));
    greedy.run(address(plain), 0, abi.encodeCall(plain.setApprovalForAll, (address(market), true)));
    greedy.plan(abi.encodeCall(market.acceptOffer, (number, id, '')));
    greedy.run(address(market), 0, abi.encodeCall(market.acceptOffer, (number, id, '')));
    assertTrue(greedy.tried());
    assertFalse(greedy.worked());
    assertEq(address(market).balance, 0);
    assertEq(address(greedy).balance, 4.95 ether);
  }

  function test_WithdrawCannotBeReentered() public {
    Greedy greedy = new Greedy(market);
    vm.deal(address(greedy), 2 ether);
    greedy.plan(abi.encodeCall(market.withdraw, (address(greedy))));
    // The first payment runs out of gas while the receiver tries to be clever, so it waits in `owed`.
    vm.prank(omar);
    market.makeOffer{value: 10 ether}(_offer(address(plain), 1, false, 10 ether, soon, 0));
    greedy.run(
      address(market), 2 ether, abi.encodeCall(market.makeOffer, (_offer(address(plain), 1, false, 2 ether, soon, 0)))
    );
    greedy.run(address(market), 0, abi.encodeCall(market.cancelOffer, (2)));
    if (market.owed(address(greedy)) > 0) market.withdraw(address(greedy));
    assertEq(address(greedy).balance, 2 ether);
    assertEq(address(market).balance, 10 ether);
  }

  // Owner

  function test_PauseNeverBlocksExits() public {
    _list(plain, 1, 1 ether);
    _open(2, 1 ether, 1 days);
    _bid(omar, 2, 1 ether);
    _open(3, 1 ether, 1 days);
    vm.prank(omar);
    uint256 number = market.makeOffer{value: 1 ether}(_offer(address(plain), 4, false, 1 ether, soon, 0));

    vm.expectRevert();
    market.setPaused(true);
    vm.prank(admin);
    market.setPaused(true);

    bytes4 no = Market.MarketPaused.selector;
    Market.ListingInput[] memory inputs = _inputs(plain, 4, 1 ether);
    vm.startPrank(sara);
    vm.expectRevert(no);
    market.list(inputs);
    vm.expectRevert(no);
    market.acceptOffer(number, 4, '');
    vm.expectRevert(no);
    market.startAuction(address(plain), 4, 1, 0, 1 days);
    vm.expectRevert(no);
    market.placeBid{value: 9 ether}(address(plain), 2);
    vm.expectRevert(no);
    market.makeOffer{value: 1}(_offer(address(plain), 1, false, 1, soon, 0));
    vm.expectRevert(no);
    market.buy{value: 1 ether}(_purchases(address(plain), 1, 1 ether));

    market.unlist(_tokens(plain, 1));
    market.cancelAuction(address(plain), 3);
    vm.stopPrank();
    vm.prank(omar);
    market.cancelOffer(number);
    vm.warp(block.timestamp + 1 days);
    market.settleAuction(address(plain), 2);
    assertEq(plain.ownerOf(2), omar);
    assertEq(address(market).balance, 0);
  }

  function test_OwnerPowersAreLimited() public {
    vm.startPrank(admin);
    vm.expectRevert(Market.InvalidFee.selector);
    market.setFee(501);
    vm.expectRevert(Market.InvalidAddress.selector);
    market.setTreasury(address(0));
    market.setTreasury(lena);
    vm.stopPrank();
    assertEq(market.treasury(), lena);
    vm.expectRevert();
    market.setFee(1);
    vm.expectRevert();
    market.setTreasury(omar);
  }

  function test_PlainTransfersRevert() public {
    vm.prank(omar);
    (bool ok,) = address(market).call{value: 1 ether}('');
    assertFalse(ok);
  }

  // Any numbers

  function testFuzz_PaymentsAddUp(uint96 price, uint16 fee, uint96 royalty, uint96 extra) public {
    price = uint96(bound(price, 1, 1_000_000 ether));
    extra = uint96(bound(extra, 0, 1000 ether));
    fee = uint16(bound(fee, 0, 500));
    royalty = uint96(bound(royalty, 0, 10_000));
    vm.prank(admin);
    market.setFee(fee);
    WithRoyalty token = new WithRoyalty();
    token.setRoyalty(artist, royalty);
    token.mint(sara);
    vm.prank(sara);
    token.setApprovalForAll(address(market), true);
    _list(token, 1, price);
    vm.deal(omar, uint256(price) + extra);
    uint256 before = sara.balance;
    _buy(omar, address(token), 1, price, uint256(price) + extra);
    uint256 got = sara.balance - before;
    assertEq(got + artist.balance + treasury.balance, price);
    assertEq(omar.balance, extra);
    assertLe(artist.balance, uint256(price) / 10);
    assertGe(got, uint256(price) * 85 / 100);
    assertEq(address(market).balance, 0);
  }

  function testFuzz_MinimumBidAlwaysRises(uint96 first) public {
    first = uint96(bound(first, 1, type(uint96).max / 2));
    _open(1, 1, 1 days);
    vm.deal(omar, first);
    _bid(omar, 1, first);
    uint256 least = market.minimumBid(address(plain), 1);
    assertGt(least, first);
    assertLe(least, uint256(first) + uint256(first) / 20 + 1);
  }

  function testFuzz_PriceOnlyFalls(uint96 high, uint96 low, uint32 wait, uint32 fall, uint32 a, uint32 b) public {
    high = uint96(bound(high, 1, type(uint96).max));
    low = uint96(bound(low, 1, high));
    uint48 start = uint48(block.timestamp + bound(wait, 0, 60 days));
    uint48 ends = start + uint48(bound(fall, 1, 100 days));
    _listAs(plain, 1, address(0), Terms(high, low, start, ends, ends + 1 days));
    uint256 early = bound(a, start, ends + 1 days);
    uint256 late = bound(b, early, ends + 1 days);
    vm.warp(start);
    assertEq(market.priceOf(address(plain), 1), high);
    vm.warp(early);
    uint256 before = market.priceOf(address(plain), 1);
    vm.warp(late);
    uint256 later = market.priceOf(address(plain), 1);
    assertLe(later, before);
    assertLe(before, high);
    assertGe(later, low);
    if (late >= ends) assertEq(later, low);
    vm.deal(omar, high);
    _buy(omar, address(plain), 1, uint96(before), before);
    assertEq(omar.balance, high - later);
    assertEq(address(market).balance, 0);
  }

  function testFuzz_ASetCoversExactlyItsBits(bytes memory set, uint256 id) public {
    vm.assume(set.length > 0);
    id = bound(id, 0, set.length * 8 + 20);
    bool covered = id < set.length * 8 && uint8(set[id / 8]) & (2 ** (id % 8)) != 0;
    Careless token = new Careless();
    token.give(sara, id);
    Market.OfferInput memory input = _setOffer(set, 1 ether);
    input.collection = address(token);
    vm.prank(omar);
    uint256 number = market.makeOffer{value: 1 ether}(input);
    vm.prank(sara);
    if (!covered) vm.expectRevert(Market.WrongToken.selector);
    market.acceptOffer(number, id, set);
    assertEq(token.ownerOf(id), covered ? omar : sara);
  }

  // Helpers

  function _listAs(Plain token, uint256 id, address buyer, Terms memory terms) internal {
    Market.ListingInput[] memory inputs = new Market.ListingInput[](1);
    inputs[0] = Market.ListingInput(address(token), id, buyer, terms);
    vm.prank(sara);
    market.list(inputs);
  }

  function _refused(Terms memory terms, bytes4 reason) internal {
    Market.ListingInput[] memory inputs = new Market.ListingInput[](1);
    inputs[0] = Market.ListingInput(address(plain), 1, address(0), terms);
    vm.prank(sara);
    vm.expectRevert(reason);
    market.list(inputs);
  }

  function _set(uint256 a, uint256 b) internal pure returns (bytes memory set) {
    set = new bytes(1);
    set[0] = bytes1(uint8(2 ** a | 2 ** b));
  }

  function _setOffer(bytes memory set, uint96 amount) internal view returns (Market.OfferInput memory) {
    return Market.OfferInput(address(plain), Market.OfferScope.Set, 0, set, amount, soon, 0);
  }

  function _inputs(Plain token, uint256 id, uint96 price) internal view returns (Market.ListingInput[] memory inputs) {
    inputs = new Market.ListingInput[](1);
    inputs[0] = Market.ListingInput(address(token), id, address(0), _flat(price));
  }

  function _flat(uint96 price) internal view returns (Terms memory) {
    return Terms(price, price, 0, 0, soon);
  }

  function _offer(
    address collection,
    uint256 id,
    bool any,
    uint96 amount,
    uint48 expiry,
    uint256 replaced
  ) internal pure returns (Market.OfferInput memory) {
    Market.OfferScope scope = any ? Market.OfferScope.Collection : Market.OfferScope.Token;
    return Market.OfferInput(collection, scope, id, '', amount, expiry, replaced);
  }

  function _purchases(
    address token,
    uint256 id,
    uint96 most
  ) internal pure returns (Market.Purchase[] memory purchases) {
    purchases = new Market.Purchase[](1);
    purchases[0] = Market.Purchase(token, id, most);
  }

  function _tokens(Plain token, uint256 id) internal pure returns (Market.Token[] memory tokens) {
    tokens = new Market.Token[](1);
    tokens[0] = Market.Token(address(token), id);
  }

  function _list(Plain token, uint256 id, uint96 price) internal {
    _listAt(address(token), id, price);
  }

  function _listAt(address token, uint256 id, uint96 price) internal {
    Market.ListingInput[] memory inputs = _inputs(Plain(token), id, price);
    vm.prank(sara);
    market.list(inputs);
  }

  function _buy(address who, address token, uint256 id, uint96 most, uint256 value) internal {
    Market.Purchase[] memory purchases = _purchases(token, id, most);
    vm.prank(who);
    market.buy{value: value}(purchases);
  }

  function _open(uint256 id, uint96 reserve, uint32 length) internal {
    vm.prank(sara);
    market.startAuction(address(plain), id, reserve, 0, length);
  }

  function _bid(address who, uint256 id, uint256 amount) internal {
    vm.prank(who);
    market.placeBid{value: amount}(address(plain), id);
  }

  function _ends(uint256 id) internal view returns (uint256 ends) {
    (,,,,, ends,,) = market.auctions(address(plain), id);
  }
}

/// @dev Hands the token over for real and then claims it never left.
contract Shifty {
  address holder = msg.sender;

  function ownerOf(uint256) external view returns (address) {
    return holder;
  }

  function transferFrom(address, address to, uint256) external {
    holder = to == address(0) ? address(0) : to;
  }
}

/// @dev Answers every call with nothing.
contract Silent {
  fallback() external {}
}
