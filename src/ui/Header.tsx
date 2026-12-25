import { useEffect, useState } from "react";
import { useWallet } from "../chain/wallet.ts";
import { useCart } from "../market/cart.ts";
import { Icon, Mark, Roll } from "./bits.tsx";
import { Bell } from "./News.tsx";
import { panel } from "./panels.ts";
import { Link, usePlace } from "./router.tsx";
import { coins } from "./words.ts";

const PLACES = [["/explore", "Explore"], ["/collections", "Collections"], ["/activity", "Activity"], ["/create", "Create"]] as const;

export function Logo() {
  return (
    <svg className="logo" viewBox="0 0 28 24" width="28" height="24" fill="currentColor" aria-hidden>
      <path d="M13 13A12.5 12.5 0 0 0 .5.5v7A5.5 5.5 0 0 0 6 13zM15 13A12.5 12.5 0 0 1 27.5.5v7A5.5 5.5 0 0 1 22 13zM13 15H7.5a4.2 4.2 0 0 0 0 8.5A5.5 5.5 0 0 0 13 18zM15 15h5.5a4.2 4.2 0 0 1 0 8.5A5.5 5.5 0 0 1 15 18z" />
    </svg>
  );
}

/** Goes away while reading on and comes back with the first move upwards. */
function useMood() {
  const [mood, setMood] = useState<"top" | "away" | "back">("top");
  useEffect(() => {
    let last = window.scrollY;
    const watch = () => {
      const y = window.scrollY;
      if (Math.abs(y - last) < 6 && y > 8) return;
      setMood(y <= 8 ? "top" : y > last ? "away" : "back");
      last = y;
    };
    window.addEventListener("scroll", watch, { passive: true });
    return () => window.removeEventListener("scroll", watch);
  }, []);
  return mood;
}

export function Header() {
  const { place } = usePlace();
  const { address, balance } = useWallet();
  const cart = useCart().length;
  const mood = useMood();
  return (
    <header className={`top ${mood}`}>
      <Link to="/" className="brand" aria-label="Imago, first page"><Logo /> Imago</Link>
      <nav aria-label="Main">
        {PLACES.map(([to, name]) => <Link key={to} to={to} aria-current={place.path.startsWith(to) ? "page" : undefined}>{name}</Link>)}
      </nav>
      <button type="button" className="find" onClick={() => panel.set("search")}><Icon name="search" /> Search <kbd>/</kbd></button>
      {address && <Bell />}
      <button type="button" className="icon-button bag" aria-label={`Cart, ${cart} inside`} data-tip="Cart" onClick={() => panel.set("cart")}><Icon name="bag" />{cart > 0 && <span key={cart}>{cart}</span>}</button>
      <button type="button" className={address ? "me in" : "me"} data-home onClick={() => panel.set("wallet")}>
        {address ? <><Mark address={address} size={26} /> {balance === undefined ? "…" : <span><Roll text={coins(balance)} /> AGLS</span>}</> : "Connect wallet"}
      </button>
    </header>
  );
}
