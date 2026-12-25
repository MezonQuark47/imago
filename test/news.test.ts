import type { Address } from "viem";
import { expect, it } from "vitest";
import type { Fact } from "../src/market/events.ts";
import { newsFor, waits } from "../src/market/news.ts";
import { State } from "../src/market/state.ts";
import { ANN, auction, bid, BOB, CEM, list, MARKET, NOBODY, offer, open, OTHER, move, sold } from "./facts.ts";

const START = [open(OTHER, "Things", 1), ...["1", "2", "3"].map((id) => move(id, NOBODY, ANN, 2))];

function told(facts: Fact[], who: Address, now: number) {
  const state = new State(MARKET);
  state.add([...START, ...facts]);
  return newsFor(state, who, now);
}

const kinds = (facts: Fact[], who: Address, now: number) => told(facts, who, now).map((n) => n.kind);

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

it("follows an auction from the first bid to the end", () => {
  const facts = [auction("3", ANN, 10, 10), bid("3", BOB, 10, 20, 120), bid("3", CEM, 20, 30, 120)];
  expect(told(facts, BOB, 40)).toMatchObject([{ kind: "outbid", amount: 20n, time: 30 }]);
  expect(kinds(facts, CEM, 40)).toEqual([]);
  expect(kinds(facts, ANN, 40)).toEqual([]);
  expect(kinds(facts, CEM, 121)).toEqual(["won"]);
  expect(kinds(facts, ANN, 121)).toEqual(["ended"]);
  expect(kinds(facts, BOB, 121)).toEqual([]);
});

it("puts whatever waits for somebody first, and then the newest", () => {
  const facts = [offer("8", "9", ANN, 5, 10, 15), list("1", ANN, 100, 20), sold("1", ANN, BOB, 100, 30), list("2", ANN, 100, 40, 60)];
  expect(kinds(facts, ANN, 100)).toEqual(["expired", "lapsed", "sold"]);
});
