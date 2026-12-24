/**
 * Puts the market on Quip's test network: the contracts, our two collections and what is for sale in them.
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
import { HOUSE } from "../src/market/house.ts";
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
const GAS = { Market: 1_400_000_000n, CollectionFactory: 2_500_000_000n };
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

/** From the cheapest to the dearest. The faucet gives ten at a time, so everybody can buy something. */
const PRICES: Record<string, [number, number]> = { kaleidoscope: [0.4, 2.6], "under-glass": [0.25, 1.2] };
const AUCTIONS: Record<string, number> = { kaleidoscope: 4, "under-glass": 3 };
const DAY = 86_400;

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
  const minted = await reader.readContract({ address: collection, abi: collectionAbi, functionName: "totalSupply" });
  if (minted === 0n) await send(`${set.name}, ${count} pieces`, collection, collectionAbi as Abi, "mintSeries", [account.address, BigInt(count)]);

  const auctioned = AUCTIONS[set.folder]!;
  const [low, high] = PRICES[set.folder]!;
  const now = Number((await reader.getBlock()).timestamp);
  const inputs = [];
  for (let id = 1; id <= count; id++) {
    // Every fifth piece has no price, so there is something to make an offer for.
    if (id === auctioned || id % 5 === 0) continue;
    const [seller] = await reader.readContract({ address: live.market, abi: marketAbi, functionName: "listings", args: [collection, BigInt(id)] });
    if (seller !== zeroAddress) continue;
    const luck = ((id * 7919) % 97) / 97;
    inputs.push({ collection, tokenId: BigInt(id), price: parseEther((Math.round((low + (high - low) * luck ** 1.6) * 20) / 20).toFixed(2)), expiry: now + 179 * DAY });
  }
  if (inputs.length > 0) await send(`${set.name}, ${inputs.length} for sale`, live.market, marketAbi as Abi, "list", [inputs]);

  const [seller] = await reader.readContract({ address: live.market, abi: marketAbi, functionName: "auctions", args: [collection, BigInt(auctioned)] });
  if (seller === zeroAddress) await send(`${set.name}, an auction`, live.market, marketAbi as Abi, "startAuction", [collection, BigInt(auctioned), parseEther(String(low)), 3 * DAY]);
}

console.log(`Done. It cost ${Number(formatEther(spent)).toFixed(3)} AGLS.`);
