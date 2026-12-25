/**
 * Puts the market on Quip's test network: the contracts, our own collections and what is for sale in them.
 * Every step is written to src/chain/live.json, so after a failure it can simply be started again.
 * With RPC set to a local chain it is a rehearsal and writes nothing.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  type Abi, type Address, createPublicClient, createWalletClient, encodeDeployData, formatEther, type Hex, parseEther, parseEventLogs,
  type TransactionReceipt, zeroAddress,
} from "viem";
import { collectionAbi, factoryAbi, marketAbi } from "../src/chain/abi.ts";
import { chain, type Deployment, FAUCET, network, remindExplorer, throughExplorer } from "../src/chain/config.ts";
import { HOUSE, workOf } from "../src/market/house.ts";
import { HOME } from "../src/site.ts";
import { deployer } from "./key.ts";

const root = join(import.meta.dirname, "..");
const file = join(root, "src/chain/live.json");
const rehearsal = process.env.RPC;
const transport = rehearsal ? throughExplorer(rehearsal) : network;
const account = deployer(rehearsal !== undefined);
const reader = createPublicClient({ chain, transport, cacheTime: 0 });
const wallet = createWalletClient({ account, chain, transport });

const live: Deployment = rehearsal ? { market: zeroAddress, factory: zeroAddress, block: 0, house: [] } : JSON.parse(readFileSync(file, "utf8"));
const save = () => {
  if (!rehearsal) writeFileSync(file, `${JSON.stringify(live, null, 2)}\n`);
};

let spent = 0n;
async function finish(what: string, hash: Hex): Promise<TransactionReceipt> {
  const receipt = await reader.waitForTransactionReceipt({ hash, timeout: 180_000 });
  if (receipt.status !== "success") throw new Error(`${what} failed, ${hash}`);
  const cost = receipt.gasUsed * receipt.effectiveGasPrice;
  spent += cost;
  console.log(`${what}, ${Number(formatEther(cost)).toFixed(4)} AGLS`);
  return receipt;
}
async function send(what: string, address: Address, abi: Abi, functionName: string, args: unknown[]) {
  const { request } = await reader.simulateContract({ account, address, abi, functionName, args });
  return finish(what, await wallet.writeContract(request));
}
/** The explorer cannot say what a new contract will need. These come from a trial on the network and leave room. The rest is given back. */
const GAS = { Market: 1_500_000_000n, CollectionFactory: 2_500_000_000n };
async function put(name: keyof typeof GAS, args: unknown[]) {
  const { abi, bytecode } = JSON.parse(readFileSync(join(root, `contracts/out/${name}.sol/${name}.json`), "utf8"));
  const receipt = await finish(name, await wallet.sendTransaction({ data: encodeDeployData({ abi, bytecode: bytecode.object, args }), gas: GAS[name] }));
  return { address: receipt.contractAddress!.toLowerCase() as Address, block: Number(receipt.blockNumber) };
}

if (!rehearsal) {
  await remindExplorer(account.address);
  await new Promise((resolve) => setTimeout(resolve, 2_000));
}
const balance = await reader.getBalance(account);
console.log(`${account.address} has ${formatEther(balance)} AGLS`);
if (balance === 0n) {
  console.log(`Get about 5 AGLS for it at ${FAUCET} and start this again.`);
  process.exit(1);
}

if (live.market === zeroAddress) {
  const { address, block } = await put("Market", [account.address, account.address]);
  Object.assign(live, { market: address, block });
  save();
}
if (live.factory === zeroAddress) {
  live.factory = (await put("CollectionFactory", [live.market])).address;
  save();
}

const DAY = 86_400;
const LASTS = 179 * DAY;
const on = (year: number, month: number, day: number, hour = 0) => Date.UTC(year, month - 1, day, hour) / 1000;

/** From the cheapest to the dearest. The faucet gives ten at a time, so everybody can buy something. */
interface Prices {
  low: number;
  high: number;
  /** Which piece gets cheaper every day for a month, and which one is auctioned, from when on. */
  falling: number;
  auctioned: number;
  opens?: number;
}
const PRICES: Record<string, Prices> = {
  kaleidoscope: { low: 0.4, high: 2.6, falling: 14, auctioned: 4 },
  "under-glass": { low: 0.25, high: 1.2, falling: 7, auctioned: 3, opens: on(2026, 12, 29, 18) },
};
/** What a copy costs, and how many there will be or in which days they can be collected. */
const COPIES: Record<string, { price: string; limit: number; opens?: number; closes?: number }[]> = {
  "many-of-a-kind": [
    { price: "0.1", limit: 50 },
    { price: "0.05", limit: 0, opens: on(2027, 1, 1), closes: on(2027, 1, 8) },
  ],
};

const lastBlock = async () => Number((await reader.getBlock()).timestamp);
const neat = (price: number) => parseEther((Math.round(price * 20) / 20).toFixed(2));

for (const [i, set] of HOUSE.entries()) {
  const folder = `${HOME}art/${set.folder}/`;
  if (!live.house[i]) {
    const receipt = await send(set.name, live.factory, factoryAbi as Abi, "create", [
      { name: set.name, symbol: set.symbol, description: set.about, cover: `${folder}${set.cover}-l.webp`, folder }, BigInt(set.royaltyBps),
    ]);
    live.house[i] = parseEventLogs({ abi: factoryAbi, logs: receipt.logs, eventName: "CollectionCreated" })[0]!.args.collection.toLowerCase() as Address;
    save();
  }
  const collection = live.house[i]!;
  const count = set.pieces.length;
  const prices = PRICES[set.folder];
  if (prices) {
    const minted = await reader.readContract({ address: collection, abi: collectionAbi, functionName: "totalSupply" });
    if (minted === 0n) await send(`${set.name}, ${count} pieces`, collection, collectionAbi as Abi, "mintSeries", [account.address, BigInt(count)]);

    const { low, high, falling, auctioned, opens = 0 } = prices;
    const now = await lastBlock();
    const inputs = [];
    for (let id = 1; id <= count; id++) {
      // Every fifth piece has no price, so there is something to make an offer for.
      if (id === auctioned || id % 5 === 0) continue;
      const [seller] = await reader.readContract({ address: live.market, abi: marketAbi, functionName: "listings", args: [collection, BigInt(id)] });
      if (seller !== zeroAddress) continue;
      const luck = ((id * 7919) % 97) / 97;
      const price = neat(id === falling ? high : low + (high - low) * luck ** 1.6);
      const terms = { price, endPrice: id === falling ? neat(low) : price, start: now, fallsUntil: now + 30 * DAY, expiry: now + LASTS };
      inputs.push({ collection, tokenId: BigInt(id), buyer: zeroAddress, terms });
    }
    if (inputs.length > 0) await send(`${set.name}, ${inputs.length} for sale`, live.market, marketAbi as Abi, "list", [inputs]);

    const [seller] = await reader.readContract({ address: live.market, abi: marketAbi, functionName: "auctions", args: [collection, BigInt(auctioned)] });
    if (seller === zeroAddress) await send(`${set.name}, an auction`, live.market, marketAbi as Abi, "startAuction", [collection, BigInt(auctioned), neat(low), opens, 3 * DAY]);
  }

  const published = Number(await reader.readContract({ address: collection, abi: collectionAbi, functionName: "editionCount" }));
  for (const [k, { price, limit, opens = 0, closes = 0 }] of (COPIES[set.folder] ?? []).entries()) {
    if (k < published) continue;
    const piece = set.editions![k]!;
    const terms = { price: parseEther(price), endPrice: parseEther(price), start: opens, fallsUntil: 0, expiry: closes || (await lastBlock()) + LASTS };
    await send(`${set.name}, ${piece.name}`, collection, collectionAbi as Abi, "publishEdition", [workOf(set, piece, `edition-${k + 1}`), [], { limit, closesAt: closes, terms }]);
  }
}

console.log(`Done. It cost ${Number(formatEther(spent)).toFixed(3)} AGLS.`);
