import type { Address } from "viem";
import { expect, it } from "vitest";
import { doubtAbout, elderOf, floorAt, floorSteps, holdersOf } from "../src/market/queries.ts";
import { State } from "../src/market/state.ts";
import { ANN, auction, BOB, CEM, list, MARKET, move, NOBODY, offer, open, OTHER, sold } from "./facts.ts";

function market(...facts: Parameters<State["add"]>[0]) {
  const state = new State(MARKET);
  state.add([open(OTHER, "Things", 1), ...["1", "2", "3"].map((id) => move(id, NOBODY, ANN, 2)), ...facts]);
  return { state, collection: state.collections.get(OTHER)!, piece: (id: string) => state.piece(OTHER, id)! };
}

it("follows the floor through sales, changes, auctions and listings that ran out", () => {
  const { state, collection } = market(
    list("1", ANN, 100, 10),
    list("2", ANN, 80, 20, 45),
    list("3", ANN, 90, 30),
    sold("3", ANN, BOB, 90, 40),
    list("1", ANN, 70, 60),
    auction("1", ANN, 5, 80),
  );
  const steps = floorSteps(state, collection, 90);
  expect(steps).toEqual([{ time: 10, floor: 100n }, { time: 20, floor: 80n }, { time: 46, floor: 100n }, { time: 60, floor: 70n }, { time: 80, floor: undefined }]);
  expect([5, 10, 45, 50, 79, 90].map((time) => floorAt(steps, time))).toEqual([undefined, 100n, 80n, 100n, 70n, undefined]);
});

it("takes several listings in one transaction as one step", () => {
  const { state, collection } = market(list("1", ANN, 100, 10), list("2", ANN, 60, 10), list("3", ANN, 80, 10), list("2", ANN, 90, 20), sold("3", ANN, BOB, 80, 20));
  expect(floorSteps(state, collection, 30)).toEqual([{ time: 10, floor: 60n }, { time: 20, floor: 90n }]);
});

it("notices that a listing ran out even if nothing happened since", () => {
  const { state, collection } = market(list("1", ANN, 100, 10, 50), list("2", ANN, 200, 11));
  expect(floorAt(floorSteps(state, collection, 40), 40)).toBe(100n);
  expect(floorAt(floorSteps(state, collection, 60), 60)).toBe(200n);
});

it("knows which collection had a name first", () => {
  const [copy, another] = [`0x${"7".repeat(40)}` as Address, `0x${"8".repeat(40)}` as Address];
  const { state, collection } = market(open(copy, "  THÍNGS. ", 5), open(another, "Something else", 6));
  expect(elderOf(state, state.collections.get(copy)!)).toBe(collection);
  expect(elderOf(state, collection)).toBeUndefined();
  expect(elderOf(state, state.collections.get(another)!)).toBeUndefined();
});

it("warns before something goes for too little", () => {
  const { state, piece } = market(list("1", ANN, 100, 10), offer("1", "2", BOB, 60, 20), offer("2", "2", ANN, 500, 21), offer("3", "0", CEM, 40, 22, 9000, true));
  expect(doubtAbout(state, piece("2"), 60n, 30)).toEqual({ why: "offer", than: 60n });
  expect(doubtAbout(state, piece("2"), 61n, 30)).toBeUndefined();
  expect(doubtAbout(state, piece("3"), 45n, 30)).toEqual({ why: "floor", than: 100n });
  expect(doubtAbout(state, piece("3"), 50n, 30)).toBeUndefined();
});

it("puts whoever has the most first", () => {
  const { collection } = market(move("1", ANN, BOB, 10), move("2", ANN, BOB, 11));
  expect(holdersOf(collection).map(({ who, pieces }) => [who, pieces.length])).toEqual([[BOB, 2], [ANN, 1]]);
});
