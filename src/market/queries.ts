/** Questions the pages ask about the market. */
import type { Address } from "viem";
import { isHidden } from "./hidden.ts";
import { isIn } from "./sets.ts";
import {
  type Ask, type Auction, type Collection, type Edition, isEdition, isOpen, type Item, listingOf, liveListing, type Offer, phaseOf, type Piece, priceAt, saleOf, type State,
} from "./state.ts";

export const DAY = 86_400;

const lowest = (prices: (bigint | undefined)[]) => prices.reduce((a, b) => (a === undefined || (b !== undefined && b < a) ? b : a), undefined);

/** What has a card in the lists. The copies of an edition share one. */
export const itemsIn = (collection: Collection): Item[] => [...collection.editions.values(), ...[...collection.pieces.values()].filter((piece) => !piece.edition)];

export const sizeOf = (collection: Collection) => itemsIn(collection).length;

/** What it can be bought for right now. Of an edition that is a new copy, or one that somebody sells again for less. */
export function askOf(state: State, item: Item, now: number, who?: Address): bigint | undefined {
  if (isEdition(item)) return lowest([freshOf(item, now), ...item.copies.map((copy) => askOf(state, copy, now, who))]);
  const listing = liveListing(state, item, now, who);
  return listing && priceAt(listing, now);
}

/** The price of a new copy, if the artist sells any at the moment. */
export function freshOf(edition: Edition, now: number): bigint | undefined {
  const sale = saleOf(edition, now);
  return sale && sale.start <= now ? priceAt(sale, now) : undefined;
}

/** What it costs to get it, or what is bid for it right now. */
export const priceOf = (state: State, item: Item, now: number, who?: Address) =>
  askOf(state, item, now, who) ?? (!isEdition(item) && item.auction && phaseOf(item.auction, now) !== "coming" ? (item.auction.bids.at(-1)?.amount ?? item.auction.reserve) : undefined);

/** On what terms it can be had, now or from some day on. */
export function dealOf(state: State, item: Item, now: number, who?: Address) {
  const deal = isEdition(item) ? saleOf(item, now) : (item.auction ?? listingOf(state, item, now));
  return deal && "buyer" in deal && deal.buyer && deal.buyer !== who ? undefined : deal;
}

/** When that day is, if it has not come yet. */
export function opensAt(state: State, item: Item, now: number, who?: Address): number | undefined {
  const start = dealOf(state, item, now, who)?.start;
  return start !== undefined && start > now ? start : undefined;
}

export interface Summary {
  size: number;
  floor?: bigint;
  listed: number;
  owners: number;
  volume: bigint;
  bestOffer?: Offer;
}

export function summarize(state: State, collection: Collection, now: number): Summary {
  const items = itemsIn(collection);
  const prices = items.flatMap((item) => askOf(state, item, now) ?? []);
  const owners = new Set([...collection.pieces.values()].map((piece) => piece.owner));
  return {
    size: items.length, floor: lowest(prices), listed: prices.length, owners: owners.size, volume: collection.volume,
    bestOffer: offersFor(state, collection.address, undefined, now)[0],
  };
}

/** The lowest price among its own kind: the copies of the same edition, or the pieces there is only one of. */
export function floorFor(state: State, item: Item, now: number): bigint | undefined {
  const edition = isEdition(item) ? item : item.edition;
  if (edition) return askOf(state, edition, now);
  return lowest(itemsIn(state.collections.get(item.collection)!).map((other) => (isEdition(other) ? undefined : askOf(state, other, now))));
}

export const covers = (offer: Offer, id: string) => offer.scope === "any" || (offer.scope === "piece" ? offer.id === id : isIn(offer.tokens!, id));

/** Open offers, best first. With an id: those its owner could accept. Without one: those for any piece of the collection. */
export function offersFor(state: State, collection: Address, id: string | undefined, now: number): Offer[] {
  return sortOffers([...state.offers.values()].filter((o) => o.collection === collection && o.expiry >= now && (id === undefined ? o.scope === "any" : covers(o, id))));
}

/** Open offers that are not for one single piece, best first. */
export const wideOffers = (state: State, collection: Address, now: number) =>
  sortOffers([...state.offers.values()].filter((o) => o.collection === collection && o.expiry >= now && o.scope !== "piece"));

export const sortOffers = (offers: Offer[]) => offers.sort((a, b) => (a.amount === b.amount ? a.since - b.since : a.amount < b.amount ? 1 : -1));

export interface Doubt {
  why: "offer" | "floor";
  than: bigint;
}

/** A price its seller would regret: less than somebody already offers, or less than half of what the cheapest one costs. */
export function doubtAbout(state: State, piece: Piece, price: bigint, now: number): Doubt | undefined {
  const offer = offersFor(state, piece.collection, piece.id, now).find((o) => o.maker !== piece.owner);
  if (offer && price <= offer.amount) return { why: "offer", than: offer.amount };
  const floor = floorFor(state, piece, now);
  return floor !== undefined && price * 2n < floor ? { why: "floor", than: floor } : undefined;
}

export const allPieces = (state: State): Piece[] => [...state.collections.values()].flatMap((c) => [...c.pieces.values()]);

/** What the lists show. */
export const shownItems = (state: State): Item[] => [...state.collections.values()].flatMap(itemsIn).filter((item) => !isHidden(item));
export const shownHappenings = (state: State) => state.happenings.filter((h) => !isHidden(h.id === undefined ? h : (state.item(h.collection, h.id) ?? h)));
export const shownCollections = (state: State): Collection[] => [...state.collections.values()].filter((c) => c.pieces.size + c.editions.size > 0 && !isHidden({ collection: c.address }));

export interface Running {
  piece: Piece;
  auction: Auction;
}

/** Auctions people can bid on: those about to end first, then those waiting for a first bid. */
export function openAuctions(state: State, now: number): Running[] {
  return allPieces(state)
    .flatMap((piece) => (isOpen(piece.auction, now) && !isHidden(piece) ? [{ piece, auction: piece.auction }] : []))
    .sort((a, b) => (a.auction.endsAt ?? Infinity) - (b.auction.endsAt ?? Infinity) || b.auction.since - a.auction.since);
}

/** What will be for sale or up for auction later, soonest first. */
export function comingUp(state: State, items: Item[], now: number): Item[] {
  const starts = new Map(items.flatMap((item) => { const at = opensAt(state, item, now); return at === undefined ? [] : [[item, at] as const]; }));
  return [...starts.keys()].sort((a, b) => starts.get(a)! - starts.get(b)!);
}

export type Sort = "recent" | "cheap" | "dear" | "ending" | "sold";

/** Editions come before the pieces there is only one of. */
const numberOf = (item: Item) => (isEdition(item) ? item.no - 1e9 : Number(item.id));
export const inOrder = <T extends Item>(items: T[]) => [...items].sort((a, b) => numberOf(a) - numberOf(b));

export function sortItems<T extends Item>(state: State, items: T[], sort: Sort, now: number): T[] {
  const prices = new Map(items.map((item) => [item, priceOf(state, item, now)]));
  const touched = (item: Item) => (isEdition(item) ? Math.max(item.minted, item.listing?.since ?? 0)
    : Math.max(item.minted, liveListing(state, item, now)?.since ?? 0, item.auction?.bids.at(-1)?.time ?? item.auction?.since ?? 0));
  const ends = (item: Item) => (isEdition(item) ? (saleOf(item, now) && item.closesAt) : item.auction?.endsAt) ?? Infinity;
  const byPrice = (up: boolean) => (a: T, b: T) => {
    const [x, y] = [prices.get(a), prices.get(b)];
    if (x === undefined || y === undefined) return x === y ? numberOf(a) - numberOf(b) : x === undefined ? 1 : -1;
    return x === y ? 0 : x < y === up ? -1 : 1;
  };
  const order: Record<Sort, (a: T, b: T) => number> = {
    recent: (a, b) => touched(b) - touched(a) || numberOf(a) - numberOf(b),
    cheap: byPrice(true),
    dear: byPrice(false),
    ending: (a, b) => ends(a) - ends(b) || touched(b) - touched(a),
    sold: (a, b) => (b.sales.at(-1)?.time ?? 0) - (a.sales.at(-1)?.time ?? 0),
  };
  return [...items].sort(order[sort]);
}

const bare = (name: string) => name.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

export const firstNamed = (state: State, name: string): Collection | undefined =>
  bare(name) ? [...state.collections.values()].find((c) => bare(c.name) === bare(name)) : undefined;

/** The collection that had this name first, if it is another one. Somebody may be posing as it. */
export function elderOf(state: State, collection: Collection): Collection | undefined {
  const first = firstNamed(state, collection.name);
  return first === collection ? undefined : first;
}

/** The lowest price there was at some moment. */
export const floorAt = (asks: Ask[], time: number) => lowest(asks.map((ask) => (ask.from <= time && time < ask.to ? priceAt(ask, time) : undefined)));

/** A time in which there was a floor. It may be lower at the end than at the beginning. */
export interface Stretch {
  from: number;
  to: number;
  high: bigint;
  low: bigint;
}

/** Falling prices cross others on their way, so they are looked at this many times. */
const LOOKS = 60;

export function floorOver(asks: Ask[], from: number, to: number): Stretch[] {
  const some = asks.filter((ask) => ask.from < to && ask.to > from && ask.to > ask.from).sort((a, b) => a.from - b.from);
  const times = new Set([from, to]);
  const mark = (time: number) => time > from && time < to && times.add(time);
  for (const { from: opened, to: gone, fallsUntil } of some) {
    mark(opened);
    mark(gone);
    if (fallsUntil <= opened) continue;
    mark(fallsUntil);
    for (let i = 1; i < LOOKS; i++) mark(Math.round(opened + ((Math.min(fallsUntil, gone) - opened) * i) / LOOKS));
  }
  const stretches: Stretch[] = [];
  let open: Ask[] = [];
  let next = 0;
  let last = from;
  for (const time of [...times].sort((a, b) => a - b).slice(1)) {
    while (next < some.length && some[next]!.from <= last) open.push(some[next++]!);
    open = open.filter((ask) => ask.to > last);
    const [high, low] = [last, time].map((at) => lowest(open.map((ask) => priceAt(ask, at))));
    const before = stretches.at(-1);
    if (high !== undefined && before?.to === last && before.high === high && before.low === high && low === high) before.to = time;
    else if (high !== undefined) stretches.push({ from: last, to: time, high, low: low! });
    last = time;
  }
  return stretches;
}

/** By how much something grew, as a part of what it was. */
export const growth = (before: bigint | undefined, after: bigint | undefined) =>
  before && after !== undefined ? Number(((after - before) * 10_000n) / before) / 10_000 : undefined;

export interface Holder {
  who: Address;
  pieces: Piece[];
}

/** Whoever has the most comes first. */
export function holdersOf(pieces: Iterable<Piece>): Holder[] {
  const holders = new Map<Address, Piece[]>();
  for (const piece of pieces) holders.set(piece.owner, [...(holders.get(piece.owner) ?? []), piece]);
  return [...holders].map(([who, pieces]) => ({ who, pieces })).sort((a, b) => b.pieces.length - a.pieces.length);
}

export type RankOrder = "floor" | "change" | "offer" | "traded" | "sales" | "owners";

export interface Rank extends Summary {
  collection: Collection;
  /** Since the moment that was asked for. */
  traded: bigint;
  sales: number;
  change?: number;
}

export function rankCollections(state: State, collections: Collection[], since: number, order: RankOrder, now: number): Rank[] {
  const ranks = collections.map((collection): Rank => {
    const facts = summarize(state, collection, now);
    const { asks } = collection;
    const sales = collection.sales.filter((s) => s.time > since);
    const before = floorAt(asks, since || Math.min(...asks.map((ask) => ask.from)));
    return { ...facts, collection, sales: sales.length, traded: sales.reduce((sum, s) => sum + s.price, 0n), change: growth(before, facts.floor) };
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
