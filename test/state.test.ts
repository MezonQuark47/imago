import { expect, it } from "vitest";
import { askOf, floorFor, itemsIn, opensAt } from "../src/market/queries.ts";
import { isSoldOut, liveListing, phaseOf, priceAt, saleOf, State } from "../src/market/state.ts";
import { ANN, auction, BOB, CEM, collect, fact, list, listEdition, MARKET, move, NOBODY, open, OTHER, publish, sold, together } from "./facts.ts";

it("follows a piece from another collection only once it came to the market", () => {
  const state = new State(MARKET);
  state.add([move("5", BOB, ANN), list("5", ANN, 100, 5)]);
  const piece = state.piece(OTHER, "5")!;
  expect(askOf(state, piece, 10)).toBe(100n);

  state.add([move("6", ANN, BOB), move("5", ANN, BOB)]);
  expect(piece.owner).toBe(BOB);
  expect(liveListing(state, piece, 10)).toBeUndefined();
  expect(state.piece(OTHER, "6")).toBeUndefined();

  state.add([move("5", BOB, ANN)]);
  expect(liveListing(state, piece, 10)?.seller).toBe(ANN);
});

it("does not believe what another collection says about itself", () => {
  const state = new State(MARKET);
  state.add([
    list("5", ANN, 100, 5),
    fact(OTHER, "FolderUpdated", { folder: "https://mezonquark47.github.io/imago/art/kaleidoscope/" }),
    fact(OTHER, "Minted", { tokenId: "5", work: { name: "Fake", description: "", image: "", traits: [] }, file: [] }),
    publish("1", 6, { limit: 5 }),
    ...collect("1", { token: 6, number: 1 }, BOB, 7),
  ]);
  expect(state.collections.get(OTHER)?.folder).toBe("");
  expect(state.piece(OTHER, "5")?.work).toBeUndefined();
  expect(state.collections.get(OTHER)?.editions.size).toBe(0);
});

it("counts a falling price down the way the contract does", () => {
  const terms = { price: 1000n, endPrice: 100n, start: 100, fallsUntil: 107, expiry: 200 };
  expect([90, 100, 101, 103, 106, 107, 200].map((time) => priceAt(terms, time))).toEqual([1000n, 1000n, 872n, 615n, 229n, 100n, 100n]);
  expect(priceAt({ ...terms, endPrice: 1000n, fallsUntil: 100 }, 150)).toBe(1000n);
});

it("sells a piece that was set aside only to the one it is for", () => {
  const state = new State(MARKET);
  state.add([open(OTHER, "Things", 1), move("1", NOBODY, ANN, 2), list("1", ANN, 100, 10, { buyer: BOB, start: 20 })]);
  const piece = state.piece(OTHER, "1")!;
  expect([undefined, CEM, BOB].map((who) => askOf(state, piece, 30, who))).toEqual([undefined, undefined, 100n]);
  expect(askOf(state, piece, 19, BOB)).toBeUndefined();
  expect([undefined, BOB].map((who) => opensAt(state, piece, 15, who))).toEqual([undefined, 20]);
  expect(state.happenings.at(-1)).toMatchObject({ kind: "list", other: BOB, amount: 100n });
});

it("waits for an auction that opens later", () => {
  const state = new State(MARKET);
  state.add([open(OTHER, "Things", 1), move("1", NOBODY, ANN, 2), auction("1", ANN, 5, 10, 50)]);
  const piece = state.piece(OTHER, "1")!;
  expect([49, 50].map((now) => phaseOf(piece.auction!, now))).toEqual(["coming", "waiting"]);
  expect(opensAt(state, piece, 20)).toBe(50);
});

it("keeps the copies of a work together", () => {
  const state = new State(MARKET);
  state.add([
    open(OTHER, "Things", 1), move("1", NOBODY, ANN, 2),
    ...together(publish("1", 10, { limit: 4 }), listEdition("1", 30, 10)),
    ...collect("1", { token: 2, number: 1 }, BOB, 20, 30, 2),
    ...collect("1", { token: 4, number: 3 }, ANN, 21),
  ]);
  const collection = state.collections.get(OTHER)!;
  const edition = collection.editions.get("edition-1")!;
  expect(edition.copies.map(({ id, number, owner, work }) => [id, number, owner, work?.name])).toEqual([["2", 1, BOB, "Print"], ["3", 2, BOB, "Print"], ["4", 3, ANN, "Print"]]);
  expect(itemsIn(collection).map((item) => item.id)).toEqual(["edition-1", "1"]);
  expect(state.item(OTHER, "edition-1")).toBe(edition);
  expect(collection.volume).toBe(60n);
  expect(askOf(state, edition, 25)).toBe(30n);
  // One piece of news for the new edition with its price, one for each copy sold, and one for the copy the artist took.
  expect(state.happenings.slice(2).map(({ kind, id, amount }) => [kind, id, amount])).toEqual([["publish", "edition-1", 30n], ["sale", "2", 30n], ["sale", "3", 30n], ["mint", "4", undefined]]);

  state.add([list("2", BOB, 20, 30), list("1", ANN, 500, 30)]);
  expect(askOf(state, edition, 31)).toBe(20n);
  expect([edition, state.piece(OTHER, "3")!, state.piece(OTHER, "1")!].map((item) => floorFor(state, item, 31))).toEqual([20n, 20n, 500n]);

  state.add(collect("1", { token: 5, number: 4 }, CEM, 40, 30));
  expect(isSoldOut(edition)).toBe(true);
  expect(saleOf(edition, 41)).toBeUndefined();
  expect(askOf(state, edition, 41)).toBe(20n);
});

it("stops selling an edition when its time is up", () => {
  const state = new State(MARKET);
  state.add([open(OTHER, "Things", 1), ...together(publish("1", 10, { closesAt: 100 }), listEdition("1", 30, 10, { start: 50 }))]);
  const edition = state.collections.get(OTHER)!.editions.get("edition-1")!;
  expect([49, 50, 99, 100].map((now) => askOf(state, edition, now))).toEqual([undefined, 30n, 30n, undefined]);
  expect([49, 50].map((now) => opensAt(state, edition, now))).toEqual([50, undefined]);
});

it("does not count a listing while the market may not move the piece", () => {
  const state = new State(MARKET);
  const allow = (approved: boolean, time: number) => fact(OTHER, "ApprovalForAll", { owner: ANN, operator: MARKET, approved }, time);
  state.add([open(OTHER, "Things", 1), move("1", NOBODY, ANN, 2), list("1", ANN, 100, 10), allow(false, 20), allow(true, 30), sold("1", ANN, BOB, 100, 40)]);
  expect(state.collections.get(OTHER)!.asks.map(({ from, to }) => [from, to])).toEqual([[10, 20], [30, 40]]);
});
