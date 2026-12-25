import { useState } from "react";
import { getAddress } from "viem";
import { chain, FAUCET } from "../chain/config.ts";
import { connect, wallet as current, disconnect, tryOurChain, useWallet, type Wallet } from "../chain/wallet.ts";
import { withdraw } from "../market/actions.ts";
import { useMarket } from "../market/store.ts";
import { Button, Icon, Mark, Price } from "./bits.tsx";
import { panel } from "./panels.ts";
import { Link } from "./router.tsx";
import { Sheet } from "./Sheet.tsx";
import { coins, short } from "./words.ts";

export function WalletSheet() {
  const { address } = useWallet();
  return <Sheet name="wallet" title={address ? "Your wallet" : "Connect a wallet"}>{address ? <Mine /> : <Choose />}</Sheet>;
}

/** Whoever came here on the way to buying something goes on right where they were. */
async function join(chosen: Wallet) {
  await connect(chosen);
  const { address, chainId } = current();
  if (address && chainId === chain.id) panel.set(undefined);
}

function Choose() {
  const { wallets, asking, problem } = useWallet();
  if (wallets.length === 0) {
    return (
      <div className="sheet-empty">
        <p>There is no wallet in this browser yet. A wallet is an extension that keeps your coins and signs for you.</p>
        <a className="button main" href="https://ethereum.org/wallets/find-wallet/" target="_blank" rel="noreferrer">Find a wallet <Icon name="out" /></a>
        <p className="note">Install one, then come back and reload this page.</p>
      </div>
    );
  }
  return (
    <div className="wallets">
      {wallets.map((wallet) => (
        <button key={wallet.id} type="button" disabled={asking !== undefined} onClick={() => void join(wallet)}>
          {wallet.icon ? <img src={wallet.icon} alt="" width={36} height={36} /> : <span className="wallet-blank" />}
          <strong>{wallet.name}</strong>
          <span className="quiet">{asking === wallet.id ? "Answer in your wallet" : "Connect"}</span>
        </button>
      ))}
      {problem && <p className="problem">{problem}</p>}
      <p className="note">Imago runs on {chain.name}, a test network. Your wallet will ask to add it the first time. The coins there cost nothing. <Link to="/help">How it works</Link></p>
    </div>
  );
}

function Mine() {
  const { address, balance, chainId, wallet, asking, problem } = useWallet();
  const { state } = useMarket();
  const [copied, setCopied] = useState(false);
  const owed = state.owed.get(address!) ?? 0n;
  const copy = async () => {
    await navigator.clipboard.writeText(getAddress(address!));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <div className="mine">
      <div className="mine-top">
        <Mark address={address!} size={84} />
        <div>
          <strong>{balance === undefined ? "…" : coins(balance)} <i>AGLS</i></strong>
          <button type="button" className="text-button" onClick={() => void copy()}>{copied ? "Copied" : short(address!)} <Icon name={copied ? "check" : "copy"} /></button>
        </div>
      </div>
      {chainId !== chain.id && (
        <div className="callout">
          <p>{problem ?? (asking ? `${wallet?.name} is asking you about ${chain.name}.` : `${wallet?.name} is on another network.`)}</p>
          {problem ? <Button look="main" onClick={disconnect}>Use another wallet</Button> : <Button look="main" busy={asking !== undefined} onClick={() => void tryOurChain()}>Switch to {chain.name}</Button>}
        </div>
      )}
      {owed > 0n && (
        <div className="callout">
          <p>The market is holding <Price value={owed} /> for you, because your wallet could not take it at the time.</p>
          <Button look="main" onClick={() => void withdraw(address!)}>Collect it</Button>
        </div>
      )}
      <nav className="mine-links" aria-label="Yours">
        <Link to={`/u/${address}`}>Your pieces</Link>
        <Link to={`/u/${address}?show=offers`}>Your offers</Link>
        <Link to="/explore?show=saved">Saved</Link>
        <Link to="/create">Create something</Link>
        <a href={FAUCET} target="_blank" rel="noreferrer">Get free AGLS <Icon name="out" /></a>
        <button type="button" onClick={() => { disconnect(); panel.set(undefined); }}>Disconnect</button>
      </nav>
    </div>
  );
}
