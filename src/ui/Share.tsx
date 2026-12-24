import { useEffect, useState } from "react";
import type { Address } from "viem";
import { marketAbi } from "../chain/abi.ts";
import { client, deployment } from "../chain/config.ts";
import type { Collection, State } from "../market/state.ts";
import { coins } from "./words.ts";

export interface Shares {
  artist: number;
  market: number;
}

/** What the seller keeps. For collections from elsewhere the contract is asked what the artist gets. */
export function useShare(state: State, collection: Collection, id: string): Shares {
  const [artist, setArtist] = useState(collection.royalty);
  const outside = collection.kind === "outside";
  useEffect(() => {
    if (!outside) return;
    client.readContract({ address: deployment.market, abi: marketAbi, functionName: "royaltyOf", args: [collection.address, BigInt(id), 10_000n] })
      .then((answer) => setArtist(Number((answer as readonly [Address, bigint])[1])), () => {});
  }, [outside, collection.address, id]);
  return { artist, market: state.fee };
}

export function Share({ value, share, lead }: { value?: bigint; share: Shares; lead: string }) {
  const rest = 10_000n - BigInt(share.artist + share.market);
  return (
    <p className="share">
      <span>{lead}</span>
      <strong>{value ? coins((value * rest) / 10_000n) : "0"} <i>AGLS</i></strong>
      <small>after {share.market / 100}% for the market{share.artist > 0 && ` and ${share.artist / 100}% for the artist`}</small>
    </p>
  );
}
