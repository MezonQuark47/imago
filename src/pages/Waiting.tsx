import { Logo } from "../ui/Header.tsx";
import { useMarket } from "../market/store.ts";

export function Waiting() {
  const { phase } = useMarket();
  return (
    <div className="waiting">
      <Logo />
      <p>{phase === "offline" ? "The network is not answering. Trying again by itself." : "Reading the market from the chain"}</p>
    </div>
  );
}
