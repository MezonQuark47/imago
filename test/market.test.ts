import type { ChildProcess } from "node:child_process";
import type { Server } from "node:http";
import type { Address } from "viem";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Client, connect, deploy, type Local, playMonth, startAnvil } from "../scripts/chain.ts";
import { startExplorer } from "../scripts/explorer.ts";
import { collectionAbi, marketAbi } from "../src/chain/abi.ts";
import type { Fact } from "../src/market/events.ts";
import { allPieces, askOf, floorAt, floorOver, freshOf, itemsIn, openAuctions, opensAt, priceOf, rankCollections, sortItems, summarize } from "../src/market/queries.ts";
import { listingOf, liveListing, minimumBid, phaseOf, priceAt, State, topBid } from "../src/market/state.ts";

const PORT = 8613;
const NOBODY = "0x0000000000000000000000000000000000000000";
let anvil: ChildProcess;
let explorer: Server;
let client: Client;
let local: Local;
let facts: Fact[];
let now: number;

beforeAll(async () => {
  anvil = startAnvil(PORT, Math.floor(Date.now() / 1000) - 13 * 86_400);
  client = connect(PORT);
  const node = `http://127.0.0.1:${PORT}`;
  explorer = startExplorer(PORT + 1, node);
  local = await deploy(client, node, `http://127.0.0.1:${PORT + 1}`);
  await playMonth(client, local, { days: 12, tradesPerDay: 14, seed: 21 });
  process.env.VITE_LOCAL = JSON.stringify(local);
  const { readMarket } = await import("../src/market/events.ts");
  facts = await readMarket(local.block, Number(await client.getBlockNumber()), []);
  facts.sort((a, b) => a.block - b.block || a.index - b.index);
  now = Number((await client.getBlock()).timestamp);
}, 120_000);

afterAll(() => {
  explorer?.close();
  anvil?.kill();
});

/** Takes the events in as many helpings, but never splits a block. */
function build(parts = 1) {
  const state = new State(local.market);
  const size = Math.ceil(facts.length / parts);
  for (let i = 0; i < facts.length; ) {
    let end = Math.min(i + size, facts.length);
    while (end < facts.length && facts[end]!.block === facts[end - 1]!.block) end++;
    state.add(facts.slice(i, end));
    i = end;
  }
  return state;
}

describe("the market built from events", () => {
  it("agrees with the contracts about every piece", async () => {
    const state = build();
    const pieces = allPieces(state);
    expect(pieces.filter((p) => !p.edition).length).toBe(24 + 12 + 9 + 8);
    await Promise.all(
      pieces.map(async (piece) => {
        const at = [piece.collection, BigInt(piece.id)] as const;
        const read = <T>(functionName: string) => client.readContract({ address: local.market, abi: marketAbi, functionName, args: at } as never) as Promise<T>;
        const [holder, listing, auction] = await Promise.all([
          client.readContract({ address: piece.collection, abi: collectionAbi, functionName: "ownerOf", args: [BigInt(piece.id)] }),
          read<readonly [Address, bigint, bigint, number, number, number, number, Address]>("listings"),
          read<readonly [Address, bigint, Address, bigint, number, number, number, number]>("auctions"),
        ]);
        if (piece.auction) {
          expect(holder.toLowerCase()).toBe(local.market);
          const { reserve, start, endsAt = 0, duration } = piece.auction;
          const top = topBid(piece.auction);
          expect(auction.map((x) => (typeof x === "string" ? x.toLowerCase() : x)).slice(0, 7)).toEqual([piece.owner, reserve, top?.who ?? NOBODY, top?.amount ?? 0n, start, endsAt, duration]);
          expect(await read<bigint>("minimumBid")).toBe(minimumBid(piece.auction));
        } else {
          expect(holder.toLowerCase()).toBe(piece.owner);
          expect(auction[0]).toBe(NOBODY);
        }
        const kept = piece.listing;
        const words = [listing[0].toLowerCase(), ...listing.slice(1, 6), listing[7].toLowerCase()];
        expect(words).toEqual(kept ? [kept.seller, kept.price, kept.endPrice, kept.start, kept.fallsUntil, kept.expiry, kept.buyer ?? NOBODY] : [NOBODY, 0n, 0n, 0, 0, 0, NOBODY]);
        const live = liveListing(state, piece, now);
        if (!live) return;
        expect(live.seller).toBe(holder.toLowerCase());
        expect(await read<bigint>("priceOf")).toBe(priceAt(live, now));
      }),
    );
  });

  it("agrees about every edition and its copies", async () => {
    const state = build();
    const editions = [...state.collections.values()].flatMap((c) => [...c.editions.values()]);
    expect(editions.length).toBe(4);
    for (const { collection, no, copies, limit = 2 ** 32 - 1, closesAt = 0 } of editions) {
      const ask = <T>(functionName: string, args: unknown[]) => client.readContract({ address: collection, abi: collectionAbi, functionName, args } as never) as Promise<T>;
      expect((await ask<bigint[]>("editions", [BigInt(no)])).map(Number)).toEqual([limit, copies.length, closesAt]);
      for (const { id, number } of copies) expect((await ask<bigint[]>("copies", [BigInt(id)])).map(Number)).toEqual([no, number]);
    }
    for (const edition of editions) {
      const fresh = freshOf(edition, now);
      if (fresh !== undefined) expect(await client.readContract({ address: local.market, abi: marketAbi, functionName: "editionPriceOf", args: [edition.collection, BigInt(edition.no)] })).toBe(fresh);
    }
    expect(editions.map((e) => [freshOf(e, now) !== undefined, opensAt(state, e, now) !== undefined])).toContainEqual([false, true]);
    expect(editions.some((e) => e.limit === e.copies.length)).toBe(true);
  });

  it("agrees about the money behind offers and bids", async () => {
    const state = build();
    let held = [...state.offers.values()].reduce((sum, o) => sum + o.amount, 0n);
    for (const p of allPieces(state)) held += p.auction ? (topBid(p.auction)?.amount ?? 0n) : 0n;
    for (const amount of state.owed.values()) held += amount;
    expect(await client.getBalance({ address: local.market })).toBe(held);
    expect(state.offers.size).toBeGreaterThan(3);
  });

  it("comes out the same however the events arrive", () => {
    const [all, parts] = [build(), build(17)];
    expect(parts.happenings).toEqual(all.happenings);
    expect(parts.sales).toEqual(all.sales);
    expect([...parts.collections.keys()]).toEqual([...all.collections.keys()]);
  });

  it("tells a sale from a plain transfer", () => {
    const state = build();
    const kinds = new Set(state.happenings.map((h) => h.kind));
    for (const kind of ["create", "mint", "publish", "list", "sale", "offer", "auction", "bid"] as const) expect(kinds).toContain(kind);
    expect(state.happenings.filter((h) => h.kind === "transfer")).toEqual([]);
    expect(new Set(state.sales.map((s) => s.how))).toEqual(new Set(["listing", "offer", "auction", "edition"]));
  });

  it("remembers every floor there was", () => {
    const state = build();
    for (const part of [0.3, 0.5, 0.7, 0.9, 1]) {
      let end = Math.floor(facts.length * part);
      while (end < facts.length && facts[end]!.block === facts[end - 1]!.block) end++;
      const then = new State(local.market);
      then.add(facts.slice(0, end));
      const time = facts[end - 1]!.time;
      for (const collection of then.collections.values()) {
        const { asks } = state.collections.get(collection.address)!;
        const { floor } = summarize(then, collection, time);
        expect(floorAt(asks, time)).toBe(floor);
        expect(floorOver(asks, time, time + 1)[0]?.high).toBe(floor);
      }
    }
  });

  it("ranks collections by what was asked for", () => {
    const state = build();
    const all = [...state.collections.values()];
    const ranks = rankCollections(state, all, 0, "traded", now);
    expect(ranks.map((r) => r.traded)).toEqual(all.map((c) => c.volume).sort((a, b) => (a < b ? 1 : -1)));
    expect(rankCollections(state, all, now - 2 * 86_400, "sales", now)[0]!.sales).toBeGreaterThan(0);
    const floors = rankCollections(state, all, 0, "floor", now).map((r) => r.floor ?? -1n);
    expect(floors).toEqual([...floors].sort((a, b) => (a < b ? 1 : -1)));
  });

  it("sorts and sums up a collection the way a buyer reads it", () => {
    const state = build();
    const collection = state.collections.get(local.house[0]!)!;
    const pieces = itemsIn(collection);
    const facts = summarize(state, collection, now);
    const prices = pieces.flatMap((p) => askOf(state, p, now) ?? []);
    expect(facts.listed).toBe(prices.length);
    expect(facts.floor).toBe(prices.reduce((a, b) => (a < b ? a : b)));
    expect(facts.volume).toBe(collection.sales.reduce((sum, s) => sum + s.price, 0n));

    const cheap = sortItems(state, pieces, "cheap", now).map((p) => priceOf(state, p, now));
    const priced = cheap.filter((p) => p !== undefined);
    expect(cheap.slice(0, priced.length)).toEqual([...priced].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
    const ends = openAuctions(state, now).map(({ piece }) => piece.auction!.endsAt ?? Number.POSITIVE_INFINITY);
    expect(ends.length).toBe(4);
    expect(ends).toEqual([...ends].sort((a, b) => a - b));
  });

  it("keeps what is not for everybody, or not yet, out of the prices", () => {
    const state = build();
    const listed = allPieces(state).filter((p) => listingOf(state, p, now));
    const [aside, later] = [listed.filter((p) => p.listing!.buyer), listed.filter((p) => p.listing!.start > now)];
    expect([aside.length, later.length]).toEqual([1, 1]);
    for (const piece of [...aside, ...later]) expect(askOf(state, piece, now)).toBeUndefined();
    expect(askOf(state, aside[0]!, now, aside[0]!.listing!.buyer)).toBe(aside[0]!.listing!.price);
    expect(allPieces(state).filter((p) => p.auction && phaseOf(p.auction, now) === "coming").length).toBe(1);
  });
});
