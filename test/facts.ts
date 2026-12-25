import type { Address, Hex } from "viem";
import type { Fact } from "../src/market/events.ts";

const address = (n: number) => `0x${String(n).repeat(40)}` as Address;
export const [MARKET, OTHER, ANN, BOB, CEM, FACTORY] = [address(1), address(2), address(3), address(4), address(5), address(6)];
export const NOBODY = address(0);

let block = 0;

/** One event. Each is a block and a second later than the one before, unless it is told when. */
export const fact = (from: Address, name: string, args: Record<string, unknown>, time?: number): Fact => {
  block++;
  return { block, index: 0, time: time ?? block, tx: `0x${block.toString(16).padStart(64, "0")}` as Hex, from, name, args };
};

export const move = (tokenId: string, from: Address, to: Address, time?: number) => fact(OTHER, "Transfer", { from, to, tokenId }, time);

export const open = (collection: Address, name: string, time?: number) =>
  fact(FACTORY, "CollectionCreated", { collection, artist: ANN, royaltyBps: 0, details: { name, symbol: "", description: "", cover: "", folder: "" } }, time);

export const list = (tokenId: string, seller: Address, price: number, time: number, expiry = 9000) =>
  fact(MARKET, "Listed", { collection: OTHER, tokenId, seller, price: String(price), expiry: String(expiry) }, time);

export const sold = (tokenId: string, seller: Address, buyer: Address, price: number, time: number, kind = 0) =>
  fact(MARKET, "Sold", { collection: OTHER, tokenId, seller, buyer, price: String(price), kind }, time);

export const offer = (offerId: string, tokenId: string, maker: Address, amount: number, time: number, expiry = 9000, anyToken = false) =>
  fact(MARKET, "OfferMade", { offerId, collection: OTHER, tokenId, anyToken, maker, amount: String(amount), expiry: String(expiry) }, time);

export const auction = (tokenId: string, seller: Address, reserve: number, time: number) =>
  fact(MARKET, "AuctionStarted", { collection: OTHER, tokenId, seller, reserve: String(reserve), duration: "100" }, time);

export const bid = (tokenId: string, bidder: Address, amount: number, time: number, endsAt: number) =>
  fact(MARKET, "BidPlaced", { collection: OTHER, tokenId, bidder, amount: String(amount), endsAt: String(endsAt) }, time);
