import { type Abi, type Address, BaseError, ContractFunctionRevertedError, formatEther, type Hex, UserRejectedRequestError } from "viem";
import { takeLogs } from "../market/store.ts";
import { shared } from "../ui/shared.ts";
import { chain, client } from "./config.ts";
import { NoSuchNetwork, refreshBalance, signer, toOurChain, wallet } from "./wallet.ts";

export type Step = "checking" | "asking" | "sent" | "done" | "failed" | "cancelled";

export interface Job {
  id: number;
  title: string;
  done: string;
  step: Step;
  since: number;
  hash?: Hex;
  problem?: string;
  needsMoney?: boolean;
  image?: string;
}

export interface Call {
  address: Address;
  abi: Abi | readonly unknown[];
  functionName: string;
  args: readonly unknown[];
  value?: bigint;
}

const jobs = shared<Job[]>([]);
let count = 0;

function put(job: Job) {
  const all = jobs.get();
  jobs.set(all.some((j) => j.id === job.id) ? all.map((j) => (j.id === job.id ? job : j)) : [...all, job]);
}

export const useJobs = jobs.use;
export const dismiss = (id: number) => jobs.set(jobs.get().filter((job) => job.id !== id));

const PLAIN: Record<string, string> = {
  NotListed: "It was just sold or taken off sale.",
  PriceIncreased: "The seller raised the price in the meantime.",
  InsufficientPayment: "The price changed in the meantime.",
  NothingPurchased: "Everything in the cart is gone or costs more now.",
  NotStarted: "It is not open yet. Try again in a few seconds.",
  ReservedForAnother: "This piece is set aside for somebody else.",
  SoldOut: "There are not that many copies left.",
  EditionClosed: "The time for collecting this one is over.",
  Expired: "The time for this is over.",
  OfferNotFound: "This offer was taken back.",
  WrongToken: "This offer is for other pieces.",
  AuctionNotFound: "This auction is already closed.",
  AuctionActive: "The auction is still running.",
  AuctionEnded: "The auction is over.",
  NotTokenOwner: "The piece has a new owner.",
  NotAuthorized: "Only the person who started this can do that.",
  MarketNotApproved: "The market may not move this piece yet.",
  MarketPaused: "The market is paused for new trades. Taking things back still works.",
  InvalidTime: "Pick times between now and 180 days from now.",
  InvalidSet: "Choose the pieces your offer is for.",
  InvalidDuration: "An auction runs for ten minutes at least and thirty days at most.",
  InvalidPrice: "Enter a price above zero.",
  FileTooLarge: "The picture is too large to keep on the chain.",
};

export function explain(error: unknown): { cancelled?: boolean; needsMoney?: boolean; text: string } {
  if (error instanceof NoSuchNetwork) return { text: error.message };
  if ((error as { code?: number })?.code === -32002) return { text: "Your wallet is already asking something. Open it to answer." };
  if (error instanceof BaseError) {
    if (error.walk((e) => e instanceof UserRejectedRequestError)) return { cancelled: true, text: "Cancelled in your wallet." };
    const revert = error.walk((e) => e instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null;
    if (revert?.data?.errorName === "BidTooLow") {
      return { text: `Someone was faster. The next bid is at least ${formatEther(revert.data.args![0] as bigint)} AGLS.` };
    }
    const plain = PLAIN[revert?.data?.errorName ?? ""];
    if (plain) return { text: plain };
  }
  const text = String((error as Error)?.message ?? error);
  if ((error as { code?: number })?.code === 4001 || /user rejected|user denied/i.test(text)) return { cancelled: true, text: "Cancelled in your wallet." };
  if (/insufficient funds|exceeds the balance|exceeds balance|OutOfFund/i.test(text)) return { needsMoney: true, text: "There is not enough AGLS in your wallet for this and its fee." };
  if (/fetch|network|timeout|timed out|HTTP request/i.test(text)) return { text: "The network did not answer. Nothing was sent, so you can try again." };
  return { text: "The chain refused this. Reload and try again." };
}

/** Runs one transaction from the question in the wallet to the result on screen. Resolves to true once it is done. */
export async function send(call: Call, words: { title: string; done: string; image?: string }): Promise<boolean> {
  let job: Job = { id: ++count, ...words, step: "checking", since: Date.now() };
  const to = (next: Partial<Job>) => put((job = { ...job, ...next }));
  to({});
  try {
    await toOurChain();
    const account = wallet().address!;
    const { request } = await client.simulateContract({ ...call, account, chain } as never);
    // The wallet is told the fee as well, because the explorer cannot answer everything a wallet asks about fees.
    const [gas, { baseFeePerGas }] = await Promise.all([client.estimateContractGas({ ...call, account } as never), client.getBlock()]);
    const maxFeePerGas = ((baseFeePerGas ?? 1_000_000_000n) * 6n) / 5n;
    to({ step: "asking" });
    const hash = await signer()!.writeContract({ ...(request as object), gas: (gas * 11n) / 10n, maxFeePerGas, maxPriorityFeePerGas: 0n } as never);
    to({ step: "sent", hash });
    const receipt = await client.waitForTransactionReceipt({ hash, pollingInterval: 1_200, timeout: 180_000 });
    if (receipt.status !== "success") throw new Error("reverted");
    takeLogs(receipt.logs);
    void refreshBalance();
    to({ step: "done" });
    return true;
  } catch (error) {
    const { cancelled, needsMoney, text } = explain(error);
    const slow = job.step === "sent" && /timed out|timeout/i.test(String(error));
    to({ step: cancelled ? "cancelled" : "failed", needsMoney, problem: slow ? "This is taking longer than usual. It may still go through, so check the explorer before you try again." : text });
    return false;
  }
}
