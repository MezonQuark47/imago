import type { Address, Hex } from "viem";
import type { Fact } from "../src/market/events.ts";
import { setOf } from "../src/market/sets.ts";

const address = (n: number) => `0x${String(n).repeat(40)}` as Address;
export const [MARKET, OTHER, ANN, BOB, CEM, FACTORY] = [address(1), address(2), address(3), address(4), address(5), address(6)];
export const NOBODY = address(0);
const NEVER = 9000;

let block = 0;

/** One event. Each is a block and a second later than the one before, unless it is told when. */
export const fact = (from: Address, name: string, args: Record<string, unknown>, time?: number): Fact => {
  block++;
  return { block, index: 0, time: time ?? block, tx: `0x${block.toString(16).padStart(64, "0")}` as Hex, from, name, args };
};

/** Several events of one transaction. */
export const together = (...facts: Fact[]) => facts.map((f, index) => ({ ...f, index, block: facts[0]!.block, tx: facts[0]!.tx, time: facts[0]!.time }));

export const move = (tokenId: string, from: Address, to: Address, time?: number) => fact(OTHER, "Transfer", { from, to, tokenId }, time);

export const open = (collection: Address, name: string, time?: number) =>
  fact(FACTORY, "CollectionCreated", { collection, artist: ANN, royaltyBps: 0, details: { name, symbol: "", description: "", cover: "", folder: "" } }, time);

interface Deal {
  /** Where a falling price ends, and when. */
  low?: number;
  fallsUntil?: number;
  start?: number;
  expiry?: number;
}

export const terms = (price: number, time: number, { low = price, start = time, fallsUntil = start, expiry = NEVER }: Deal = {}) =>
  ({ price: String(price), endPrice: String(low), start: String(start), fallsUntil: String(fallsUntil), expiry: String(expiry) });

export const list = (tokenId: string, seller: Address, price: number, time: number, { buyer = NOBODY, ...deal }: Deal & { buyer?: Address } = {}) =>
  fact(MARKET, "Listed", { collection: OTHER, tokenId, seller, buyer, terms: terms(price, time, deal) }, time);

export const sold = (tokenId: string, seller: Address, buyer: Address, price: number, time: number, kind = 0) =>
  fact(MARKET, "Sold", { collection: OTHER, tokenId, seller, buyer, price: String(price), kind }, time);

/** For one piece, for some of them, or for any. */
export const offer = (offerId: string, what: string | string[] | undefined, maker: Address, amount: number, time: number, expiry = NEVER) =>
  fact(MARKET, "OfferMade", {
    offerId, collection: OTHER, maker, amount: String(amount), expiry: String(expiry),
    scope: what === undefined ? 2 : Array.isArray(what) ? 1 : 0, tokenId: typeof what === "string" ? what : "0", tokens: Array.isArray(what) ? setOf(what) : "0x",
  }, time);

export const auction = (tokenId: string, seller: Address, reserve: number, time: number, start = time) =>
  fact(MARKET, "AuctionStarted", { collection: OTHER, tokenId, seller, reserve: String(reserve), start: String(start), duration: "100" }, time);

export const bid = (tokenId: string, bidder: Address, amount: number, time: number, endsAt: number) =>
  fact(MARKET, "BidPlaced", { collection: OTHER, tokenId, bidder, amount: String(amount), endsAt: String(endsAt) }, time);

const work = { name: "Print", description: "", image: "", traits: [{ name: "Ink", value: "Blue" }] };

export const publish = (editionId: string, time: number, { limit = 0, closesAt = 0 }: { limit?: number; closesAt?: number }) =>
  fact(OTHER, "EditionPublished", { editionId, work, file: [], limit: String(limit), closesAt: String(closesAt) }, time);

export const listEdition = (editionId: string, price: number, time: number, deal?: Deal) =>
  fact(MARKET, "EditionListed", { collection: OTHER, editionId, terms: terms(price, time, deal) }, time);

/** Somebody buys copies from the artist, or without a price gets them for nothing. */
export const collect = (editionId: string, first: { token: number; number: number }, buyer: Address, time: number, price?: number, count = 1) => {
  const ids = Array.from({ length: count }, (_, i) => String(first.token + i));
  return together(
    fact(OTHER, "CopiesMinted", { editionId, firstTokenId: String(first.token), firstNumber: String(first.number), count: String(count) }, time),
    ...ids.map((id) => move(id, NOBODY, buyer)),
    ...(price === undefined ? [] : ids.map((id) => sold(id, ANN, buyer, price, time, 3))),
  );
};
