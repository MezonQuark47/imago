import type { Address, Hex, Log } from "viem";
import { EXPLORER } from "./config.ts";

/** Everything one contract says, or one kind of event from all contracts. */
export interface Question {
  address?: Address;
  topics?: readonly unknown[];
}

interface Row {
  address: Address;
  blockNumber: Hex;
  data: Hex;
  logIndex: Hex;
  timeStamp: Hex;
  topics: (Hex | null)[];
  transactionHash: Hex;
}

/** The explorer never gives more events than this in one answer, and does not say when it left some out. */
const MOST = 1_000;

export async function readLogs(question: Question, from: number, to: number): Promise<Log[]> {
  const { address, topics = [] } = question;
  const query = new URLSearchParams({ module: "logs", action: "getLogs", fromBlock: String(from), toBlock: String(to) });
  if (address) query.set("address", address);
  topics.forEach((topic, i) => {
    if (!topic) return;
    query.set(`topic${i}`, String(topic));
    if (i > 0) query.set(`topic0_${i}_opr`, "and");
  });
  const answer = await fetch(`${EXPLORER}/api?${query}`, { signal: AbortSignal.timeout(20_000) });
  const { result } = (await answer.json()) as { result?: Row[] | null };
  if (!Array.isArray(result)) throw new Error(`The explorer did not answer, status ${answer.status}`);
  if (result.length >= MOST && to > from) {
    const middle = Math.floor((from + to) / 2);
    return (await Promise.all([readLogs(question, from, middle), readLogs(question, middle + 1, to)])).flat();
  }
  return result.map((row) => ({ ...row, topics: row.topics.filter(Boolean), blockTimestamp: row.timeStamp }) as unknown as Log);
}
