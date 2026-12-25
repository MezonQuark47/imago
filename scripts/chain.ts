/** A chain of our own on this computer, with the real contracts and, if wanted, a month of trading already behind it. */
import { type ChildProcess, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import {
  type Abi, type Address, createTestClient, defineChain, type Hex, http, parseEther, parseEventLogs, publicActions, stringToHex, walletActions, zeroAddress,
} from "viem";
import { collectionAbi, factoryAbi, marketAbi } from "../src/chain/abi.ts";
import { HOUSE, workOf } from "../src/market/house.ts";
import { setOf } from "../src/market/sets.ts";
import { HOME } from "../src/site.ts";
import { neighbours } from "./neighbours.ts";

const root = join(import.meta.dirname, "..");
const DAY = 86_400;
const GAS_PRICE = "1000000000";
/** The test network counts gas in far larger numbers and has no limit per block. */
const BLOCK_GAS = "100000000000";

export interface Local {
  node: string;
  explorer: string;
  market: Address;
  factory: Address;
  block: number;
  house: Address[];
}

export function startAnvil(port: number, startsAt?: number): ChildProcess {
  const arch = process.arch === "arm64" ? "arm64" : "amd64";
  const name = `@foundry-rs/anvil-${process.platform}-${arch}`;
  const folder = dirname(createRequire(join(root, "contracts/package.json")).resolve(`${name}/package.json`));
  const file = join(folder, "bin", process.platform === "win32" ? "anvil.exe" : "anvil");
  const args = ["--port", String(port), "--chain-id", "20033", "--accounts", "20", "--balance", "250", "--silent", "--gas-price", GAS_PRICE, "--base-fee", GAS_PRICE, "--gas-limit", BLOCK_GAS];
  if (startsAt) args.push("--timestamp", String(startsAt));
  return spawn(file, args, { stdio: "ignore" });
}

export function connect(port: number) {
  const rpc = `http://127.0.0.1:${port}`;
  const chain = defineChain({ id: 20033, name: "local", nativeCurrency: { name: "Aglais", symbol: "AGLS", decimals: 18 }, rpcUrls: { default: { http: [rpc] } } });
  return createTestClient({ mode: "anvil", chain, transport: http(rpc), pollingInterval: 20, cacheTime: 0 }).extend(publicActions).extend(walletActions);
}

export type Client = ReturnType<typeof connect>;

export const artifact = (name: string) => {
  const { abi, bytecode } = JSON.parse(readFileSync(join(root, `contracts/out/${name}.sol/${name}.json`), "utf8"));
  return { abi: abi as Abi, bytecode: bytecode.object as Hex };
};

export async function deploy(client: Client, node: string, explorer: string): Promise<Local> {
  for (let i = 0; ; i++) {
    try {
      await client.getChainId();
      break;
    } catch (error) {
      if (i > 60) throw error;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  const [owner] = (await client.getAddresses()) as [Address];
  const block = Number(await client.getBlockNumber()) + 1;
  const put = async (name: string, args: unknown[]) => {
    const hash = await client.deployContract({ ...artifact(name), args, account: owner });
    return (await client.waitForTransactionReceipt({ hash })).contractAddress!.toLowerCase() as Address;
  };
  const market = await put("Market", [owner, owner]);
  const factory = await put("CollectionFactory", [market]);
  return { node, explorer, market, factory, block, house: [] };
}

/** Always the same luck, so that two runs look alike. */
export function dice(seed: number) {
  const roll = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    roll,
    between: (a: number, b: number) => a + (b - a) * roll(),
    pick: <T>(list: readonly T[]) => list[Math.floor(roll() * list.length)]!,
    chance: (p: number) => roll() < p,
  };
}

export type Dice = ReturnType<typeof dice>;

const neat = (price: number) => parseEther((Math.max(1, Math.round(price * 20)) / 20).toFixed(2));

interface Deal {
  /** Seconds until it ends, and until it begins. */
  lasts?: number;
  opensIn?: number;
  /** Where a falling price ends, and after how many seconds. */
  low?: number;
  falls?: number;
  buyer?: Address;
}

const terms = (price: number, now: number, { lasts = 60 * DAY, opensIn = 0, low = price, falls = 0 }: Deal = {}) =>
  ({ price: neat(price), endPrice: neat(low), start: now + opensIn, fallsUntil: now + opensIn + falls, expiry: now + opensIn + lasts });

export interface Month {
  days?: number;
  tradesPerDay?: number;
  seed?: number;
}

/** Whose eyes the local site is seen through. They own a few things and have a few things going on. */
export const VIEWER = 18;

/** Plays a month in which people open collections, list, buy, bid and make offers. Ends at the present moment. */
export async function playMonth(client: Client, local: Local, { days = 30, tradesPerDay = 9, seed = 7 }: Month = {}) {
  const luck = dice(seed);
  const { roll, between, pick, chance } = luck;
  const people = (await client.getAddresses()).map((a) => a.toLowerCase() as Address);
  const artist = people[0]!;
  const viewer = people[VIEWER]!;
  const buyers = people.slice(1, 17);
  const { market, factory } = local;
  let clock = Number((await client.getBlock()).timestamp);
  const end = Math.floor(Date.now() / 1000);
  const start = end - days * DAY;

  const send = async (who: Address, address: Address, abi: Abi, functionName: string, args: unknown[], value?: bigint) => {
    clock += 1;
    await client.setNextBlockTimestamp({ timestamp: BigInt(clock) });
    const hash = await client.writeContract({ address, abi, functionName, args, value, account: who, chain: null, gas: 12_000_000n } as never);
    const receipt = await client.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new Error(`${functionName} failed`);
    return receipt;
  };
  const trade = (who: Address, functionName: string, args: unknown[], value?: bigint) => send(who, market, marketAbi as Abi, functionName, args, value);

  // What the players know. The site has to work the same things out from the events alone.
  const owner = new Map<string, Address>();
  const listed = new Map<string, bigint>();
  const auctioned = new Set<string>();
  const worth = new Map<string, number>();
  const base: Record<string, number> = {};
  const split = (key: string) => key.split("/") as [Address, string];

  const list = async (key: string, price: number, deal: Deal = {}) => {
    const [collection, id] = split(key);
    await trade(owner.get(key)!, "list", [[{ collection, tokenId: BigInt(id), buyer: deal.buyer ?? zeroAddress, terms: terms(price, clock + 1, deal) }]]);
    // Whatever not everybody can have right away is left alone by the others.
    if (deal.buyer || deal.opensIn) listed.delete(key);
    else listed.set(key, neat(price));
  };
  const buy = async (who: Address, keys: string[]) => {
    const purchases = keys.map((key) => ({ collection: split(key)[0], tokenId: BigInt(split(key)[1]), maxPrice: listed.get(key)! }));
    await trade(who, "buy", [purchases], purchases.reduce((sum, p) => sum + p.maxPrice, 0n));
    for (const key of keys) {
      owner.set(key, who);
      worth.set(key, Number(listed.get(key)! / 10n ** 14n) / 10_000);
      listed.delete(key);
    }
  };
  /** For one piece, for some of them, or without a word about which for any. */
  const offer = async (who: Address, collection: Address, what: string | string[] | undefined, price: number) => {
    const amount = neat(price);
    const [scope, tokenId, tokens] = what === undefined ? [2, 0n, "0x"] : typeof what === "string" ? [0, BigInt(what), "0x"] : [1, 0n, setOf(what)];
    const receipt = await trade(who, "makeOffer", [{ collection, scope, tokenId, tokens, amount, expiry: clock + 14 * DAY, replacedOfferId: 0n }], amount);
    return parseEventLogs({ abi: marketAbi, logs: receipt.logs, eventName: "OfferMade" })[0]!.args.offerId;
  };
  const free = (who?: Address) => [...owner.keys()].filter((k) => !auctioned.has(k) && (!who || owner.get(k) === who));

  // Bids and the end of an auction come hours later, while others go on trading.
  const later: { at: number; act: () => Promise<unknown> }[] = [];
  const passUntil = async (time: number) => {
    while (later.some(({ at }) => at <= time)) {
      later.sort((a, b) => a.at - b.at);
      const { at, act } = later.shift()!;
      clock = Math.max(clock, at);
      await act();
    }
    clock = Math.max(clock, time);
  };

  const auction = async (key: string, reserve: number) => {
    const [collection, id] = split(key);
    const seller = owner.get(key)!;
    await trade(seller, "startAuction", [collection, BigInt(id), neat(reserve), 0, DAY]);
    listed.delete(key);
    auctioned.add(key);
    let [at, bid, winner] = [clock, reserve, seller];
    for (let k = 0; k < 2 + Math.floor(roll() * 4); k++) {
      const [who, amount] = [pick(buyers.filter((b) => b !== seller && b !== winner)), neat(bid)];
      at += Math.floor(between(900, 9000));
      later.push({ at, act: () => trade(who, "placeBid", [collection, BigInt(id)], amount) });
      winner = who;
      worth.set(key, bid);
      bid = bid * between(1.1, 1.35) + 0.05;
    }
    later.push({
      at: clock + Math.floor(1.6 * DAY),
      act: async () => {
        await trade(winner, "settleAuction", [collection, BigInt(id)]);
        owner.set(key, winner);
        auctioned.delete(key);
      },
    });
  };

  const create = async (who: Address, details: { name: string; symbol: string; about: string; royaltyBps: number; folder?: string; cover?: string }) => {
    const folder = details.folder ? `${HOME}art/${details.folder}/` : "";
    const receipt = await send(who, factory, factoryAbi as Abi, "create", [
      { name: details.name, symbol: details.symbol, description: details.about, cover: folder && `${folder}${details.cover}-l.webp`, folder }, BigInt(details.royaltyBps),
    ]);
    return parseEventLogs({ abi: factoryAbi, logs: receipt.logs, eventName: "CollectionCreated" })[0]!.args.collection.toLowerCase() as Address;
  };
  const price = (address: Address, count: number, who: Address, [low, high]: readonly [number, number], keep: number[]) => async () => {
    base[address] = low;
    for (let id = 1; id <= count; id++) {
      const key = `${address}/${id}`;
      owner.set(key, who);
      worth.set(key, low + (high - low) * roll() ** 2);
      if (!keep.includes(id)) await list(key, worth.get(key)!);
    }
  };

  const openHouse = (index: number, prices: readonly [number, number], keep: number[]) => async () => {
    const set = HOUSE[index]!;
    const address = await create(artist, set);
    local.house.push(address);
    await send(artist, address, collectionAbi as Abi, "mintSeries", [artist, BigInt(set.pieces.length)]);
    await price(address, set.pieces.length, artist, prices, keep)();
  };

  interface Print {
    collection: Address;
    id: bigint;
    price: bigint;
    left: number;
  }
  const publish = async (who: Address, collection: Address, work: object, file: string[], price: number, { limit = 0, closes = 0, ...deal }: Deal & { limit?: number; closes?: number }): Promise<Print> => {
    const release = { limit, closesAt: closes, terms: terms(price, clock + 1, { lasts: 150 * DAY, ...deal }) };
    const receipt = await send(who, collection, collectionAbi as Abi, "publishEdition", [work, file, release]);
    const id = parseEventLogs({ abi: collectionAbi, logs: receipt.logs, eventName: "EditionPublished" })[0]!.args.editionId;
    return { collection, id, price: neat(price), left: limit || Number.POSITIVE_INFINITY };
  };
  const collect = async (who: Address, print: Print, wanted: number) => {
    const count = Math.min(wanted, print.left);
    if (count === 0) return;
    const receipt = await trade(who, "buyCopies", [print.collection, print.id, BigInt(count), print.price], print.price * BigInt(count));
    const [minted] = parseEventLogs({ abi: collectionAbi, logs: receipt.logs, eventName: "CopiesMinted" });
    print.left -= count;
    for (let i = 0; i < count; i++) {
      const key = `${print.collection}/${minted!.args.firstTokenId + BigInt(i)}`;
      owner.set(key, who);
      worth.set(key, Number(print.price / 10n ** 14n) / 10_000);
    }
  };
  /** People come for it in the hours and days after it opened, most of them early. */
  const crowd = (print: Print, visits: number, over: number) => {
    for (let i = 0; i < visits; i++) later.push({ at: clock + Math.floor(over * roll() ** 1.8) + 60, act: () => collect(pick(buyers), print, chance(0.3) ? 2 + Math.floor(roll() * 3) : 1) });
  };
  async function openEditions() {
    const set = HOUSE[2]!;
    const address = await create(artist, set);
    local.house.push(address);
    const [common, coming] = set.editions!.map((piece, i) => workOf(set, piece, `edition-${i + 1}`));
    crowd(await publish(artist, address, common!, [], 0.1, { limit: 50 }), 18, end - clock);
    const opens = Math.ceil((end + 2 * DAY) / DAY) * DAY;
    await publish(artist, address, coming!, [], 0.05, { opensIn: opens - clock, closes: opens + 7 * DAY });
  }

  const others = neighbours(luck);
  const openNeighbour = (index: number, who: Address, prices: readonly [number, number], keep: number[]) => async () => {
    const set = others[index]!;
    const address = await create(who, set);
    for (const { name, about, traits, svg } of set.works) {
      clock += 200;
      await send(who, address, collectionAbi as Abi, "mint", [who, { name, description: about, image: "image/svg+xml", traits }, [stringToHex(svg)]]);
    }
    const { name, about, traits, svg } = set.edition;
    const print = await publish(who, address, { name, description: about, image: "image/svg+xml", traits }, [stringToHex(svg)], 0.15, index === 0 ? { limit: 12 } : { closes: end + Math.floor(1.7 * DAY) });
    crowd(print, 14, end - clock);
    await price(address, set.works.length, who, prices, keep)();
  };

  const openings: [day: number, open: () => Promise<void>][] = [
    [0, openHouse(0, [0.8, 3.2], [4, 13])],
    [Math.floor(days * 0.2), openNeighbour(0, people[5]!, [0.2, 0.7], [3])],
    [Math.floor(days * 0.4), openHouse(1, [0.5, 1.8], [3])],
    [Math.floor(days * 0.5), openEditions],
    [Math.floor(days * 0.62), openNeighbour(1, people[9]!, [0.25, 0.9], [])],
  ];

  clock = Math.max(clock, start);
  for (let day = 0; day < days; day++) {
    const morning = start + day * DAY;
    await passUntil(morning);
    for (const [when, open] of openings) if (when === day) await open();
    const mood = 1 + 0.9 * (day / days) + 0.18 * Math.sin(day * 0.9);
    const count = Math.round(tradesPerDay * (0.6 + 0.8 * roll()));
    const length = DAY * (day === days - 1 ? 0.84 : 0.97);
    for (let n = 0; n < count; n++) {
      await passUntil(Math.max(clock + 60, Math.floor(morning + ((n + roll()) / count) * length)));
      const who = pick(buyers);
      const chosen = roll();
      if (chosen < 0.56 && listed.size > owner.size * 0.4) {
        const cheap = [...listed.entries()].filter(([k]) => owner.get(k) !== who).sort((a, b) => Number(a[1] - b[1]) + (roll() - 0.5) * 2e18);
        const keys = cheap.slice(0, chance(0.14) ? 3 : 1).map(([k]) => k);
        if (keys.length === 0) continue;
        await buy(who, keys);
        for (const key of keys) if (chance(0.5)) await list(key, worth.get(key)! * between(1.12, 1.6));
      } else if (chosen < 0.72) {
        const mine = free(who).filter((k) => !listed.has(k));
        if (mine.length === 0) continue;
        const key = pick(mine);
        const price = Math.max(0.3, worth.get(key) ?? 0.5) * between(1.05, 1.5) * (0.8 + mood * 0.2);
        if (chance(0.15)) await list(key, price * 1.8, { low: price * 0.6, falls: 5 * DAY });
        else await list(key, price);
      } else if (chosen < 0.92) {
        const key = pick(free().filter((k) => owner.get(k) !== who));
        const [collection, id] = split(key);
        const any = chance(0.3) && base[collection] !== undefined;
        const some = !any && chance(0.2) ? [...new Set([id, ...free().filter((k) => k.startsWith(collection) && chance(0.2)).map((k) => split(k)[1])])] : undefined;
        const amount = any ? base[collection]! * mood * between(0.7, 0.95) : worth.get(key)! * between(0.7, 1.15);
        const offerId = await offer(who, collection, any ? undefined : (some ?? id), amount);
        if (chance(0.4) && owner.get(key) !== artist) {
          clock += Math.floor(between(1200, 9000));
          await trade(owner.get(key)!, "acceptOffer", [offerId, BigInt(id), some ? setOf(some) : "0x"]);
          owner.set(key, who);
          worth.set(key, amount);
          listed.delete(key);
        } else if (chance(0.45)) {
          clock += Math.floor(between(3000, 20000));
          await trade(who, "cancelOffer", [offerId]);
        }
      } else if (day < days - 4) {
        const mine = free().filter((k) => owner.get(k) !== artist);
        if (mine.length === 0) continue;
        const key = pick(mine);
        await auction(key, Math.max(0.3, worth.get(key)! * 0.8));
      }
    }
  }

  const [butterflies, glass, prints] = local.house as [Address, Address, Address];

  // The viewer has been here before: a few things are theirs, and one of them is for sale.
  const wanted = [...listed.keys()].filter((k) => k.startsWith(butterflies) || k.startsWith(glass)).slice(3, 7);
  for (const key of wanted) {
    clock += 400;
    await buy(viewer, [key]);
  }
  if (wanted[0]) await list(wanted[0], worth.get(wanted[0])! * 1.4);

  // Prices that are on their way down, and things that open later or are kept for one person.
  const idle = free().filter((k) => !listed.has(k) && owner.get(k) !== viewer && !/\/(3|4|13)$/.test(k));
  const own = (collection: string) => idle.filter((k) => k.startsWith(collection));
  const offered = (which: (key: string) => boolean) => [...listed.keys()].find((k) => which(k) && owner.get(k) !== viewer);
  const falling = own(butterflies)[0];
  const soon = own(glass)[0] ?? offered((k) => k.startsWith(glass) && !k.endsWith("/3"));
  const aside = offered((k) => !local.house.some((h) => k.startsWith(h)));
  if (falling) await list(falling, 3.8, { low: 0.9, falls: 4 * DAY, lasts: 20 * DAY });
  if (soon) await list(soon, 0.7, { opensIn: 5 * 3600 });
  if (aside) await list(aside, 0.3, { buyer: viewer });

  // Auctions that are open right now: one nearly over, two with hours to go, one still waiting for its first bid.
  const stage = [
    { key: `${butterflies}/4`, reserve: 2, duration: 3 * 3600, bids: [2, 2.4, 3.1, 3.6, 4.2] },
    { key: `${butterflies}/13`, reserve: 1.5, duration: 11 * 3600, bids: [1.5, 1.8, 2.6] },
    { key: `${glass}/3`, reserve: 0.8, duration: 20 * 3600, bids: [0.8, 1.05] },
  ];
  await passUntil(end - Math.floor(2.55 * 3600));
  for (const { key, reserve, duration, bids } of stage) {
    const [collection, id] = split(key);
    await trade(owner.get(key)!, "startAuction", [collection, BigInt(id), neat(reserve), 0, duration]);
    for (const [i, bid] of bids.entries()) {
      clock += 60 + Math.floor(roll() * 240);
      await trade(buyers[(i * 5 + 2) % buyers.length]!, "placeBid", [collection, BigInt(id)], neat(bid));
    }
  }
  const [quiet, tomorrow] = own(butterflies).filter((k) => k !== falling);
  if (quiet) await trade(owner.get(quiet)!, "startAuction", [split(quiet)[0], BigInt(split(quiet)[1]), neat(1.2), 0, DAY]);
  if (tomorrow) await trade(owner.get(tomorrow)!, "startAuction", [split(tomorrow)[0], BigInt(split(tomorrow)[1]), neat(1), clock + 26 * 3600, DAY]);

  for (const key of [...wanted.slice(1), ...[...listed.keys()].slice(0, 3)]) {
    const [collection, id] = split(key);
    clock += 300;
    await offer(pick(buyers.filter((b) => b !== owner.get(key))), collection, id, worth.get(key)! * 0.9);
  }
  const alike = HOUSE[0]!.pieces.flatMap(({ traits }, i) => (traits.some((t) => t.value === "Eyed") ? [String(i + 1)] : []));
  await offer(buyers[4]!, butterflies, alike, 0.75);
  const copies = [...owner.keys()].filter((k) => k.startsWith(prints)).map((k) => split(k)[1]);
  if (copies.length > 0) await offer(buyers[7]!, prints, copies, 0.05);
  clock = Math.max(clock, end);
  await client.setNextBlockTimestamp({ timestamp: BigInt(clock) });
  await client.mine({ blocks: 1 });
}
