/** Answers like the explorer of the test network, habits included, so that what works on this computer works there too. */
import { createServer, type Server } from "node:http";

const MOST = 1_000;
const BATCH = 5;
const UNKNOWN = new Set(["eth_feeHistory", "net_version", "web3_clientVersion"]);

interface Question {
  id: number;
  method: string;
  params?: any[];
}
interface Answer {
  result?: any;
  error?: { code: number; message: string; data?: string };
}

export function startExplorer(port: number, node: string): Server {
  /** Balances as they were when somebody last looked at the account. */
  const remembered = new Map<string, string>();
  const ask = async (method: string, params: unknown[]): Promise<Answer> => {
    const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method, params });
    return (await (await fetch(node, { method: "POST", headers: { "content-type": "application/json" }, body })).json()) as Answer;
  };

  const passOn = async ({ method, params = [] }: Question): Promise<Answer> => {
    if (UNKNOWN.has(method)) return { error: { code: -32601, message: "Method not found." } };
    if (method === "eth_getLogs" && Array.isArray(params[0]?.address)) return { error: { code: -32602, message: "invalid address" } };
    if ((method === "eth_estimateGas" || method === "eth_call") && !params[0]?.to) return { error: { code: -32602, message: "Missed `to` address" } };
    if (method === "eth_estimateGas" && params.length !== 2) return { error: { code: -32602, message: "Incorrect number of params" } };
    if (method === "eth_getBalance") {
      const result = remembered.get(params[0].toLowerCase());
      return result ? { result } : { error: { code: -32602, message: "Balance not found" } };
    }
    return ask(method, params);
  };

  const logs = async (query: URLSearchParams) => {
    const hex = (name: string) => (query.get(name) === "latest" ? "latest" : `0x${Number(query.get(name)).toString(16)}`);
    const topics = [0, 1, 2, 3].map((i) => query.get(`topic${i}`));
    const { result } = await ask("eth_getLogs", [
      { address: query.get("address") ?? undefined, topics: topics.some(Boolean) ? topics : [], fromBlock: hex("fromBlock"), toBlock: hex("toBlock") },
    ]);
    const rows = (result as any[]).slice(0, MOST).map((log) => ({
      address: log.address, blockNumber: log.blockNumber, data: log.data, gasPrice: "0x3b9aca00", gasUsed: "0x0", logIndex: log.logIndex,
      timeStamp: log.blockTimestamp, topics: [0, 1, 2, 3].map((i) => log.topics[i] ?? null), transactionHash: log.transactionHash,
      transactionIndex: log.transactionIndex,
    }));
    return rows.length ? { message: "OK", result: rows, status: "1" } : { message: "No logs found", result: [], status: "0" };
  };

  const server = createServer(async (request, response) => {
    const reply = (status: number, body?: unknown) => {
      response.writeHead(status, { "content-type": "application/json", "access-control-allow-origin": "*", "access-control-allow-headers": "content-type" });
      response.end(body === undefined ? undefined : JSON.stringify(body));
    };
    try {
      const { pathname, searchParams } = new URL(request.url!, "http://localhost");
      if (request.method === "OPTIONS") return reply(204);
      if (pathname === "/api" && searchParams.get("action") === "getLogs") return reply(200, await logs(searchParams));
      if (pathname.startsWith("/api/v2/addresses/")) {
        const account = pathname.split("/").at(-1)!.toLowerCase();
        remembered.set(account, (await ask("eth_getBalance", [account, "latest"])).result);
        return reply(200, { hash: account });
      }
      if (pathname !== "/api/eth-rpc") return reply(404, { message: "Not found" });
      let text = "";
      for await (const part of request) text += part;
      const body = JSON.parse(text) as Question | Question[];
      const say = async (question: Question) => ({ jsonrpc: "2.0", id: question.id, ...(await passOn(question)) });
      if (!Array.isArray(body)) return reply(200, await say(body));
      if (body.length > BATCH) return reply(413, { message: `Payload Too Large. Max batch size is ${BATCH}`, result: null, status: "0" });
      reply(200, await Promise.all(body.map(say)));
    } catch (error) {
      reply(500, { message: String(error), result: null, status: "0" });
    }
  });
  return server.listen(port, "127.0.0.1");
}
