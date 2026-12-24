import type { Address, Hex } from "viem";
import { collectionAbi, factoryAbi, marketAbi } from "../chain/abi.ts";
import { client, deployment } from "../chain/config.ts";
import { send } from "../chain/send.ts";
import { wallet } from "../chain/wallet.ts";
import type { Offer, Piece } from "./state.ts";

/** A piece together with the words and the picture that are shown while something happens to it. */
export interface Named {
  piece: Piece;
  name: string;
  image?: string;
}

const market = { address: deployment.market, abi: marketAbi } as const;
const count = (things: Named[]) => (things.length === 1 ? things[0]!.name : `${things.length} pieces`);
const isAre = (things: Named[]) => (things.length === 1 ? "is" : "are");
const token = ({ piece }: Named) => ({ collection: piece.collection, tokenId: BigInt(piece.id) });

/** Collections opened here let the market move their pieces already. Others have to be asked once. */
async function allow(collection: Address): Promise<boolean> {
  const holder = wallet().address!;
  const allowed = await client.readContract({ address: collection, abi: collectionAbi, functionName: "isApprovedForAll", args: [holder, market.address] });
  if (allowed) return true;
  return send(
    { address: collection, abi: collectionAbi, functionName: "setApprovalForAll", args: [market.address, true] },
    { title: "Let the market move this collection for you", done: "The market may now sell for you" },
  );
}

async function allowAll(things: Named[]) {
  for (const collection of new Set(things.map((t) => t.piece.collection))) if (!(await allow(collection))) return false;
  return true;
}

export async function list(things: Named[], prices: bigint[], expiry: number) {
  if (!(await allowAll(things))) return false;
  const inputs = things.map((thing, i) => ({ ...token(thing), price: prices[i]!, expiry }));
  return send({ ...market, functionName: "list", args: [inputs] }, { title: `List ${count(things)}`, done: `${count(things)} ${isAre(things)} for sale`, image: things[0]?.image });
}

export const unlist = (things: Named[]) =>
  send(
    { ...market, functionName: "unlist", args: [things.map(token)] },
    { title: `Take ${count(things)} off sale`, done: `${count(things)} ${isAre(things)} no longer for sale`, image: things[0]?.image },
  );

export function buy(things: Named[]) {
  const purchases = things.map((thing) => ({ ...token(thing), maxPrice: thing.piece.listing!.price }));
  const value = purchases.reduce((sum, p) => sum + p.maxPrice, 0n);
  return send({ ...market, functionName: "buy", args: [purchases], value }, { title: `Buy ${count(things)}`, done: `${count(things)} ${isAre(things)} yours`, image: things[0]?.image });
}

/** An offer for one piece, or for any piece of a collection. Changing an earlier one moves only the difference. */
export const makeOffer = (collection: Address, piece: Named | undefined, name: string, amount: bigint, expiry: number, earlier?: Offer) =>
  send(
    {
      ...market, functionName: "makeOffer",
      args: [collection, BigInt(piece?.piece.id ?? 0), !piece, amount, expiry, BigInt(earlier?.offerId ?? 0)],
      value: earlier ? (amount > earlier.amount ? amount - earlier.amount : 0n) : amount,
    },
    { title: `Offer for ${piece?.name ?? `any ${name}`}`, done: earlier ? "Your offer is changed" : "Your offer is up", image: piece?.image },
  );

export const cancelOffer = (offer: Offer) =>
  send({ ...market, functionName: "cancelOffer", args: [BigInt(offer.offerId)] }, { title: "Take back your offer", done: "The money is back in your wallet" });

export async function acceptOffer(offer: Offer, thing: Named) {
  if (!(await allow(thing.piece.collection))) return false;
  return send(
    { ...market, functionName: "acceptOffer", args: [BigInt(offer.offerId), BigInt(thing.piece.id)] },
    { title: `Sell ${thing.name}`, done: `${thing.name} is sold`, image: thing.image },
  );
}

export async function startAuction(thing: Named, reserve: bigint, duration: number) {
  if (!(await allow(thing.piece.collection))) return false;
  return send(
    { ...market, functionName: "startAuction", args: [thing.piece.collection, BigInt(thing.piece.id), reserve, duration] },
    { title: `Auction ${thing.name}`, done: `${thing.name} is up for auction`, image: thing.image },
  );
}

const onAuction = (functionName: "placeBid" | "settleAuction" | "cancelAuction", title: string, done: string) => (thing: Named, value?: bigint) =>
  send(
    { ...market, functionName, args: [thing.piece.collection, BigInt(thing.piece.id)], value },
    { title: `${title} ${thing.name}`, done: `${thing.name}${done}`, image: thing.image },
  );

export const placeBid = onAuction("placeBid", "Bid on", ": you are the highest bidder");
export const settleAuction = onAuction("settleAuction", "Close the auction of", " went to the highest bidder");
export const cancelAuction = onAuction("cancelAuction", "Cancel the auction of", " is back in your wallet");

export const withdraw = (account: Address) =>
  send({ ...market, functionName: "withdraw", args: [account] }, { title: "Collect your money", done: "The money is in your wallet" });

export const give = (thing: Named, to: Address) =>
  send(
    { address: thing.piece.collection, abi: collectionAbi, functionName: "transferFrom", args: [wallet().address!, to, BigInt(thing.piece.id)] },
    { title: `Send ${thing.name}`, done: `${thing.name} has a new owner`, image: thing.image },
  );

export interface Draft {
  name: string;
  about: string;
  /** The kind of file, such as image/webp, because the file itself goes along. */
  type: string;
  traits: { name: string; value: string }[];
  file: Hex[];
}

const work = ({ name, about, type, traits }: Draft) => ({ name, description: about, image: type, traits });

export const mint = (collection: Address, draft: Draft, image?: string) =>
  send({ address: collection, abi: collectionAbi, functionName: "mint", args: [wallet().address!, work(draft), draft.file] }, { title: `Mint ${draft.name}`, done: `${draft.name} is on the chain`, image });

export const createAndMint = (set: { name: string; symbol: string; about: string; royaltyBps: number }, draft: Draft, image?: string) =>
  send(
    {
      address: deployment.factory, abi: factoryAbi, functionName: "createAndMint",
      args: [{ name: set.name, symbol: set.symbol, description: set.about, cover: "", folder: "" }, BigInt(set.royaltyBps), work(draft), draft.file],
    },
    { title: `Open ${set.name}`, done: `${set.name} is open, with ${draft.name} in it`, image },
  );
