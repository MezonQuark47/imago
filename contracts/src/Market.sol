// SPDX-License-Identifier: AGPL-3.0-or-later
pragma solidity 0.8.33;

import {IEditionMarket, IEditions, Terms} from './IEditions.sol';
import {Ownable, Ownable2Step} from '@openzeppelin/contracts/access/Ownable2Step.sol';
import {IERC2981} from '@openzeppelin/contracts/interfaces/IERC2981.sol';
import {IERC721} from '@openzeppelin/contracts/token/ERC721/IERC721.sol';
import {LowLevelCall} from '@openzeppelin/contracts/utils/LowLevelCall.sol';
import {ReentrancyGuardTransient} from '@openzeppelin/contracts/utils/ReentrancyGuardTransient.sol';
import {Math} from '@openzeppelin/contracts/utils/math/Math.sol';

/// @title Market
/// @notice Fixed and falling prices, editions, offers and auctions for ERC-721 tokens, paid in the native coin
contract Market is IEditionMarket, Ownable2Step, ReentrancyGuardTransient {
  enum OfferScope {
    Token,
    Set,
    Collection
  }

  enum SaleKind {
    Listing,
    Offer,
    Auction,
    Edition
  }

  // With a `buyer`, nobody else can buy. An edition has no `seller`: whoever owns the collection is paid.
  struct Listing {
    address seller;
    uint96 price;
    uint96 endPrice;
    uint48 start;
    uint48 fallsUntil;
    uint48 expiry;
    uint16 feeBps;
    address buyer;
  }

  // `target` is the token, or the hash of the set of tokens that was announced with the offer.
  struct Offer {
    address maker;
    uint96 amount;
    address collection;
    uint48 expiry;
    uint16 feeBps;
    OfferScope scope;
    uint256 target;
  }

  struct Auction {
    address seller;
    uint96 reserve;
    address bidder;
    uint96 bid;
    uint48 start;
    uint48 endsAt;
    uint32 duration;
    uint16 feeBps;
  }

  struct ListingInput {
    address collection;
    uint256 tokenId;
    address buyer;
    Terms terms;
  }

  // `tokens` has one bit for every token ID, starting with the lowest bit of the first byte.
  struct OfferInput {
    address collection;
    OfferScope scope;
    uint256 tokenId;
    bytes tokens;
    uint96 amount;
    uint48 expiry;
    uint256 replacedOfferId;
  }

  struct Purchase {
    address collection;
    uint256 tokenId;
    uint96 maxPrice;
  }

  struct Token {
    address collection;
    uint256 tokenId;
  }

  struct Trade {
    SaleKind kind;
    address collection;
    uint256 tokenId;
    uint256 count;
    address seller;
    address buyer;
    uint256 price;
    uint256 feeBps;
  }

  uint256 public constant MAX_FEE_BPS = 500;
  uint256 public constant MAX_ROYALTY_BPS = 1000;
  uint256 public constant MAX_LIFETIME = 180 days;
  uint256 public constant MAX_AUCTION_DURATION = 30 days;
  uint256 public constant MAX_SET_BYTES = 4096;
  uint256 public constant BID_EXTENSION = 10 minutes;
  uint256 public constant BID_INCREMENT_BPS = 500;
  uint256 public constant RESCUE_DELAY = 7 days;

  mapping(address collection => mapping(uint256 tokenId => Listing)) public listings;
  mapping(address collection => mapping(uint256 editionId => Listing)) public editionListings;
  mapping(address collection => mapping(uint256 tokenId => Auction)) public auctions;
  mapping(uint256 offerId => Offer) public offers;
  mapping(address account => uint256) public owed;

  uint256 public offerCount;
  address public treasury;
  uint16 public feeBps = 100;
  bool public paused;

  event Listed(address indexed collection, uint256 indexed tokenId, address indexed seller, address buyer, Terms terms);
  event Unlisted(address indexed collection, uint256 indexed tokenId);
  event EditionListed(address indexed collection, uint256 indexed editionId, Terms terms);
  event EditionUnlisted(address indexed collection, uint256 indexed editionId);
  event Sold(
    address indexed collection,
    uint256 indexed tokenId,
    address indexed buyer,
    address seller,
    uint256 price,
    uint256 fee,
    uint256 royalty,
    SaleKind kind
  );
  event OfferMade(
    uint256 indexed offerId,
    address indexed collection,
    address indexed maker,
    OfferScope scope,
    uint256 tokenId,
    bytes tokens,
    uint256 amount,
    uint256 expiry
  );
  event OfferClosed(uint256 indexed offerId, bool accepted);
  event AuctionStarted(
    address indexed collection,
    uint256 indexed tokenId,
    address indexed seller,
    uint256 reserve,
    uint256 start,
    uint256 duration
  );
  event BidPlaced(
    address indexed collection, uint256 indexed tokenId, address indexed bidder, uint256 amount, uint256 endsAt
  );
  event BidRescued(address indexed collection, uint256 indexed tokenId, address indexed bidder);
  event AuctionClosed(address indexed collection, uint256 indexed tokenId);
  event PaymentHeld(address indexed account, uint256 amount);
  event PaymentWithdrawn(address indexed account, uint256 amount);
  event FeeUpdated(uint256 feeBps);
  event TreasuryUpdated(address treasury);
  event PausedUpdated(bool paused);

  error MarketPaused();
  error InvalidAddress();
  error InvalidFee();
  error InvalidPrice();
  error InvalidTime();
  error InvalidDuration();
  error InvalidSet();
  error NotAuthorized();
  error NotTokenOwner();
  error MarketNotApproved();
  error NotListed();
  error NotStarted();
  error Expired();
  error ReservedForAnother();
  error PriceIncreased();
  error InsufficientPayment();
  error NothingPurchased();
  error OfferNotFound();
  error WrongToken();
  error AuctionNotFound();
  error AuctionActive();
  error AuctionEnded();
  error BidTooLow(uint256 minimum);
  error TransferFailed();
  error NothingOwed();

  modifier whenOpen() {
    if (paused) revert MarketPaused();
    _;
  }

  constructor(address initialOwner, address initialTreasury) Ownable(initialOwner) {
    _setTreasury(initialTreasury);
  }

  function list(ListingInput[] calldata inputs) external whenOpen {
    for (uint256 i; i < inputs.length; ++i) {
      ListingInput calldata input = inputs[i];
      IERC721 token = IERC721(input.collection);
      if (token.ownerOf(input.tokenId) != msg.sender) revert NotTokenOwner();
      if (!token.isApprovedForAll(msg.sender, address(this)) && token.getApproved(input.tokenId) != address(this)) {
        revert MarketNotApproved();
      }
      Terms memory terms = _checked(input.terms);
      listings[input.collection][input.tokenId] = _listing(msg.sender, input.buyer, terms);
      emit Listed(input.collection, input.tokenId, msg.sender, input.buyer, terms);
    }
  }

  // Anyone may clear a listing whose seller no longer holds the token, so that it cannot wake up when the token returns.
  function unlist(Token[] calldata tokens) external {
    for (uint256 i; i < tokens.length; ++i) {
      (address collection, uint256 tokenId) = (tokens[i].collection, tokens[i].tokenId);
      address seller = listings[collection][tokenId].seller;
      if (seller == address(0)) revert NotListed();
      if (seller != msg.sender && IERC721(collection).ownerOf(tokenId) == seller) revert NotAuthorized();
      _unlist(collection, tokenId);
    }
  }

  function buy(Purchase[] calldata purchases) external payable nonReentrant whenOpen {
    uint256 spent;
    if (purchases.length == 1) {
      spent = _buy(msg.sender, purchases[0], msg.value);
    } else {
      for (uint256 i; i < purchases.length; ++i) {
        try this.buyFor(msg.sender, purchases[i], msg.value - spent) returns (uint256 price) {
          spent += price;
        } catch {}
      }
      if (spent == 0) revert NothingPurchased();
    }
    _send(msg.sender, msg.value - spent);
  }

  function buyFor(address buyer, Purchase calldata purchase, uint256 budget) external returns (uint256 price) {
    if (msg.sender != address(this)) revert NotAuthorized();
    return _buy(buyer, purchase, budget);
  }

  function listEdition(address collection, uint256 editionId, Terms calldata terms) external whenOpen {
    _requireArtist(collection);
    Terms memory checked = _checked(terms);
    editionListings[collection][editionId] = _listing(address(0), address(0), checked);
    emit EditionListed(collection, editionId, checked);
  }

  function unlistEdition(address collection, uint256 editionId) external {
    _requireArtist(collection);
    if (editionListings[collection][editionId].price == 0) revert NotListed();
    delete editionListings[collection][editionId];
    emit EditionUnlisted(collection, editionId);
  }

  function buyCopies(
    address collection,
    uint256 editionId,
    uint256 count,
    uint96 maxPrice
  ) external payable nonReentrant whenOpen {
    Listing memory listing = editionListings[collection][editionId];
    uint256 price = _priceNow(listing);
    if (price > maxPrice) revert PriceIncreased();
    if (count == 0) revert NothingPurchased();
    if (msg.value < price * count) revert InsufficientPayment();
    address artist = Ownable(collection).owner();
    if (artist == address(0)) revert NotListed();
    uint256 tokenId = IEditions(collection).mintCopies(msg.sender, editionId, count);
    for (uint256 i; i < count; ++i) {
      if (IERC721(collection).ownerOf(tokenId + i) != msg.sender) revert TransferFailed();
    }
    _settle(Trade(SaleKind.Edition, collection, tokenId, count, artist, msg.sender, price, listing.feeBps));
    _send(msg.sender, msg.value - price * count);
  }

  function priceOf(address collection, uint256 tokenId) external view returns (uint256) {
    return _priceNow(listings[collection][tokenId]);
  }

  function editionPriceOf(address collection, uint256 editionId) external view returns (uint256) {
    return _priceNow(editionListings[collection][editionId]);
  }

  function makeOffer(OfferInput calldata input) external payable nonReentrant whenOpen returns (uint256 offerId) {
    if (input.amount == 0) revert InvalidPrice();
    if (input.collection.code.length == 0) revert InvalidAddress();
    if (input.expiry <= block.timestamp || input.expiry > block.timestamp + MAX_LIFETIME) revert InvalidTime();
    uint256 funds = msg.value;
    if (input.replacedOfferId != 0) funds += _closeOwnOffer(input.replacedOfferId);
    if (funds < input.amount) revert InsufficientPayment();
    offerId = ++offerCount;
    offers[offerId] =
      Offer(msg.sender, input.amount, input.collection, input.expiry, feeBps, input.scope, _targetOf(input));
    emit OfferMade(
      offerId,
      input.collection,
      msg.sender,
      input.scope,
      input.scope == OfferScope.Token ? input.tokenId : 0,
      input.tokens,
      input.amount,
      input.expiry
    );
    _send(msg.sender, funds - input.amount);
  }

  function cancelOffer(uint256 offerId) external nonReentrant {
    _send(msg.sender, _closeOwnOffer(offerId));
  }

  function acceptOffer(uint256 offerId, uint256 tokenId, bytes calldata tokens) external nonReentrant whenOpen {
    Offer memory offer = offers[offerId];
    if (offer.maker == address(0)) revert OfferNotFound();
    if (block.timestamp > offer.expiry) revert Expired();
    if (!_covers(offer, tokenId, tokens)) revert WrongToken();
    delete offers[offerId];
    emit OfferClosed(offerId, true);
    if (listings[offer.collection][tokenId].seller != address(0)) _unlist(offer.collection, tokenId);
    _transfer(offer.collection, tokenId, msg.sender, offer.maker);
    _settle(Trade(SaleKind.Offer, offer.collection, tokenId, 1, msg.sender, offer.maker, offer.amount, offer.feeBps));
  }

  function startAuction(
    address collection,
    uint256 tokenId,
    uint96 reserve,
    uint48 start,
    uint32 duration
  ) external nonReentrant whenOpen {
    if (reserve == 0) revert InvalidPrice();
    if (start > block.timestamp + MAX_LIFETIME) revert InvalidTime();
    if (duration < BID_EXTENSION || duration > MAX_AUCTION_DURATION) revert InvalidDuration();
    if (auctions[collection][tokenId].seller != address(0)) revert AuctionActive();
    if (listings[collection][tokenId].seller != address(0)) _unlist(collection, tokenId);
    start = uint48(Math.max(start, block.timestamp));
    auctions[collection][tokenId] = Auction(msg.sender, reserve, address(0), 0, start, 0, duration, feeBps);
    _transfer(collection, tokenId, msg.sender, address(this));
    emit AuctionStarted(collection, tokenId, msg.sender, reserve, start, duration);
  }

  function placeBid(address collection, uint256 tokenId) external payable nonReentrant whenOpen {
    uint256 minimum = minimumBid(collection, tokenId);
    if (msg.value < minimum) revert BidTooLow(minimum);
    if (msg.value > type(uint96).max) revert InvalidPrice();
    Auction storage auction = auctions[collection][tokenId];
    if (block.timestamp < auction.start) revert NotStarted();
    (address outbid, uint256 refund) = (auction.bidder, auction.bid);
    if (outbid == address(0)) {
      auction.endsAt = uint48(block.timestamp + auction.duration);
    } else if (block.timestamp >= auction.endsAt) {
      revert AuctionEnded();
    } else if (auction.endsAt - block.timestamp < BID_EXTENSION) {
      auction.endsAt = uint48(block.timestamp + BID_EXTENSION);
    }
    (auction.bidder, auction.bid) = (msg.sender, uint96(msg.value));
    emit BidPlaced(collection, tokenId, msg.sender, msg.value, auction.endsAt);
    _send(outbid, refund);
  }

  function minimumBid(address collection, uint256 tokenId) public view returns (uint256) {
    Auction storage auction = auctions[collection][tokenId];
    if (auction.seller == address(0)) revert AuctionNotFound();
    if (auction.bidder == address(0)) return auction.reserve;
    return auction.bid + Math.mulDiv(auction.bid, BID_INCREMENT_BPS, 10_000, Math.Rounding.Ceil);
  }

  function settleAuction(address collection, uint256 tokenId) external nonReentrant {
    Auction memory auction = auctions[collection][tokenId];
    if (auction.seller == address(0)) revert AuctionNotFound();
    if (auction.bidder == address(0) || block.timestamp < auction.endsAt) revert AuctionActive();
    delete auctions[collection][tokenId];
    emit AuctionClosed(collection, tokenId);
    _transfer(collection, tokenId, address(this), auction.bidder);
    _settle(
      Trade(SaleKind.Auction, collection, tokenId, 1, auction.seller, auction.bidder, auction.bid, auction.feeBps)
    );
  }

  function cancelAuction(address collection, uint256 tokenId) external nonReentrant {
    Auction memory auction = auctions[collection][tokenId];
    if (auction.seller != msg.sender) revert NotAuthorized();
    if (auction.bidder != address(0)) revert AuctionActive();
    delete auctions[collection][tokenId];
    emit AuctionClosed(collection, tokenId);
    _transfer(collection, tokenId, address(this), msg.sender);
  }

  // A collection can refuse to move a token that was won. The winner is never stuck with it.
  function rescueBid(address collection, uint256 tokenId) external nonReentrant {
    Auction storage auction = auctions[collection][tokenId];
    (address bidder, uint256 amount) = (auction.bidder, auction.bid);
    if (bidder == address(0)) revert AuctionNotFound();
    if (block.timestamp < auction.endsAt + RESCUE_DELAY) revert AuctionActive();
    (auction.bidder, auction.bid, auction.endsAt) = (address(0), 0, 0);
    emit BidRescued(collection, tokenId, bidder);
    _send(bidder, amount);
  }

  function withdraw(address account) external nonReentrant {
    uint256 amount = owed[account];
    if (amount == 0) revert NothingOwed();
    owed[account] = 0;
    emit PaymentWithdrawn(account, amount);
    if (!LowLevelCall.callNoReturn(account, amount, '')) revert TransferFailed();
  }

  function purse(address account) external view returns (uint256 balance, uint256 waiting) {
    return (account.balance, owed[account]);
  }

  function royaltyOf(
    address collection,
    uint256 tokenId,
    uint256 price
  ) public view returns (address receiver, uint256 amount) {
    (bool success, bytes32 first, bytes32 second) = LowLevelCall.staticcallReturn64Bytes(
      collection, abi.encodeCall(IERC2981.royaltyInfo, (tokenId, price))
    );
    if (!success || LowLevelCall.returnDataSize() < 64) return (address(0), 0);
    receiver = address(uint160(uint256(first)));
    if (receiver != address(0)) amount = Math.min(uint256(second), price * MAX_ROYALTY_BPS / 10_000);
  }

  function setFee(uint16 newFeeBps) external onlyOwner {
    if (newFeeBps > MAX_FEE_BPS) revert InvalidFee();
    feeBps = newFeeBps;
    emit FeeUpdated(newFeeBps);
  }

  function setTreasury(address newTreasury) external onlyOwner {
    _setTreasury(newTreasury);
  }

  function setPaused(bool newPaused) external onlyOwner {
    paused = newPaused;
    emit PausedUpdated(newPaused);
  }

  function _buy(address buyer, Purchase calldata purchase, uint256 budget) private returns (uint256 price) {
    (address collection, uint256 tokenId) = (purchase.collection, purchase.tokenId);
    Listing memory listing = listings[collection][tokenId];
    price = _priceNow(listing);
    if (listing.buyer != address(0) && listing.buyer != buyer) revert ReservedForAnother();
    if (price > purchase.maxPrice) revert PriceIncreased();
    if (price > budget) revert InsufficientPayment();
    delete listings[collection][tokenId];
    _transfer(collection, tokenId, listing.seller, buyer);
    _settle(Trade(SaleKind.Listing, collection, tokenId, 1, listing.seller, buyer, price, listing.feeBps));
  }

  function _settle(Trade memory trade) private {
    uint256 fee = trade.price * trade.feeBps / 10_000;
    (address receiver, uint256 royalty) = royaltyOf(trade.collection, trade.tokenId, trade.price);
    for (uint256 i; i < trade.count; ++i) {
      emit Sold(trade.collection, trade.tokenId + i, trade.buyer, trade.seller, trade.price, fee, royalty, trade.kind);
    }
    _send(treasury, fee * trade.count);
    _send(receiver, royalty * trade.count);
    _send(trade.seller, (trade.price - fee - royalty) * trade.count);
  }

  // A receiver that rejects coins must not block a trade, so its share waits in `owed`.
  function _send(address to, uint256 amount) private {
    if (amount == 0) return;
    bool success;
    assembly ('memory-safe') {
      success := call(50000, to, amount, 0, 0, 0, 0)
    }
    if (success) return;
    owed[to] += amount;
    emit PaymentHeld(to, amount);
  }

  function _transfer(address collection, uint256 tokenId, address from, address to) private {
    IERC721 token = IERC721(collection);
    if (token.ownerOf(tokenId) != from) revert NotTokenOwner();
    token.transferFrom(from, to, tokenId);
    if (token.ownerOf(tokenId) != to) revert TransferFailed();
  }

  function _unlist(address collection, uint256 tokenId) private {
    delete listings[collection][tokenId];
    emit Unlisted(collection, tokenId);
  }

  function _closeOwnOffer(uint256 offerId) private returns (uint256 amount) {
    Offer storage offer = offers[offerId];
    if (offer.maker == address(0)) revert OfferNotFound();
    if (offer.maker != msg.sender) revert NotAuthorized();
    amount = offer.amount;
    delete offers[offerId];
    emit OfferClosed(offerId, false);
  }

  function _setTreasury(address newTreasury) private {
    if (newTreasury == address(0)) revert InvalidAddress();
    treasury = newTreasury;
    emit TreasuryUpdated(newTreasury);
  }

  function _requireArtist(address collection) private view {
    if (msg.sender != collection && msg.sender != Ownable(collection).owner()) revert NotAuthorized();
  }

  function _checked(Terms memory terms) private view returns (Terms memory) {
    if (terms.endPrice == 0 || terms.endPrice > terms.price) revert InvalidPrice();
    if (terms.start < block.timestamp) terms.start = uint48(block.timestamp);
    if (terms.expiry <= terms.start || terms.expiry > block.timestamp + MAX_LIFETIME) revert InvalidTime();
    if (terms.endPrice == terms.price) terms.fallsUntil = terms.start;
    else if (terms.fallsUntil <= terms.start || terms.fallsUntil > terms.expiry) revert InvalidTime();
    return terms;
  }

  function _listing(address seller, address buyer, Terms memory terms) private view returns (Listing memory) {
    return Listing(seller, terms.price, terms.endPrice, terms.start, terms.fallsUntil, terms.expiry, feeBps, buyer);
  }

  function _priceNow(Listing memory listing) private view returns (uint256) {
    if (listing.price == 0) revert NotListed();
    if (block.timestamp < listing.start) revert NotStarted();
    if (block.timestamp > listing.expiry) revert Expired();
    if (block.timestamp >= listing.fallsUntil) return listing.endPrice;
    uint256 passed = block.timestamp - listing.start;
    return listing.price - (listing.price - listing.endPrice) * passed / (listing.fallsUntil - listing.start);
  }

  function _targetOf(OfferInput calldata input) private pure returns (uint256) {
    bool isSet = input.scope == OfferScope.Set;
    if (isSet ? input.tokens.length == 0 || input.tokens.length > MAX_SET_BYTES : input.tokens.length != 0) {
      revert InvalidSet();
    }
    if (isSet) return uint256(keccak256(input.tokens));
    return input.scope == OfferScope.Token ? input.tokenId : 0;
  }

  function _covers(Offer memory offer, uint256 tokenId, bytes calldata tokens) private pure returns (bool) {
    if (offer.scope == OfferScope.Collection) return true;
    if (offer.scope == OfferScope.Token) return offer.target == tokenId;
    if (offer.target != uint256(keccak256(tokens)) || tokenId >= tokens.length * 8) return false;
    return (uint8(tokens[tokenId / 8]) >> (tokenId % 8)) & 1 == 1;
  }
}
