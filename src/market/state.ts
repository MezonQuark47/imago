import type { Address, Hex } from "viem";
import type { Fact } from "./events.ts";

export interface Listing {
  seller: Address;
  price: bigint;
  expiry: number;
  since: number;
}

export interface Bid {
  who: Address;
  amount: bigint;
  time: number;
}

export interface Auction {
  seller: Address;
  reserve: bigint;
  duration: number;
  since: number;
  bids: Bid[];
  /** Unknown until the first bid starts the clock. */
  endsAt?: number;
}

export interface Offer {
  offerId: string;
  collection: Address;
  id: string;
  any: boolean;
  maker: Address;
  amount: bigint;
  expiry: number;
  since: number;
}

export type How = "listing" | "offer" | "auction";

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

export interface Piece {
  key: string;
  collection: Address;
  id: string;
  /** While a piece is in an auction the market holds it, but it still counts as the seller's. */
  owner: Address;
  minted: number;
  moved: number;
  listing?: Listing;
  auction?: Auction;
  sales: Sale[];
  work?: Work;
}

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
  sales: Sale[];
  volume: bigint;
}

export type HappeningKind =
  | "create" | "mint" | "list" | "unlist" | "sale" | "transfer" | "offer" | "withdraw" | "auction" | "cancel" | "bid";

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
  how?: How;
  /** When a listing ends by itself. */
  until?: number;
}

const NOBODY = "0x0000000000000000000000000000000000000000";
const HOWS: How[] = ["listing", "offer", "auction"];

export const keyOf = (collection: string, id: string) => `${collection}/${id}`;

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

  private apply(f: Fact, trades: Set<string>, raised: Set<string>) {
    const a = f.args as Record<string, string> & { details: Record<string, string>; work: Omit<Work, "about" | "file"> & { description: string }; file: Address[] };
    const happen = (kind: HappeningKind, collection: string, who: string, more: Partial<Happening> = {}) =>
      this.happenings.push({
        kind, key: `${f.tx}/${f.index}`, time: f.time, tx: f.tx, collection: collection as Address, who: who as Address, ...more,
      });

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
        if (this.isOwn(f.from)) this.touch(f.from, a.tokenId!, f.time).work = { name: a.work.name, about: a.work.description, image: a.work.image, traits: a.work.traits, file: a.file };
        break;
      case "Transfer":
        this.move(f, a.from as Address, a.to as Address, String(a.tokenId), trades, happen);
        break;
      case "ApprovalForAll": {
        const key = `${f.from}/${a.owner}`;
        if (f.args.approved) this.refused.delete(key);
        else this.refused.add(key);
        break;
      }
      case "Listed": {
        const piece = this.touch(a.collection!, a.tokenId!, f.time);
        piece.listing = { seller: a.seller as Address, price: BigInt(a.price!), expiry: Number(a.expiry), since: f.time };
        if (this.collections.get(piece.collection)?.kind === "outside") piece.owner = a.seller as Address;
        happen("list", a.collection!, a.seller!, { id: a.tokenId, amount: BigInt(a.price!), until: Number(a.expiry) });
        break;
      }
      case "Unlisted": {
        const piece = this.touch(a.collection!, a.tokenId!, f.time);
        const seller = piece.listing?.seller;
        piece.listing = undefined;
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
        piece.owner = sale.buyer;
        piece.moved = f.time;
        piece.sales.push(sale);
        const collection = this.collection(piece.collection, f.time);
        collection.sales.push(sale);
        collection.volume += sale.price;
        this.sales.push(sale);
        happen("sale", a.collection!, a.buyer!, { id: a.tokenId, other: sale.seller, amount: sale.price, how });
        break;
      }
      case "OfferMade": {
        this.collection(a.collection!, f.time);
        const offer: Offer = {
          offerId: a.offerId!, collection: a.collection as Address, id: a.tokenId!, any: Boolean(f.args.anyToken), maker: a.maker as Address,
          amount: BigInt(a.amount!), expiry: Number(a.expiry), since: f.time,
        };
        this.offers.set(offer.offerId, offer);
        happen("offer", offer.collection, offer.maker, { id: offer.any ? undefined : offer.id, amount: offer.amount });
        break;
      }
      case "OfferClosed": {
        const offer = this.offers.get(a.offerId!);
        this.offers.delete(a.offerId!);
        if (offer && !f.args.accepted && !raised.has(`${f.tx}/${offer.maker}`)) {
          happen("withdraw", offer.collection, offer.maker, { id: offer.any ? undefined : offer.id, amount: offer.amount });
        }
        break;
      }
      case "AuctionStarted": {
        const piece = this.touch(a.collection!, a.tokenId!, f.time);
        piece.listing = undefined;
        piece.owner = a.seller as Address;
        piece.auction = { seller: a.seller as Address, reserve: BigInt(a.reserve!), duration: Number(a.duration), since: f.time, bids: [] };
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
    if (from === NOBODY) {
      piece.owner = to;
      piece.minted = piece.moved = f.time;
      happen("mint", f.from, to, { id });
      return;
    }
    if (to === this.market) return;
    piece.owner = to;
    piece.moved = f.time;
    if (!trades.has(`${f.tx}/${f.from}/${id}`)) happen("transfer", f.from, from, { id, other: to });
  }

  private isOwn(address: string): boolean {
    return this.collections.get(address as Address)?.kind === "own";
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
    return { address, kind, since, name: "", symbol: "", about: "", cover: "", folder: "", royalty: 0, pieces: new Map(), sales: [], volume: 0n };
  }
}

/** A listing only counts while its seller still holds the piece, the market may move it, and its time is not up. */
export function liveListing(state: State, piece: Piece, now: number): Listing | undefined {
  const listing = piece.listing;
  if (!listing || listing.expiry < now || listing.seller !== piece.owner || piece.auction) return undefined;
  return state.refused.has(`${piece.collection}/${listing.seller}`) ? undefined : listing;
}

export type AuctionPhase = "waiting" | "running" | "over";

export function phaseOf(auction: Auction, now: number): AuctionPhase {
  if (auction.endsAt === undefined) return "waiting";
  return now < auction.endsAt ? "running" : "over";
}

export const topBid = (auction: Auction): Bid | undefined => auction.bids.at(-1);

/** The smallest bid the contract takes: the reserve, or five percent over the last bid, rounded up. */
export function minimumBid(auction: Auction): bigint {
  const top = topBid(auction);
  return top ? top.amount + (top.amount * 5n + 99n) / 100n : auction.reserve;
}
