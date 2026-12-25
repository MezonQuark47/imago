/** Questions the pages ask about the market. */
import type { Address } from "viem";
import { isHidden } from "./hidden.ts";
import { type Auction, type Collection, type HappeningKind, liveListing, type Offer, phaseOf, type Piece, type State } from "./state.ts";

export const DAY = 86_400;

export interface Summary {
  floor?: bigint;
  listed: number;
  owners: number;
  volume: bigint;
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
  return { floor, listed, owners: owners.size, volume: collection.volume, bestOffer: offersFor(state, collection.address, undefined, now)[0] };
}

/** Open offers, best first. With an id: those its owner could accept, including the ones for any piece of the collection. */
export function offersFor(state: State, collection: Address, id: string | undefined, now: number): Offer[] {
  return [...state.offers.values()]
    .filter((o) => o.collection === collection && o.expiry >= now && (o.any || (id !== undefined && o.id === id)))
    .sort((a, b) => (a.amount === b.amount ? a.since - b.since : a.amount < b.amount ? 1 : -1));
}

export interface Doubt {
  why: "offer" | "floor";
  than: bigint;
}

/** A price its seller would regret: less than somebody already offers, or less than half of what the cheapest one costs. */
export function doubtAbout(state: State, piece: Piece, price: bigint, now: number): Doubt | undefined {
  const offer = offersFor(state, piece.collection, piece.id, now).find((o) => o.maker !== piece.owner);
  if (offer && price <= offer.amount) return { why: "offer", than: offer.amount };
  const { floor } = summarize(state, state.collections.get(piece.collection)!, now);
  return floor !== undefined && price * 2n < floor ? { why: "floor", than: floor } : undefined;
}

export const allPieces = (state: State): Piece[] => [...state.collections.values()].flatMap((c) => [...c.pieces.values()]);

/** What the lists show. */
export const shownPieces = (state: State): Piece[] => allPieces(state).filter((piece) => !isHidden(piece));
export const shownCollections = (state: State): Collection[] => [...state.collections.values()].filter((c) => c.pieces.size > 0 && !isHidden({ collection: c.address }));

export interface Running {
  piece: Piece;
  auction: Auction;
}

/** Auctions people can still bid on: those about to end first, then those waiting for a first bid. */
export function openAuctions(state: State, now: number): Running[] {
  return shownPieces(state)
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

const bare = (name: string) => name.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

export const firstNamed = (state: State, name: string): Collection | undefined =>
  bare(name) ? [...state.collections.values()].find((c) => bare(c.name) === bare(name)) : undefined;

/** The collection that had this name first, if it is another one. Somebody may be posing as it. */
export function elderOf(state: State, collection: Collection): Collection | undefined {
  const first = firstNamed(state, collection.name);
  return first === collection ? undefined : first;
}

export interface FloorStep {
  time: number;
  floor?: bigint;
}

const LEAVES = new Set<HappeningKind>(["unlist", "sale", "auction", "transfer"]);

/** How the lowest price of a collection moved. The chain only knows the prices of today, so this goes through all that happened. */
export function floorSteps(state: State, collection: Collection, now: number): FloorStep[] {
  const listed = new Map<string, { price: bigint; until: number }>();
  const steps: FloorStep[] = [];
  let lowest = undefined as { price: bigint; until: number } | undefined;
  const settle = (time: number, next: typeof lowest) => {
    lowest = next;
    // Of several listings at once only the last word counts.
    if (steps.at(-1)?.time === time) steps.pop();
    if (next?.price !== steps.at(-1)?.floor) steps.push({ time, floor: next?.price });
  };
  const search = (time: number) => {
    let next: typeof lowest;
    for (const one of listed.values()) if (one.until >= time && (!next || one.price < next.price)) next = one;
    settle(time, next);
  };
  const runOut = (time: number) => {
    while (lowest && lowest.until < time) search(lowest.until + 1);
  };
  for (const h of state.happenings) {
    if (h.collection !== collection.address || h.id === undefined) continue;
    const before = listed.get(h.id);
    if (h.kind !== "list" && !(before && LEAVES.has(h.kind))) continue;
    runOut(h.time);
    const after = h.kind === "list" ? { price: h.amount!, until: h.until! } : undefined;
    if (after) listed.set(h.id, after);
    else listed.delete(h.id);
    if (before && before === lowest) search(h.time);
    else if (after && (!lowest || after.price < lowest.price)) settle(h.time, after);
  }
  runOut(now);
  return steps;
}

/** The lowest price there was at some moment. */
export const floorAt = (steps: FloorStep[], time: number) => steps.findLast((s) => s.time <= time)?.floor;

/** By how much something grew, as a part of what it was. */
export const growth = (before: bigint | undefined, after: bigint | undefined) =>
  before && after !== undefined ? Number(((after - before) * 10_000n) / before) / 10_000 : undefined;

export interface Holder {
  who: Address;
  pieces: Piece[];
}

/** Whoever has the most comes first. */
export function holdersOf(collection: Collection): Holder[] {
  const holders = new Map<Address, Piece[]>();
  for (const piece of collection.pieces.values()) holders.set(piece.owner, [...(holders.get(piece.owner) ?? []), piece]);
  return [...holders].map(([who, pieces]) => ({ who, pieces })).sort((a, b) => b.pieces.length - a.pieces.length);
}

export type RankOrder = "floor" | "change" | "offer" | "traded" | "sales" | "owners";

export interface Rank extends Summary {
  collection: Collection;
  /** Since the moment that was asked for. */
  traded: bigint;
  sales: number;
  change?: number;
  steps: FloorStep[];
}

export function rankCollections(state: State, collections: Collection[], since: number, order: RankOrder, now: number): Rank[] {
  const ranks = collections.map((collection): Rank => {
    const facts = summarize(state, collection, now);
    const steps = floorSteps(state, collection, now);
    const sales = collection.sales.filter((s) => s.time > since);
    const before = since === 0 ? steps[0]?.floor : floorAt(steps, since);
    return { ...facts, collection, steps, sales: sales.length, traded: sales.reduce((sum, s) => sum + s.price, 0n), change: growth(before, facts.floor) };
  });
  const value: Record<RankOrder, (rank: Rank) => bigint | number> = {
    floor: (r) => r.floor ?? -1n, change: (r) => r.change ?? Number.NEGATIVE_INFINITY, offer: (r) => r.bestOffer?.amount ?? -1n,
    traded: (r) => r.traded, sales: (r) => r.sales, owners: (r) => r.owners,
  };
  const by = value[order];
  const compare = (x: bigint | number, y: bigint | number) => (x < y ? 1 : x > y ? -1 : 0);
  // Of two that are level, the one that traded more over all time comes first, and then the older one.
  return ranks.sort((a, b) => compare(by(a), by(b)) || compare(a.volume, b.volume));
}
