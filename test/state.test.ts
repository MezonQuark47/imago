import type { Address, Hex } from "viem";
import { expect, it } from "vitest";
import type { Fact } from "../src/market/events.ts";
import { liveListing, State } from "../src/market/state.ts";

const [MARKET, OTHER, ANN, BOB] = ["1", "2", "3", "4"].map((n) => `0x${n.repeat(40)}` as Address) as [Address, Address, Address, Address];
let block = 0;
const fact = (from: Address, name: string, args: Record<string, unknown>): Fact => {
  block++;
  return { block, index: 0, time: block, tx: `0x${block.toString(16).padStart(64, "0")}` as Hex, from, name, args };
};
const move = (tokenId: string, from: Address, to: Address) => fact(OTHER, "Transfer", { from, to, tokenId });

it("follows a piece from another collection only once it came to the market", () => {
  const state = new State(MARKET);
  state.add([move("5", BOB, ANN), fact(MARKET, "Listed", { collection: OTHER, tokenId: "5", seller: ANN, price: "100", expiry: "9000" })]);
  const piece = state.piece(OTHER, "5")!;
  expect(liveListing(state, piece, 10)?.price).toBe(100n);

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
    fact(MARKET, "Listed", { collection: OTHER, tokenId: "5", seller: ANN, price: "100", expiry: "9000" }),
    fact(OTHER, "FolderUpdated", { folder: "https://mezonquark47.github.io/imago/art/kaleidoscope/" }),
    fact(OTHER, "Minted", { tokenId: "5", work: { name: "Fake", description: "", image: "", traits: [] }, file: [] }),
  ]);
  expect(state.collections.get(OTHER)?.folder).toBe("");
  expect(state.piece(OTHER, "5")?.work).toBeUndefined();
});
