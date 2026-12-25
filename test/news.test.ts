import type { Address } from "viem";
import { expect, it } from "vitest";
import type { Fact } from "../src/market/events.ts";
import { newsFor, waits } from "../src/market/news.ts";
import { State } from "../src/market/state.ts";
import { ANN, auction, bid, BOB, CEM, collect, list, listEdition, MARKET, NOBODY, offer, open, OTHER, move, publish, sold } from "./facts.ts";

const START = [open(OTHER, "Things", 1), ...["1", "2", "3"].map((id) => move(id, NOBODY, ANN, 2))];

function told(facts: Fact[], who: Address, now: number, saved?: string[]) {
  const state = new State(MARKET);
  state.add([...START, ...facts]);
  return newsFor(state, who, now, saved);
}

const kinds = (...args: Parameters<typeof told>) => told(...args).map((n) => n.kind);

it("tells the seller about a sale, but not the buyer who made it", () => {
  const facts = [list("1", ANN, 100, 10), sold("1", ANN, BOB, 100, 20)];
  expect(kinds(facts, ANN, 30)).toEqual(["sold"]);
  expect(kinds(facts, BOB, 30)).toEqual([]);
});

it("tells the owner about an offer, and whoever made it once nobody took it", () => {
  const facts = [offer("7", "2", BOB, 50, 10, 100)];
  expect(kinds(facts, ANN, 50)).toEqual(["offered"]);
  expect(kinds(facts, BOB, 50)).toEqual([]);
  expect(kinds(facts, ANN, 101)).toEqual([]);
  const [late] = told(facts, BOB, 101);
  expect(late).toMatchObject({ kind: "expired", amount: 50n, time: 100 });
  expect(waits(late!)).toBe(true);
});

it("tells everybody once about an offer for some pieces, if they have one of them", () => {
  const facts = [move("3", ANN, BOB, 5), offer("7", ["1", "2"], CEM, 50, 10)];
  expect(told(facts, ANN, 50)).toMatchObject([{ kind: "offered", piece: { id: "1" } }]);
  expect(kinds(facts, BOB, 50)).toEqual([]);
});

it("follows an auction from the first bid to the end", () => {
  const facts = [auction("3", ANN, 10, 10), bid("3", BOB, 10, 20, 120), bid("3", CEM, 20, 30, 120)];
  expect(told(facts, BOB, 40)).toMatchObject([{ kind: "outbid", amount: 20n, time: 30 }]);
  expect(kinds(facts, CEM, 40)).toEqual([]);
  expect(kinds(facts, ANN, 40)).toEqual([]);
  expect(kinds(facts, CEM, 121)).toEqual(["won"]);
  expect(kinds(facts, ANN, 121)).toEqual(["ended"]);
  expect(kinds(facts, BOB, 121)).toEqual([]);
});

it("tells somebody that a piece is set aside for them, while it is", () => {
  const facts = [list("1", ANN, 100, 10, { buyer: BOB, expiry: 60 })];
  expect(told(facts, BOB, 50)).toMatchObject([{ kind: "aside", amount: 100n }]);
  expect(kinds(facts, CEM, 50)).toEqual([]);
  expect(kinds(facts, BOB, 61)).toEqual([]);
  expect(kinds([...facts, sold("1", ANN, BOB, 100, 20)], BOB, 50)).toEqual([]);
});

it("adds up the copies that were collected on one day", () => {
  const day = 86_400;
  const facts = [
    publish("1", 10, { limit: 9 }), listEdition("1", 5, 10, { expiry: 9 * day }),
    ...collect("1", { token: 4, number: 1 }, BOB, 20, 5, 2), ...collect("1", { token: 6, number: 3 }, CEM, 30, 5), ...collect("1", { token: 7, number: 4 }, CEM, day + 5, 5),
  ];
  expect(told(facts, ANN, day + 10)).toMatchObject([{ kind: "collected", count: 1, amount: 5n, time: day + 5 }, { kind: "collected", count: 3, amount: 15n, time: 30 }]);
  expect(kinds(facts, BOB, day + 10)).toEqual([]);
});

it("tells when something that was saved can be had at last", () => {
  const facts = [list("1", ANN, 100, 10, { start: 50 }), list("2", ANN, 100, 10), auction("3", ANN, 7, 10, 60)];
  const saved = ["1", "2", "3"].map((id) => `${OTHER}/${id}`);
  expect(kinds(facts, BOB, 49, saved)).toEqual([]);
  expect(told(facts, BOB, 70, saved)).toMatchObject([{ kind: "opened", time: 60, amount: 7n }, { kind: "opened", time: 50, amount: 100n }]);
  expect(kinds(facts, BOB, 70)).toEqual([]);
});

it("puts whatever waits for somebody first, and then the newest", () => {
  const facts = [offer("8", "9", ANN, 5, 10, 15), list("1", ANN, 100, 20), sold("1", ANN, BOB, 100, 30), list("2", ANN, 100, 40, { expiry: 60 })];
  expect(kinds(facts, ANN, 100)).toEqual(["expired", "lapsed", "sold"]);
});
