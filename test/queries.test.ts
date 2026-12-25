import type { Address } from "viem";
import { expect, it } from "vitest";
import { covers, doubtAbout, elderOf, floorAt, floorOver, holdersOf, offersFor, summarize } from "../src/market/queries.ts";
import { fitInOne, isIn, setOf } from "../src/market/sets.ts";
import { State } from "../src/market/state.ts";
import { wordsFor } from "../src/market/targets.ts";
import { ANN, auction, BOB, CEM, collect, fact, list, listEdition, MARKET, move, NOBODY, offer, open, OTHER, publish, sold } from "./facts.ts";

function market(...facts: Parameters<State["add"]>[0]) {
  const state = new State(MARKET);
  state.add([open(OTHER, "Things", 1), ...["1", "2", "3"].map((id) => move(id, NOBODY, ANN, 2)), ...facts]);
  return { state, collection: state.collections.get(OTHER)!, piece: (id: string) => state.piece(OTHER, id)! };
}

it("follows the floor through sales, changes, auctions and listings that ran out", () => {
  const { collection: { asks } } = market(
    list("1", ANN, 100, 10),
    list("2", ANN, 80, 20, { expiry: 45 }),
    list("3", ANN, 90, 30),
    sold("3", ANN, BOB, 90, 40),
    list("1", ANN, 70, 60),
    auction("1", ANN, 5, 80),
  );
  expect(floorOver(asks, 0, 90)).toEqual([
    { from: 10, to: 20, high: 100n, low: 100n }, { from: 20, to: 46, high: 80n, low: 80n }, { from: 46, to: 60, high: 100n, low: 100n }, { from: 60, to: 80, high: 70n, low: 70n },
  ]);
  expect([5, 10, 45, 50, 79, 90].map((time) => floorAt(asks, time))).toEqual([undefined, 100n, 80n, 100n, 70n, undefined]);
});

it("takes several listings in one transaction as one step", () => {
  const { collection } = market(list("1", ANN, 100, 10), list("2", ANN, 60, 10), list("3", ANN, 80, 10), list("2", ANN, 90, 20), sold("3", ANN, BOB, 80, 20));
  expect(floorOver(collection.asks, 0, 30).map(({ from, high }) => [from, high])).toEqual([[10, 60n], [20, 90n]]);
});

it("follows a falling price down to where it crosses another one", () => {
  const { collection } = market(list("1", ANN, 50, 10), list("2", ANN, 110, 10, { low: 10, start: 20, fallsUntil: 120 }));
  const stretches = floorOver(collection.asks, 0, 200);
  expect(stretches[0]).toEqual({ from: 10, to: expect.any(Number), high: 50n, low: 50n });
  expect(stretches[0]!.to).toBeGreaterThan(78);
  expect(stretches[0]!.to).toBeLessThan(82);
  expect(stretches.at(-1)).toEqual({ from: 120, to: 200, high: 10n, low: 10n });
  for (const { from, high } of stretches) expect(high).toBe(floorAt(collection.asks, from));
});

it("does not take a price for a floor before anybody can pay it", () => {
  const { state, collection } = market(list("1", ANN, 100, 10, { start: 50 }), list("2", ANN, 20, 11, { buyer: BOB }));
  expect([30, 50].map((time) => floorAt(collection.asks, time))).toEqual([undefined, 100n]);
  expect([30, 50].map((now) => summarize(state, collection, now)).map(({ floor, listed }) => [floor, listed])).toEqual([[undefined, 0], [100n, 1]]);
});

it("knows which collection had a name first", () => {
  const [copy, another] = [`0x${"7".repeat(40)}` as Address, `0x${"8".repeat(40)}` as Address];
  const { state, collection } = market(open(copy, "  THÍNGS. ", 5), open(another, "Something else", 6));
  expect(elderOf(state, state.collections.get(copy)!)).toBe(collection);
  expect(elderOf(state, collection)).toBeUndefined();
  expect(elderOf(state, state.collections.get(another)!)).toBeUndefined();
});

it("warns before something goes for too little", () => {
  const { state, piece } = market(list("1", ANN, 100, 10), offer("1", "2", BOB, 60, 20), offer("2", "2", ANN, 500, 21), offer("3", undefined, CEM, 40, 22));
  expect(doubtAbout(state, piece("2"), 60n, 30)).toEqual({ why: "offer", than: 60n });
  expect(doubtAbout(state, piece("2"), 61n, 30)).toBeUndefined();
  expect(doubtAbout(state, piece("3"), 45n, 30)).toEqual({ why: "floor", than: 100n });
  expect(doubtAbout(state, piece("3"), 50n, 30)).toBeUndefined();
});

it("puts whoever has the most first", () => {
  const { collection } = market(move("1", ANN, BOB, 10), move("2", ANN, BOB, 11));
  expect(holdersOf(collection.pieces.values()).map(({ who, pieces }) => [who, pieces.length])).toEqual([[BOB, 2], [ANN, 1]]);
});

it("writes a set the way the contract reads it", () => {
  expect(setOf(["0", "3", "9"])).toBe("0x0902");
  const ids = ["1", "7", "8", "64", "1000"];
  const set = setOf(ids);
  expect(Array.from({ length: 1100 }, (_, i) => String(i)).filter((id) => isIn(set, id))).toEqual(ids);
  expect([isIn(set, "32767"), isIn(set, "32768"), isIn(set, String(2n ** 200n))]).toEqual([false, false, false]);
  expect([fitInOne(["32767"]), fitInOne(["32768"]), fitInOne([])]).toEqual([true, false, false]);
});

it("finds an offer for some pieces on each of them, and says what it is for", () => {
  const traits = (tokenId: string, color: string) =>
    fact(OTHER, "Minted", { tokenId, work: { name: `No. ${tokenId}`, description: "", image: "", traits: [{ name: "Color", value: color }] }, file: [] });
  const { state } = market(
    traits("1", "Blue"), traits("2", "Red"), traits("3", "Blue"), publish("1", 5, { limit: 9 }), listEdition("1", 5, 6), ...collect("1", { token: 4, number: 1 }, CEM, 7, 5, 2),
    offer("1", ["1", "3"], BOB, 10, 20), offer("2", ["2", "3"], BOB, 20, 21), offer("3", undefined, BOB, 30, 22), offer("4", "3", BOB, 40, 23), offer("5", ["4", "5"], BOB, 50, 24), offer("6", ["2"], BOB, 60, 25),
  );
  const ids = (id?: string) => offersFor(state, OTHER, id, 30).map((o) => o.offerId);
  expect([ids("1"), ids("2"), ids("3"), ids("4"), ids()]).toEqual([["3", "1"], ["6", "3", "2"], ["4", "3", "2", "1"], ["5", "3"], ["3"]]);
  expect([...state.offers.values()].map((o) => wordsFor(state, o))).toEqual(["any with Color: Blue", "any of 2 pieces", "any Things", "No. 3", "any copy of Print", "No. 2"]);
  // A blue one that comes later was not meant.
  state.add([move("6", NOBODY, ANN, 40), traits("6", "Blue")]);
  expect(covers(state.offers.get("1")!, "6")).toBe(false);
  expect(wordsFor(state, state.offers.get("1")!)).toBe("any with Color: Blue");
});
