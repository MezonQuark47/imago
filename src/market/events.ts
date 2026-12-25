import { type Address, encodeEventTopics, type Hex, type Log, parseEventLogs } from "viem";
import { collectionAbi, factoryAbi, marketAbi } from "../chain/abi.ts";
import { seconds } from "../chain/clock.ts";
import { deployment, lower } from "../chain/config.ts";
import { type Question, readLogs } from "../chain/logs.ts";

/** One thing that happened, in a form that fits in a file. Big numbers are written as text. */
export interface Fact {
  block: number;
  index: number;
  time: number;
  tx: Hex;
  from: Address;
  name: string;
  args: Record<string, unknown>;
}

const WANTED = new Set([
  "Listed", "Unlisted", "EditionListed", "EditionUnlisted", "Sold", "OfferMade", "OfferClosed", "AuctionStarted", "AuctionClosed", "BidPlaced", "BidRescued",
  "PaymentHeld", "PaymentWithdrawn", "FeeUpdated", "PausedUpdated",
  "CollectionCreated", "Minted", "EditionPublished", "CopiesMinted", "FolderUpdated", "Transfer", "ApprovalForAll",
]);

const events = [...marketAbi, ...factoryAbi, ...collectionAbi].filter(
  (item, i, all) => item.type === "event" && all.findIndex((other) => other.type === "event" && other.name === item.name) === i,
);

/** The last few blocks can still change. They are read again at the next look and never kept. */
export const UNSETTLED = 6;

type RawLog = Log & { blockTimestamp?: Hex };

function plain(value: unknown): unknown {
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "string") return /^0x[0-9a-fA-F]{40}$/.test(value) ? value.toLowerCase() : value;
  if (Array.isArray(value)) return value.map(plain);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, plain(v)]));
  return value;
}

export function toFacts(logs: Log[], now = seconds()): Fact[] {
  const market = lower(deployment.market);
  return parseEventLogs({ abi: events, logs, strict: true })
    .filter((log) => {
      if (!WANTED.has(log.eventName)) return false;
      // Of all approvals only those for the market matter here.
      return log.eventName !== "ApprovalForAll" || lower((log.args as { operator: string }).operator) === market;
    })
    .map((log) => {
      const time = (log as RawLog).blockTimestamp;
      return {
        block: Number(log.blockNumber),
        index: Number(log.logIndex),
        time: time ? Number(time) : now,
        tx: log.transactionHash as Hex,
        from: lower(log.address),
        name: log.eventName,
        args: plain(log.args) as Record<string, unknown>,
      };
    });
}

type CollectionEvent = "Transfer" | "Minted" | "EditionPublished" | "CopiesMinted" | "FolderUpdated" | "ApprovalForAll";
const every = (eventName: CollectionEvent, args?: { operator: Address }): Question => ({ topics: encodeEventTopics({ abi: collectionAbi, eventName, args } as never) });

/**
 * Everything between two blocks. A question can only name one contract, so the collections are not asked one by one.
 * The chain is asked for each kind of event instead, and only what comes from collections the market knows is kept.
 */
export async function readMarket(from: number, to: number, known: Iterable<string>): Promise<Fact[]> {
  if (to < from) return [];
  const { market, factory } = deployment;
  const questions = [
    { address: market }, { address: factory },
    every("Transfer"), every("Minted"), every("EditionPublished"), every("CopiesMinted"), every("FolderUpdated"), every("ApprovalForAll", { operator: market }),
  ];
  const facts = toFacts((await Promise.all(questions.map((question) => readLogs(question, from, to)))).flat());
  const main = new Set<string>([lower(market), lower(factory)]);
  const ours = new Set([...main, ...known]);
  for (const { from: speaker, args } of facts) if (main.has(speaker) && typeof args.collection === "string") ours.add(args.collection);
  return facts.filter((fact) => ours.has(fact.from));
}
