import type { Address, Hex } from "viem";
import type { Fact } from "./events.ts";

/** What is asked for something and when. If the second price is lower, the first one goes down to it in a straight line. */
export interface Terms {
  price: bigint;
  endPrice: bigint;
  start: number;
  fallsUntil: number;
  expiry: number;
}

export interface Listing extends Terms {
  seller: Address;
  /** The only person who can buy it, if it was set aside for somebody. */
  buyer?: Address;
  since: number;
}

/** A price that anybody could have paid, and how long it stood. */
export interface Ask extends Terms {
  from: number;
  to: number;
}

export interface Bid {
  who: Address;
  amount: bigint;
  time: number;
}

export interface Auction {
  seller: Address;
  reserve: bigint;
  start: number;
  duration: number;
  since: number;
  bids: Bid[];
  /** Unknown until the first bid starts the clock. */
  endsAt?: number;
}

export type Scope = "piece" | "some" | "any";

export interface Offer {
  offerId: string;
  collection: Address;
  scope: Scope;
  /** The piece it is for, if it is for a single one. */
  id?: string;
  /** Which pieces it is for, if it is for some of them, one bit for each. */
  tokens?: Hex;
  maker: Address;
  amount: bigint;
  expiry: number;
  since: number;
}

export type How = "listing" | "offer" | "auction" | "edition";

export interface Sale {
  key: string;
  collection: Address;
  id: string;
  price: bigint;
  seller: Address;
  buyer: Address;
  how: How;
  time: number;
  tx: Hex;
}

/** Text and traits that came with the mint, and where the parts of the picture are kept. */
export interface Work {
  name: string;
  about: string;
  image: string;
  traits: { name: string; value: string }[];
  file: Address[];
}

interface Shown {
  key: string;
  collection: Address;
  id: string;
  minted: number;
  sales: Sale[];
  work?: Work;
}

export interface Piece extends Shown {
  /** While a piece is in an auction the market holds it, but it still counts as the seller's. */
  owner: Address;
  moved: number;
  listing?: Listing;
  auction?: Auction;
  /** Set for a copy, together with its number. */
  edition?: Edition;
  number?: number;
}

/** A work with several copies. Each copy is a piece, and in the lists the edition stands for all of them. */
export interface Edition extends Shown {
  no: number;
  /** How many there can ever be, unless there are as many as are collected in time. */
  limit?: number;
  closesAt?: number;
  /** What the artist asks for the next copy. */
  listing?: Terms & { since: number };
  copies: Piece[];
}

/** Whatever has a card and a page of its own. */
export type Item = Piece | Edition;
export const isEdition = (item: Item): item is Edition => "copies" in item;

export type Kind = "own" | "outside";

export interface Collection {
  address: Address;
  kind: Kind;
  name: string;
  symbol: string;
  about: string;
  cover: string;
  folder: string;
  artist?: Address;
  royalty: number;
  since: number;
  pieces: Map<string, Piece>;
  editions: Map<string, Edition>;
  asks: Ask[];
  sales: Sale[];
  volume: bigint;
}

export type HappeningKind =
  | "create" | "mint" | "publish" | "list" | "unlist" | "sale" | "transfer" | "offer" | "withdraw" | "auction" | "cancel" | "bid";

export interface Happening {
  kind: HappeningKind;
  key: string;
  time: number;
  tx: Hex;
  collection: Address;
  id?: string;
  who: Address;
  other?: Address;
  amount?: bigint;
  /** Where a falling price ends. */
  low?: bigint;
  how?: How;
  offer?: Offer;
}

const NOBODY = "0x0000000000000000000000000000000000000000";
const HOWS: How[] = ["listing", "offer", "auction", "edition"];
const SCOPES: Scope[] = ["piece", "some", "any"];

export const keyOf = (collection: string, id: string) => `${collection}/${id}`;
const editionId = (number: string) => `edition-${number}`;

const termsOf = (terms: Record<keyof Terms, string>): Terms => ({
  price: BigInt(terms.price), endPrice: BigInt(terms.endPrice), start: Number(terms.start), fallsUntil: Number(terms.fallsUntil), expiry: Number(terms.expiry),
});
const pricesOf = ({ price, endPrice }: Terms) => ({ amount: price, low: endPrice < price ? endPrice : undefined });

/** The market as it stands, worked out from everything that has happened. */
export class State {
  collections = new Map<Address, Collection>();
  offers = new Map<string, Offer>();
  sales: Sale[] = [];
  happenings: Happening[] = [];
  owed = new Map<Address, bigint>();
  /** Holders who took the market's standing approval back, per collection. */
  refused = new Set<string>();
  fee = 100;
  paused = false;

  private readonly market: Address;
  private readonly asked = new Map<string, Ask>();

  constructor(market: string) {
    this.market = market.toLowerCase() as Address;
  }

  /** Facts must come in the order they happened, and all facts of one transaction together. */
  add(facts: Fact[]) {
    // A sale or an auction also moves the token. Only moves that are nothing else are shown as transfers.
    const trades = new Set<string>();
    for (const f of facts) {
      if (f.name === "Sold" || f.name === "AuctionStarted" || f.name === "AuctionClosed") {
        trades.add(`${f.tx}/${f.args.collection}/${f.args.tokenId}`);
      }
    }
    // Changing an offer closes the old one and makes a new one, which is one piece of news and not two.
    const raised = new Set(facts.filter((f) => f.name === "OfferMade").map((f) => `${f.tx}/${f.args.maker}`));
    for (const f of facts) this.apply(f, trades, raised);
  }

  piece(collection: string, id: string): Piece | undefined {
    return this.collections.get(collection as Address)?.pieces.get(id);
  }

  item(collection: string, id: string): Item | undefined {
    return this.piece(collection, id) ?? this.collections.get(collection as Address)?.editions.get(id);
  }

  private apply(f: Fact, trades: Set<string>, raised: Set<string>) {
    const a = f.args as Record<string, string> & {
      details: Record<string, string>; work: Omit<Work, "about" | "file"> & { description: string }; file: Address[]; terms: Record<keyof Terms, string>;
    };
    const happen = (kind: HappeningKind, collection: string, who: string, more: Partial<Happening> = {}) =>
      this.happenings.push({
        kind, key: `${f.tx}/${f.index}`, time: f.time, tx: f.tx, collection: collection as Address, who: who as Address, ...more,
      });

    const work = (): Work => ({ name: a.work.name, about: a.work.description, image: a.work.image, traits: a.work.traits, file: a.file });

    switch (f.name) {
      case "CollectionCreated": {
        const d = a.details;
        this.collections.set(a.collection as Address, {
          ...this.blank(a.collection as Address, "own", f.time),
          name: d.name!, symbol: d.symbol!, about: d.description!, cover: d.cover!, folder: d.folder!,
          artist: a.artist as Address, royalty: Number(a.royaltyBps),
        });
        happen("create", a.collection!, a.artist!);
        break;
      }
      // Only collections opened here are believed about themselves.
      case "FolderUpdated":
        if (this.isOwn(f.from)) this.collection(f.from, f.time).folder = a.folder!;
        break;
      case "Minted":
        if (this.isOwn(f.from)) this.touch(f.from, a.tokenId!, f.time).work = work();
        break;
      case "EditionPublished": {
        if (!this.isOwn(f.from)) break;
        const collection = this.collection(f.from, f.time);
        const id = editionId(a.editionId!);
        collection.editions.set(id, {
          key: keyOf(f.from, id), collection: f.from, id, no: Number(a.editionId), minted: f.time, sales: [], work: work(), copies: [],
          limit: Number(a.limit) || undefined, closesAt: Number(a.closesAt) || undefined,
        });
        happen("publish", f.from, collection.artist!, { id });
        break;
      }
      case "CopiesMinted": {
        const edition = this.edition(f.from, a.editionId!);
        if (!edition) break;
        for (let i = 0; i < Number(a.count); i++) {
          const copy = this.touch(f.from, String(BigInt(a.firstTokenId!) + BigInt(i)), f.time);
          edition.copies.push(Object.assign(copy, { edition, number: Number(a.firstNumber) + i, work: edition.work }));
        }
        if (edition.copies.length === edition.limit) this.ask(edition, f.time);
        break;
      }
      case "Transfer":
        this.move(f, a.from as Address, a.to as Address, String(a.tokenId), trades, happen);
        break;
      case "ApprovalForAll": {
        const key = `${f.from}/${a.owner}`;
        const allowed = Boolean(f.args.approved);
        if (allowed !== this.refused.has(key)) break;
        if (allowed) this.refused.delete(key);
        else this.refused.add(key);
        for (const piece of this.collections.get(f.from)?.pieces.values() ?? []) {
          if (piece.owner === a.owner && piece.listing?.seller === a.owner) this.ask(piece, f.time, allowed && !piece.listing.buyer ? piece.listing : undefined);
        }
        break;
      }
      case "Listed": {
        const piece = this.touch(a.collection!, a.tokenId!, f.time);
        const terms = termsOf(a.terms);
        const buyer = a.buyer === NOBODY ? undefined : (a.buyer as Address);
        piece.listing = { ...terms, seller: a.seller as Address, buyer, since: f.time };
        this.ask(piece, f.time, buyer ? undefined : terms);
        if (this.collections.get(piece.collection)?.kind === "outside") piece.owner = a.seller as Address;
        happen("list", a.collection!, a.seller!, { id: a.tokenId, other: buyer, ...pricesOf(terms) });
        break;
      }
      case "EditionListed": {
        const edition = this.edition(a.collection!, a.editionId!);
        if (!edition) break;
        const terms = termsOf(a.terms);
        if (edition.closesAt) terms.expiry = Math.min(terms.expiry, edition.closesAt - 1);
        edition.listing = { ...terms, since: f.time };
        this.ask(edition, f.time, terms);
        // Most editions come with their price, which is one piece of news and not two.
        const last = this.happenings.at(-1);
        if (last?.kind === "publish" && last.tx === f.tx && last.id === edition.id) Object.assign(last, pricesOf(terms));
        else happen("list", a.collection!, this.collections.get(edition.collection)!.artist!, { id: edition.id, ...pricesOf(terms) });
        break;
      }
      case "EditionUnlisted": {
        const edition = this.edition(a.collection!, a.editionId!);
        if (!edition) break;
        edition.listing = undefined;
        this.ask(edition, f.time);
        happen("unlist", a.collection!, this.collections.get(edition.collection)!.artist!, { id: edition.id });
        break;
      }
      case "Unlisted": {
        const piece = this.touch(a.collection!, a.tokenId!, f.time);
        const seller = piece.listing?.seller;
        piece.listing = undefined;
        this.ask(piece, f.time);
        // Selling to an offer or opening an auction clears the listing too, and that is not news.
        if (seller && !trades.has(`${f.tx}/${a.collection}/${a.tokenId}`)) happen("unlist", a.collection!, seller, { id: a.tokenId });
        break;
      }
      case "Sold": {
        const piece = this.touch(a.collection!, a.tokenId!, f.time);
        const how = HOWS[Number(a.kind)]!;
        const sale: Sale = {
          key: `${f.tx}/${f.index}`, collection: piece.collection, id: piece.id, price: BigInt(a.price!),
          seller: a.seller as Address, buyer: a.buyer as Address, how, time: f.time, tx: f.tx,
        };
        piece.listing = undefined;
        this.ask(piece, f.time);
        piece.owner = sale.buyer;
        piece.moved = f.time;
        piece.sales.push(sale);
        piece.edition?.sales.push(sale);
        const collection = this.collection(piece.collection, f.time);
        collection.sales.push(sale);
        collection.volume += sale.price;
        this.sales.push(sale);
        happen("sale", a.collection!, a.buyer!, { id: a.tokenId, other: sale.seller, amount: sale.price, how });
        break;
      }
      case "OfferMade": {
        this.collection(a.collection!, f.time);
        const scope = SCOPES[Number(a.scope)]!;
        const offer: Offer = {
          offerId: a.offerId!, collection: a.collection as Address, scope, maker: a.maker as Address, amount: BigInt(a.amount!), expiry: Number(a.expiry), since: f.time,
          ...(scope === "piece" && { id: a.tokenId }), ...(scope === "some" && { tokens: a.tokens as Hex }),
        };
        this.offers.set(offer.offerId, offer);
        happen("offer", offer.collection, offer.maker, { id: offer.id, amount: offer.amount, offer });
        break;
      }
      case "OfferClosed": {
        const offer = this.offers.get(a.offerId!);
        this.offers.delete(a.offerId!);
        if (offer && !f.args.accepted && !raised.has(`${f.tx}/${offer.maker}`)) {
          happen("withdraw", offer.collection, offer.maker, { id: offer.id, amount: offer.amount, offer });
        }
        break;
      }
      case "AuctionStarted": {
        const piece = this.touch(a.collection!, a.tokenId!, f.time);
        piece.listing = undefined;
        this.ask(piece, f.time);
        piece.owner = a.seller as Address;
        piece.auction = { seller: a.seller as Address, reserve: BigInt(a.reserve!), start: Number(a.start), duration: Number(a.duration), since: f.time, bids: [] };
        happen("auction", a.collection!, a.seller!, { id: a.tokenId, amount: BigInt(a.reserve!) });
        break;
      }
      case "BidPlaced": {
        const auction = this.touch(a.collection!, a.tokenId!, f.time).auction;
        if (auction) {
          auction.bids.push({ who: a.bidder as Address, amount: BigInt(a.amount!), time: f.time });
          auction.endsAt = Number(a.endsAt);
        }
        happen("bid", a.collection!, a.bidder!, { id: a.tokenId, amount: BigInt(a.amount!) });
        break;
      }
      case "BidRescued": {
        const auction = this.touch(a.collection!, a.tokenId!, f.time).auction;
        if (auction) {
          auction.bids = [];
          auction.endsAt = undefined;
        }
        break;
      }
      case "AuctionClosed": {
        const piece = this.touch(a.collection!, a.tokenId!, f.time);
        const auction = piece.auction;
        piece.auction = undefined;
        if (auction && auction.bids.length === 0) happen("cancel", a.collection!, auction.seller, { id: a.tokenId });
        break;
      }
      case "PaymentHeld":
        this.owed.set(a.account as Address, (this.owed.get(a.account as Address) ?? 0n) + BigInt(a.amount!));
        break;
      case "PaymentWithdrawn":
        this.owed.delete(a.account as Address);
        break;
      case "FeeUpdated":
        this.fee = Number(a.feeBps);
        break;
      case "PausedUpdated":
        this.paused = Boolean(f.args.paused);
        break;
    }
  }

  private move(
    f: Fact, from: Address, to: Address, id: string, trades: Set<string>,
    happen: (kind: HappeningKind, collection: string, who: string, more?: Partial<Happening>) => void,
  ) {
    // Of other collections only the pieces that came to the market matter.
    if (!this.isOwn(f.from) && !this.piece(f.from, id)) return;
    const piece = this.touch(f.from, id, f.time);
    const traded = trades.has(`${f.tx}/${f.from}/${id}`);
    if (from === NOBODY) {
      piece.owner = to;
      piece.minted = piece.moved = f.time;
      if (!traded) happen("mint", f.from, to, { id });
      return;
    }
    if (to === this.market) return;
    piece.owner = to;
    piece.moved = f.time;
    // A listing sleeps while somebody else has the piece, and is awake again when it comes back.
    const { listing } = piece;
    if (listing?.seller === from) this.ask(piece, f.time);
    if (listing?.seller === to && !listing.buyer) this.ask(piece, f.time, listing);
    if (!traded) happen("transfer", f.from, from, { id, other: to });
  }

  /** Ends the price it had so far, and begins with the next one if there is one. */
  private ask({ key, collection }: Shown, time: number, terms?: Terms) {
    const before = this.asked.get(key);
    if (before) before.to = Math.min(before.to, time);
    this.asked.delete(key);
    if (!terms) return;
    const { price, endPrice, start, fallsUntil, expiry } = terms;
    const next = { price, endPrice, start, fallsUntil, expiry, from: Math.max(time, start), to: expiry + 1 };
    this.asked.set(key, next);
    this.collection(collection, time).asks.push(next);
  }

  private isOwn(address: string): boolean {
    return this.collections.get(address as Address)?.kind === "own";
  }

  private edition(address: string, number: string): Edition | undefined {
    return this.collections.get(address as Address)?.editions.get(editionId(number));
  }

  private touch(address: string, id: string, time: number): Piece {
    const collection = this.collection(address, time);
    let piece = collection.pieces.get(id);
    if (!piece) {
      piece = { key: keyOf(collection.address, id), collection: collection.address, id, owner: NOBODY, minted: time, moved: time, sales: [] };
      collection.pieces.set(id, piece);
    }
    return piece;
  }

  private collection(address: string, time: number): Collection {
    let collection = this.collections.get(address as Address);
    if (!collection) {
      collection = this.blank(address as Address, "outside", time);
      this.collections.set(collection.address, collection);
    }
    return collection;
  }

  private blank(address: Address, kind: Kind, since: number): Collection {
    return { address, kind, since, name: "", symbol: "", about: "", cover: "", folder: "", royalty: 0, pieces: new Map(), editions: new Map(), asks: [], sales: [], volume: 0n };
  }
}

/** What it costs at some moment, worked out exactly as the contract does it. */
export function priceAt({ price, endPrice, start, fallsUntil }: Terms, time: number): bigint {
  if (time >= fallsUntil) return endPrice;
  if (time <= start) return price;
  return price - ((price - endPrice) * BigInt(time - start)) / BigInt(fallsUntil - start);
}

export const falls = ({ price, endPrice }: Terms) => endPrice < price;

/** A listing only counts while its seller still holds the piece, the market may move it, and its time is not up. */
export function listingOf(state: State, piece: Piece, now: number): Listing | undefined {
  const listing = piece.listing;
  if (!listing || listing.expiry < now || listing.seller !== piece.owner || piece.auction) return undefined;
  return state.refused.has(`${piece.collection}/${listing.seller}`) ? undefined : listing;
}

/** The same, but only if one can buy it right now. Without a name that means anybody can. */
export function liveListing(state: State, piece: Piece, now: number, who?: Address): Listing | undefined {
  const listing = listingOf(state, piece, now);
  return listing && listing.start <= now && (!listing.buyer || listing.buyer === who) ? listing : undefined;
}

export const isSoldOut = ({ copies, limit }: Edition) => limit !== undefined && copies.length >= limit;

/** What the artist asks for the next copy, now or from some day on. */
export const saleOf = (edition: Edition, now: number) =>
  edition.listing && edition.listing.expiry >= now && !isSoldOut(edition) ? edition.listing : undefined;

export type AuctionPhase = "coming" | "waiting" | "running" | "over";

export function phaseOf({ start, endsAt }: Auction, now: number): AuctionPhase {
  if (endsAt === undefined) return now < start ? "coming" : "waiting";
  return now < endsAt ? "running" : "over";
}

/** Set as long as somebody can bid. */
export const isOpen = (auction: Auction | undefined, now: number): auction is Auction => auction !== undefined && ["waiting", "running"].includes(phaseOf(auction, now));

export const topBid = (auction: Auction): Bid | undefined => auction.bids.at(-1);

/** The smallest bid the contract takes: the reserve, or five percent over the last bid, rounded up. */
export function minimumBid(auction: Auction): bigint {
  const top = topBid(auction);
  return top ? top.amount + (top.amount * 5n + 99n) / 100n : auction.reserve;
}
