import { chain, deployment, explorer, FAUCET } from "../chain/config.ts";
import { useMarket } from "../market/store.ts";
import { SOURCE } from "../site.ts";
import { Link } from "../ui/router.tsx";
import { cut } from "../ui/Swarm.tsx";
import { many } from "../ui/words.ts";

export function Footer({ large }: { large: boolean }) {
  const { state, phase } = useMarket();
  return (
    <footer className="foot">
      {large && (
        <div className="foot-name">
          <p aria-hidden>Imago</p>
          <Link to="/c/kaleidoscope" aria-label="Kaleidoscope, the first collection"><span className="cut" style={cut(8)} /></Link>
        </div>
      )}
      <div>
        <p>An imago is a butterfly on the day it is finished. This is a market for finished things, on {chain.name}. It is a test network, so nothing here costs real money.</p>
        <nav aria-label="Pages">
          <Link to="/explore">Explore</Link>
          <Link to="/collections">Collections</Link>
          <Link to="/activity">Activity</Link>
          <Link to="/create">Create</Link>
        </nav>
        <nav aria-label="Elsewhere">
          <Link to="/help">How it works</Link>
          <a href={FAUCET} target="_blank" rel="noreferrer">Free AGLS</a>
          <a href={explorer("address", deployment.market)} target="_blank" rel="noreferrer">Contract</a>
          <a href={SOURCE} target="_blank" rel="noreferrer">Source</a>
        </nav>
        <p className="quiet">{phase === "offline" ? "The network is not answering. You are seeing what was known last." : state.sales.length > 0 && `${many(state.sales.length, "sale")} so far. The market takes ${state.fee / 100}%.`}</p>
      </div>
    </footer>
  );
}
