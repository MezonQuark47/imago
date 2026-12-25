import type { CSSProperties } from "react";
import { useWallet } from "../chain/wallet.ts";
import { collect } from "../market/actions.ts";
import { nameEdition, useCard } from "../market/cards.ts";
import { itemPath } from "../market/paths.ts";
import { DAY, freshOf, shownItems } from "../market/queries.ts";
import { type Edition, isEdition, type State } from "../market/state.ts";
import { Art, Button, Countdown, Roll, useBusy, wallOf } from "../ui/bits.tsx";
import { panel } from "../ui/panels.ts";
import { Link } from "../ui/router.tsx";
import { coins, short } from "../ui/words.ts";

const SEATS = 60;
/** Where there is no last copy, at least this much room is left for the next ones. */
const ROOM = 8;

/** The work of which the most copies found somebody lately, as long as there are more. */
export function pickCrowd(state: State, now: number): Edition | undefined {
  const lately = (edition: Edition) => edition.copies.filter((copy) => copy.minted > now - 14 * DAY).length;
  return shownItems(state).filter((item): item is Edition => isEdition(item) && freshOf(item, now) !== undefined).sort((a, b) => lately(b) - lately(a) || b.minted - a.minted)[0];
}

/** About twice as wide as high, with as few gaps in the last row as the number allows. */
function columnsFor(count: number): number {
  const wide = Math.sqrt(count * 2.2);
  const odd = (n: number) => Math.abs(Math.log(n / wide)) + ((n - (count % n)) % n) / n / 2;
  return Array.from({ length: count }, (_, i) => i + 1).sort((a, b) => odd(a) - odd(b))[0]!;
}

/** All copies of one work at once. Those that nobody has yet are only shapes on the wall, and the next one keeps appearing. */
export function Crowd({ state, edition, now }: { state: State; edition: Edition; now: number }) {
  const card = useCard(state, edition);
  const { address } = useWallet();
  const [busy, run] = useBusy();
  const { copies, limit, closesAt } = edition;
  const seats = Math.min(SEATS, limit ?? Math.max(24, Math.ceil((copies.length + ROOM) / 12) * 12));
  const taken = copies.slice(-(limit === undefined ? seats - ROOM : seats));
  const first = copies.length - taken.length + 1;
  const page = itemPath(state, edition);
  const look = { "--columns": columnsFor(seats), ...(card.cut && { "--cut": `url(${card.cut})` }) } as CSSProperties;

  return (
    <section className="crowd wall" style={wallOf(card.wall)}>
      <div className="crowd-words">
        <h2><Link to={page}>{card.name}</Link></h2>
        <p>{card.about}</p>
        {copies.length === 0 && limit ? <p className="crowd-count"><strong>{limit}</strong> copies, and nobody has one yet</p>
          : <p className="crowd-count"><strong><Roll text={String(copies.length)} /></strong> {limit ? `of ${limit} have been collected` : "have been collected so far"}</p>}
        <div className="acts">
          <Button look="main" busy={busy} onClick={() => (address ? run(() => collect(nameEdition(state, edition), 1)) : panel.set("wallet"))}>Collect one for {coins(freshOf(edition, now)!)} AGLS</Button>
          <Link to={page} className="button quiet">Look at it</Link>
        </div>
        {closesAt !== undefined && <p>Open for another <Countdown endsAt={closesAt} /></p>}
      </div>
      <ol className={card.cut ? "crowd-all" : "crowd-all framed-ones"} style={look}>
        {Array.from({ length: seats }, (_, i) => {
          const copy = taken[i];
          const number = first + i;
          const turn = { "--turn": `${((number * 7919) % 97) / 5 - 9.6}deg` } as CSSProperties;
          return (
            <li key={number} className={copy ? "taken" : i === taken.length ? "free next" : "free"} style={turn}>
              <Link to={copy ? itemPath(state, copy) : page} tabIndex={copy ? undefined : -1} aria-label={`${card.name} #${number}`} data-tip={`#${number}, ${copy ? (copy.owner === address ? "yours" : short(copy.owner)) : i === taken.length ? "the next one" : "still free"}`}>
                <i />{card.cut ? <img src={card.cut} alt="" draggable={false} loading="lazy" /> : <Art card={card} />}
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
