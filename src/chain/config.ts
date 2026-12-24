import { type Address, createPublicClient, defineChain, fallback, http, type Transport } from "viem";
import live from "./live.json" with { type: "json" };

export interface Deployment {
  market: Address;
  factory: Address;
  /** The block the market was deployed in. Nothing before it matters to us. */
  block: number;
  /** Our own collections, shown first. */
  house: Address[];
}

/** Set by scripts/local.ts, which runs the whole market on this computer. */
const local = import.meta.env?.VITE_LOCAL
  ? (JSON.parse(import.meta.env.VITE_LOCAL) as Deployment & { node: string; explorer: string })
  : undefined;

export const isLocal = local !== undefined;
/** scripts/deploy.ts writes live.json. */
export const deployment = local ?? (live as Deployment);
/** The test network starts over now and then, and the same key then gets the same addresses again. */
export const edition = `${deployment.market}/${deployment.block}`;

/** The node cannot be reached from every country. The explorer can, and it passes questions on to the node. */
export const NODE = local?.node ?? "https://evm-rpc.aglais.quip.network";
export const EXPLORER = local?.explorer ?? "https://explorer.aglais.quip.network";
const PASSED_ON = `${EXPLORER}/api/eth-rpc`;

export const chain = defineChain({
  id: 20033,
  name: "Quip Aglais",
  nativeCurrency: { name: "Aglais", symbol: "AGLS", decimals: 18 },
  rpcUrls: { default: { http: [PASSED_ON, NODE] } },
  blockExplorers: { default: { name: "Aglais Explorer", url: EXPLORER } },
  testnet: true,
});

export const FAUCET = "https://aglais.quip.network";

/** Speaks to a node through the explorer, which has a few habits of its own. */
export const throughExplorer = (url: string): Transport => (config) => {
  const inner = http(url, { batch: { batchSize: 5, wait: 8 }, retryCount: 2, retryDelay: 400, timeout: 12_000 })(config);
  const request = async ({ method, params }: { method: string; params?: unknown[] }) => {
    try {
      const whole = method === "eth_estimateGas" && params?.length === 1 ? [...params, "latest"] : params;
      return await inner.request({ method, params: whole } as never);
    } catch (error) {
      // An account that never held a coin does not exist there.
      if (method === "eth_getBalance" && /balance not found/i.test(String(error))) return "0x0";
      throw error;
    }
  };
  return { ...inner, request: request as typeof inner.request };
};

/**
 * The explorer gives balances from memory and misses coins that came from the faucet. Looking at an account makes it remember
 * anew, but then not again for a while, so this is only worth doing once the coins are there.
 */
export const remindExplorer = (account: Address) => fetch(`${EXPLORER}/api/v2/addresses/${account}`).then(() => {}, () => {});

export const network = fallback([throughExplorer(PASSED_ON), http(NODE, { retryCount: 0, timeout: 6_000 })], { retryCount: 0 });
export const client = createPublicClient({ chain, transport: network });

/** What a wallet should add, best first. It only uses the first one, so that has to be one it can reach. */
export async function walletRpcs(): Promise<string[]> {
  const reached = await fetch(NODE, { mode: "no-cors", signal: AbortSignal.timeout(2_500) }).then(() => true, () => false);
  return reached ? [NODE, PASSED_ON] : [PASSED_ON, NODE];
}

export const lower = (address: string) => address.toLowerCase() as Address;
export const explorer = (kind: "tx" | "address" | "token", value: string) => `${EXPLORER}/${kind}/${value}`;
