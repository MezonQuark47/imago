import { type Address, createWalletClient, custom, type EIP1193Provider, numberToHex } from "viem";
import { shared } from "../ui/shared.ts";
import { marketAbi } from "./abi.ts";
import { chain, client, deployment, isLocal, lower, remindExplorer, walletRpcs } from "./config.ts";
import { note, noted } from "./notes.ts";

export interface Wallet {
  id: string;
  name: string;
  icon: string;
  provider: EIP1193Provider;
}

interface Session {
  wallets: Wallet[];
  wallet?: Wallet;
  address?: Address;
  chainId?: number;
  balance?: bigint;
  asking?: string;
  problem?: string;
}

const LAST = "imago/wallet";
const session = shared<Session>({ wallets: [] });
const change = (next: Partial<Session>) => session.set({ ...session.get(), ...next });

export const useWallet = session.use;
export const wallet = session.get;

let stopWatching = () => {};

async function use(chosen: Wallet, address: Address) {
  stopWatching();
  const { provider } = chosen;
  const onAccounts = (accounts: Address[]) => {
    if (accounts[0]) {
      change({ address: lower(accounts[0]), balance: undefined });
      void refreshBalance();
    } else disconnect();
  };
  const onChain = (id: string) => change({ chainId: Number(id) });
  provider.on("accountsChanged", onAccounts);
  provider.on("chainChanged", onChain);
  stopWatching = () => {
    provider.removeListener("accountsChanged", onAccounts);
    provider.removeListener("chainChanged", onChain);
  };
  note(LAST, chosen.id);
  change({ wallet: chosen, address: lower(address), chainId: Number(await provider.request({ method: "eth_chainId" })), asking: undefined, problem: undefined });
  void refreshBalance();
}

export async function connect(chosen: Wallet) {
  change({ asking: chosen.id, problem: undefined });
  try {
    const [address] = await chosen.provider.request({ method: "eth_requestAccounts" });
    if (!address) throw new Error("no account");
    await use(chosen, address);
    await tryOurChain();
  } catch (error) {
    const code = (error as { code?: number }).code;
    change({
      asking: undefined,
      problem:
        code === 4001 ? "You closed the request in your wallet."
        : code === -32002 ? "Your wallet is already asking. Open it to answer."
        : "The wallet did not answer. Open it and try again.",
    });
  }
}

export function disconnect() {
  stopWatching();
  stopWatching = () => {};
  note(LAST, undefined);
  change({ wallet: undefined, address: undefined, chainId: undefined, balance: undefined, problem: undefined });
}

export async function refreshBalance() {
  const { address } = session.get();
  if (!address) return;
  try {
    const [balance] = await client.readContract({ address: deployment.market, abi: marketAbi, functionName: "purse", args: [address] });
    if (session.get().address === address) change({ balance });
    // A wallet that has to go through the explorer sees what the explorer remembers.
    if (balance > 0n && (await client.getBalance({ address })) !== balance) void remindExplorer(address);
  } catch {
    // The next refresh will tell.
  }
}

/** Some wallets only know the networks they came with. */
export class NoSuchNetwork extends Error {
  constructor(wallet: string) {
    super(`${wallet} cannot use ${chain.name}, because it does not take new networks. MetaMask, Rabby and OKX Wallet do.`);
  }
}

/** The person said no, or has not answered the last question yet. */
const upToThem = (error: unknown) => [4001, -32002].includes((error as { code?: number }).code!);

/** Asks the wallet to use Quip, and to add it first if it does not know it. */
export async function toOurChain() {
  const { wallet: chosen, chainId: at } = session.get();
  if (!chosen || at === chain.id) return;
  const { provider, name } = chosen;
  const chainId = numberToHex(chain.id);
  const turn = () => provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId }] });
  const arrived = async () => {
    for (let i = 0; i < 5; i++) {
      const now = Number(await provider.request({ method: "eth_chainId" }));
      change({ chainId: now });
      if (now === chain.id) return true;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    return false;
  };
  try {
    await turn();
  } catch (error) {
    if (upToThem(error)) throw error;
    const network = {
      chainId, chainName: chain.name, nativeCurrency: chain.nativeCurrency,
      rpcUrls: await walletRpcs(), blockExplorerUrls: [chain.blockExplorers.default.url],
    };
    await provider.request({ method: "wallet_addEthereumChain", params: [network] }).catch((error) => {
      throw upToThem(error) ? error : new NoSuchNetwork(name);
    });
    // Some wallets add a network without going there.
    if (!(await arrived())) await turn();
  }
  if (!(await arrived())) throw new NoSuchNetwork(name);
}

/** The same from the wallet panel, which then says why it did not work. */
export async function tryOurChain() {
  change({ problem: undefined, asking: session.get().wallet?.id });
  await toOurChain().catch((error) => change({ problem: error instanceof NoSuchNetwork ? error.message : undefined }));
  change({ asking: undefined });
}

export function signer() {
  const { wallet: chosen, address } = session.get();
  if (!chosen || !address) return undefined;
  return createWalletClient({ account: address, chain, transport: custom(chosen.provider) });
}

function meet(found: Wallet) {
  if (session.get().wallets.some((w) => w.id === found.id)) return;
  change({ wallets: [...session.get().wallets, found] });
  if (noted(LAST, "") !== found.id || session.get().address) return;
  // Someone who has been here before is let in without a question.
  void found.provider.request({ method: "eth_accounts" }).then((accounts) => accounts[0] && use(found, accounts[0])).catch(() => {});
}

window.addEventListener("eip6963:announceProvider", (event) => {
  const { info, provider } = (event as CustomEvent<{ info: { rdns: string; name: string; icon: string }; provider: EIP1193Provider }>).detail;
  meet({ id: info.rdns, name: info.name, icon: info.icon, provider });
});
window.dispatchEvent(new Event("eip6963:requestProvider"));

// Older wallets do not announce themselves.
setTimeout(() => {
  const old = (window as { ethereum?: EIP1193Provider }).ethereum;
  if (old && session.get().wallets.length === 0) meet({ id: "injected", name: "Browser wallet", icon: "", provider: old });
}, 600);

if (import.meta.env.VITE_LOCAL && isLocal) void import("./testWallet.ts").then((m) => m.announce());

setInterval(() => document.visibilityState === "visible" && void refreshBalance(), 20_000);
