import { type Address, type Hex, zeroAddress } from "viem";
import { collectionAbi, factoryAbi, marketAbi } from "../chain/abi.ts";
import { seconds } from "../chain/clock.ts";
import { client, deployment } from "../chain/config.ts";
import { send } from "../chain/send.ts";
import { wallet } from "../chain/wallet.ts";
import { setOf } from "./sets.ts";
import { type Edition, type Offer, type Piece, priceAt, type Scope, type Terms } from "./state.ts";

/** A piece together with the words and the picture that are shown while something happens to it. */
export interface Named {
  piece: Piece;
  name: string;
  image?: string;
}

export interface NamedEdition {
  edition: Edition;
  name: string;
  image?: string;
}

const market = { address: deployment.market, abi: marketAbi } as const;
/** Selling a copy also mints it, so the collection may be the one that says no. */
const both = { address: deployment.market, abi: [...marketAbi, ...collectionAbi.filter((item) => item.type === "error")] } as const;
const count = (things: Named[]) => (things.length === 1 ? things[0]!.name : `${things.length} pieces`);
const isAre = (things: Named[]) => (things.length === 1 ? "is" : "are");
const token = ({ piece }: Named) => ({ collection: piece.collection, tokenId: BigInt(piece.id) });
const copies = (n: number) => (n === 1 ? "a copy" : `${n} copies`);

/** A falling price is a little higher when the transaction leaves than when it arrives. The market gives back what was too much. */
const LEEWAY = 60;
export const priceToSend = (terms: Terms) => priceAt(terms, seconds() - LEEWAY);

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

const plain = ({ price, endPrice, start, fallsUntil, expiry }: Terms) => ({ price, endPrice, start, fallsUntil, expiry });

export async function list(things: Named[], terms: Terms[], buyer?: Address) {
  if (!(await allowAll(things))) return false;
  const inputs = things.map((thing, i) => ({ ...token(thing), buyer: buyer ?? zeroAddress, terms: plain(terms[i]!) }));
  const later = terms[0]!.start > seconds();
  return send(
    { ...market, functionName: "list", args: [inputs] },
    { title: `List ${count(things)}`, done: later ? `${count(things)} will open on time` : buyer ? `${count(things)} is set aside` : `${count(things)} ${isAre(things)} for sale`, image: things[0]?.image },
  );
}

export const unlist = (things: Named[]) =>
  send(
    { ...market, functionName: "unlist", args: [things.map(token)] },
    { title: `Take ${count(things)} off sale`, done: `${count(things)} ${isAre(things)} no longer for sale`, image: things[0]?.image },
  );

export function buy(things: Named[]) {
  const purchases = things.map((thing) => ({ ...token(thing), maxPrice: priceToSend(thing.piece.listing!) }));
  const value = purchases.reduce((sum, p) => sum + p.maxPrice, 0n);
  return send({ ...market, functionName: "buy", args: [purchases], value }, { title: `Buy ${count(things)}`, done: `${count(things)} ${isAre(things)} yours`, image: things[0]?.image });
}

export function collect({ edition, name, image }: NamedEdition, n: number) {
  const price = priceToSend(edition.listing!);
  return send(
    { ...both, functionName: "buyCopies", args: [edition.collection, BigInt(edition.no), BigInt(n), price], value: price * BigInt(n) },
    { title: `Collect ${copies(n)} of ${name}`, done: `${n === 1 ? `${name} is` : `${n} copies are`} yours`, image },
  );
}

export const listEdition = ({ edition, name, image }: NamedEdition, terms: Terms) =>
  send({ ...market, functionName: "listEdition", args: [edition.collection, BigInt(edition.no), plain(terms)] }, { title: `Sell copies of ${name}`, done: `${name} has its new price`, image });

export const unlistEdition = ({ edition, name, image }: NamedEdition) =>
  send({ ...market, functionName: "unlistEdition", args: [edition.collection, BigInt(edition.no)] }, { title: `Stop selling ${name}`, done: `No new copies of ${name} are sold`, image });

/** The artist can take copies without buying them, for themselves or to give away. */
export const takeCopies = ({ edition, name, image }: NamedEdition, to: Address, n: number) =>
  send(
    { address: edition.collection, abi: collectionAbi, functionName: "mintCopies", args: [to, BigInt(edition.no), BigInt(n)] },
    { title: `Make ${copies(n)} of ${name}`, done: `${n === 1 ? "The copy is" : "The copies are"} on the chain`, image },
  );

/** What an offer is for: one piece, some of a collection, or any piece of it. */
export interface Target {
  collection: Address;
  scope: Scope;
  pieces?: Piece[];
  words: string;
  image?: string;
}

const SCOPES: Record<Scope, number> = { piece: 0, some: 1, any: 2 };

/** Changing an earlier offer moves only the difference. */
export function makeOffer({ collection, scope, pieces, words, image }: Target, amount: bigint, expiry: number, earlier?: Offer) {
  const input = {
    collection, scope: SCOPES[scope], tokenId: BigInt(scope === "piece" ? pieces![0]!.id : 0), tokens: scope === "some" ? setOf(pieces!.map((p) => p.id)) : "0x",
    amount, expiry, replacedOfferId: BigInt(earlier?.offerId ?? 0),
  };
  return send(
    { ...market, functionName: "makeOffer", args: [input], value: earlier ? (amount > earlier.amount ? amount - earlier.amount : 0n) : amount },
    { title: `Offer for ${words}`, done: earlier ? "Your offer is changed" : "Your offer is up", image },
  );
}

export const cancelOffer = (offer: Offer) =>
  send({ ...market, functionName: "cancelOffer", args: [BigInt(offer.offerId)] }, { title: "Take back your offer", done: "The money is back in your wallet" });

export async function acceptOffer(offer: Offer, thing: Named) {
  if (!(await allow(thing.piece.collection))) return false;
  return send(
    { ...market, functionName: "acceptOffer", args: [BigInt(offer.offerId), BigInt(thing.piece.id), offer.tokens ?? "0x"] },
    { title: `Sell ${thing.name}`, done: `${thing.name} is sold`, image: thing.image },
  );
}

export async function startAuction(thing: Named, reserve: bigint, start: number, duration: number) {
  if (!(await allow(thing.piece.collection))) return false;
  return send(
    { ...market, functionName: "startAuction", args: [thing.piece.collection, BigInt(thing.piece.id), reserve, start, duration] },
    { title: `Auction ${thing.name}`, done: start > seconds() ? `The auction of ${thing.name} will open on time` : `${thing.name} is up for auction`, image: thing.image },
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

/** How many copies there will be, or until when they can be collected, and what they cost if they are sold from the start. */
export interface Release {
  limit?: number;
  closesAt?: number;
  terms?: Terms;
}

export interface NewSet {
  name: string;
  symbol: string;
  about: string;
  royaltyBps: number;
}

const work = ({ name, about, type, traits }: Draft) => ({ name, description: about, image: type, traits });
const UNSOLD: Terms = { price: 0n, endPrice: 0n, start: 0, fallsUntil: 0, expiry: 0 };
const release = ({ limit = 0, closesAt = 0, terms = UNSOLD }: Release) => ({ limit, closesAt, terms: plain(terms) });
const details = (set: NewSet) => ({ name: set.name, symbol: set.symbol, description: set.about, cover: "", folder: "" });

/** Puts a work on the chain, once or in several copies. Without a collection of one's own a new one is opened on the way. */
export function publish(into: { address: Address } | NewSet, draft: Draft, edition?: Release, image?: string) {
  const what = [work(draft), draft.file, ...(edition ? [release(edition)] : [])];
  if ("address" in into) {
    const call = edition ? { functionName: "publishEdition", args: what } : { functionName: "mint", args: [wallet().address!, ...what] };
    return send({ address: into.address, abi: [...collectionAbi, ...marketAbi.filter((item) => item.type === "error")], ...call }, { title: `Mint ${draft.name}`, done: `${draft.name} is on the chain`, image });
  }
  return send(
    {
      address: deployment.factory, abi: [...factoryAbi, ...collectionAbi, ...marketAbi].filter((item) => item.type === "error" || "name" in item && item.name.startsWith("createAnd")),
      functionName: edition ? "createAndPublish" : "createAndMint", args: [details(into), BigInt(into.royaltyBps), ...what],
    },
    { title: `Open ${into.name}`, done: `${into.name} is open, with ${draft.name} in it`, image },
  );
}
