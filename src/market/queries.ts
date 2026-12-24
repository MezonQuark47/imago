/** Questions the pages ask about the market. */
import type { Address } from "viem";
import { type Auction, type Collection, liveListing, type Offer, phaseOf, type Piece, type State } from "./state.ts";

export const DAY = 86_400;

export interface Summary {
  floor?: bigint;
  listed: number;
  owners: number;
  volume: bigint;
  volumeToday: bigint;
  bestOffer?: Offer;
}

export function summarize(state: State, collection: Collection, now: number): Summary {
  let floor: bigint | undefined;
  let listed = 0;
  const owners = new Set<string>();
  for (const piece of collection.pieces.values()) {
    owners.add(piece.owner);
    const listing = liveListing(state, piece, now);
    if (!listing) continue;
    listed++;
    if (floor === undefined || listing.price < floor) floor = listing.price;
  }
  let volumeToday = 0n;
  for (let i = collection.sales.length - 1; i >= 0 && collection.sales[i]!.time > now - DAY; i--) volumeToday += collection.sales[i]!.price;
  return { floor, listed, owners: owners.size, volume: collection.volume, volumeToday, bestOffer: offersFor(state, collection.address, undefined, now)[0] };
}

/** Open offers, best first. With an id: those its owner could accept, including the ones for any piece of the collection. */
export function offersFor(state: State, collection: Address, id: string | undefined, now: number): Offer[] {
  return [...state.offers.values()]
    .filter((o) => o.collection === collection && o.expiry >= now && (o.any || (id !== undefined && o.id === id)))
    .sort((a, b) => (a.amount === b.amount ? a.since - b.since : a.amount < b.amount ? 1 : -1));
}

export const allPieces = (state: State): Piece[] => [...state.collections.values()].flatMap((c) => [...c.pieces.values()]);

export interface Running {
  piece: Piece;
  auction: Auction;
}

/** Auctions people can still bid on: those about to end first, then those waiting for a first bid. */
export function openAuctions(state: State, now: number): Running[] {
  return allPieces(state)
    .flatMap((piece) => (piece.auction && phaseOf(piece.auction, now) !== "over" ? [{ piece, auction: piece.auction }] : []))
    .sort((a, b) => (a.auction.endsAt ?? Infinity) - (b.auction.endsAt ?? Infinity) || b.auction.since - a.auction.since);
}

/** What it costs to get it, or what is bid for it right now. */
export const priceOf = (state: State, piece: Piece, now: number) =>
  liveListing(state, piece, now)?.price ?? (piece.auction ? (piece.auction.bids.at(-1)?.amount ?? piece.auction.reserve) : undefined);

export type Sort = "recent" | "cheap" | "dear" | "ending" | "sold";

export function sortPieces(state: State, pieces: Piece[], sort: Sort, now: number): Piece[] {
  const price = (p: Piece) => priceOf(state, p, now);
  const touched = (p: Piece) => Math.max(p.minted, liveListing(state, p, now)?.since ?? 0, p.auction?.bids.at(-1)?.time ?? p.auction?.since ?? 0);
  const byPrice = (up: boolean) => (a: Piece, b: Piece) => {
    const [x, y] = [price(a), price(b)];
    if (x === undefined || y === undefined) return x === y ? Number(a.id) - Number(b.id) : x === undefined ? 1 : -1;
    return x === y ? 0 : x < y === up ? -1 : 1;
  };
  const order: Record<Sort, (a: Piece, b: Piece) => number> = {
    recent: (a, b) => touched(b) - touched(a) || Number(a.id) - Number(b.id),
    cheap: byPrice(true),
    dear: byPrice(false),
    ending: (a, b) => (a.auction?.endsAt ?? Infinity) - (b.auction?.endsAt ?? Infinity) || touched(b) - touched(a),
    sold: (a, b) => (b.sales.at(-1)?.time ?? 0) - (a.sales.at(-1)?.time ?? 0),
  };
  return [...pieces].sort(order[sort]);
}
