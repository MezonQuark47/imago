import { type CSSProperties, useState } from "react";
import { useWallet } from "../chain/wallet.ts";
import { useCard } from "../market/cards.ts";
import { itemPath } from "../market/paths.ts";
import { askOf } from "../market/queries.ts";
import { type Edition, isSoldOut, type State } from "../market/state.ts";
import { Art, Button, Price } from "./bits.tsx";
import { Link } from "./router.tsx";
import { coins, many, short } from "./words.ts";

const STEP = 100;

/** All copies side by side like a sheet of stamps, the collected ones printed and the free ones still blank. */
export function Copies({ state, edition, now }: { state: State; edition: Edition; now: number }) {
  const card = useCard(state, edition);
  const me = useWallet().address;
  const [shown, setShown] = useState(STEP);
  const { copies, limit } = edition;
  const left = isSoldOut(edition) || (edition.closesAt !== undefined && edition.closesAt <= now) || limit === undefined ? 0 : limit - copies.length;
  const prices = copies.map((copy) => askOf(state, copy, now));
  const again = prices.filter((price) => price !== undefined).length;
  return (
    <section className="page copies">
      <header className="head">
        <h2>Copies</h2>
        <p>{many(copies.length, "copy", "copies")} collected{left > 0 && `, ${left} left`}{again > 0 && `, ${again} for sale again`}</p>
      </header>
      <ol className="sheet-of" style={card.cut ? ({ "--cut": `url(${card.cut})` } as CSSProperties) : undefined}>
        {copies.slice(0, shown).map((copy, i) => (
          <li key={copy.key} className={copy.owner === me ? "yours" : ""}>
            <Link to={itemPath(state, copy)} aria-label={`${card.name} #${copy.number}`} data-tip={`${copy.owner === me ? "Yours" : short(copy.owner)}${prices[i] === undefined ? "" : `, for ${coins(prices[i])} AGLS`}`}><Art card={card} /></Link>
            <p><b>#{copy.number}</b>{prices[i] !== undefined && <Price value={prices[i]} />}</p>
          </li>
        ))}
        {Array.from({ length: Math.max(0, Math.min(left, shown - copies.length)) }, (_, i) => <li key={`free ${i}`} className="free" aria-hidden><i /><p><b>#{copies.length + i + 1}</b></p></li>)}
      </ol>
      {copies.length + left > shown && <Button onClick={() => setShown(shown + STEP * 2)}>Show more</Button>}
    </section>
  );
}
