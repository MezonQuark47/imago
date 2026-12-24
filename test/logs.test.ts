import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, expect, it } from "vitest";

const PORT = 8617;
const NOBODY = `0x${"0".repeat(40)}`;
const hex = (n: number, size = 0) => `0x${n.toString(16).padStart(size, "0")}`;

/** Three events in each of 834 blocks. */
const rows = Array.from({ length: 2_502 }, (_, i) => ({
  address: hex(7, 40), blockNumber: hex(Math.floor(i / 3)), data: "0x", logIndex: hex(i % 3), timeStamp: hex(1_797_000_000 + i),
  topics: [hex(1, 64), hex(i, 64), null, null], transactionHash: hex(i, 64),
}));
let explorer: Server;
let asked = 0;

beforeAll(() => {
  explorer = createServer((request, response) => {
    asked++;
    const query = new URL(request.url!, "http://localhost").searchParams;
    const [from, to] = [Number(query.get("fromBlock")), Number(query.get("toBlock"))];
    const found = rows.filter((row) => Number(row.blockNumber) >= from && Number(row.blockNumber) <= to);
    response.end(JSON.stringify(query.get("address") === NOBODY ? { message: "Query timeout", result: null } : { message: "OK", result: found.slice(0, 1_000) }));
  }).listen(PORT, "127.0.0.1");
  process.env.VITE_LOCAL = JSON.stringify({ node: "", explorer: `http://127.0.0.1:${PORT}`, market: NOBODY, factory: NOBODY, block: 0, house: [] });
});
afterAll(() => void explorer.close());

it("asks again in halves when an answer was cut short", async () => {
  const { readLogs } = await import("../src/chain/logs.ts");
  const logs = await readLogs({ address: hex(7, 40) as `0x${string}` }, 0, 999);
  expect(logs.map((log) => log.transactionHash).sort()).toEqual(rows.map((row) => row.transactionHash));
  expect(logs[0]!.topics).toHaveLength(2);
  expect(asked).toBeLessThan(10);
});

it("does not take a failure for an empty chain", async () => {
  const { readLogs } = await import("../src/chain/logs.ts");
  await expect(readLogs({ address: NOBODY as `0x${string}` }, 0, 10)).rejects.toThrow("did not answer");
});
