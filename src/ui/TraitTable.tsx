import { useEffect, useMemo } from "react";
import { meet, useArrivals } from "../market/cards.ts";
import { dyeOf } from "../market/colors.ts";
import { itemPath } from "../market/paths.ts";
import { askOf, covers, wideOffers } from "../market/queries.ts";
import type { Collection, State } from "../market/state.ts";
import { useMarket } from "../market/store.ts";
import { piecesWith, traitsOf } from "../market/targets.ts";
import { Button, Empty, Price, useNow } from "./bits.tsx";
import { Few } from "./Few.tsx";
import { Link } from "./router.tsx";
import { many, percent } from "./words.ts";

/** Columns that need no title for people who can see them. */
const UNNAMED = new Set([0, 1, 5]);

/** Everything the pieces of a collection have in common, who has it, and what it goes for. */
export function TraitTable({ state, collection, onOffer }: { state: State; collection: Collection; onOffer: (name: string, value: string) => void }) {
  const { version } = useMarket();
  const arrivals = useArrivals();
  const now = useNow();
  const outside = collection.kind === "outside";

  // Those of other collections are only known once their own contract has been asked.
  useEffect(() => {
    if (outside) meet(collection.pieces.values());
  }, [outside, collection, collection.pieces.size]);

  const groups = useMemo(() => {
    const offers = wideOffers(state, collection.address, now);
    return traitsOf(state, collection).map(({ name, values }) => ({
      name,
      values: values.map(({ value, items }) => {
        const prices = items.flatMap((item) => askOf(state, item, now) ?? []);
        const pieces = piecesWith(state, collection, name, value);
        const best = pieces.length > 0 ? offers.find((offer) => pieces.every((piece) => covers(offer, piece.id))) : undefined;
        return { value, items, listed: prices.length, floor: prices.length ? prices.reduce((a, b) => (a < b ? a : b)) : undefined, best, several: pieces.length > 1 };
      }),
    }));
  }, [state, version, arrivals, collection, now]);

  const all = useMemo(() => groups[0]?.values.reduce((sum, { items }) => sum + items.length, 0) ?? 0, [groups]);
  if (groups.length === 0) return <Empty title="These pieces say nothing about themselves" />;
  return (
    <>
      {groups.map(({ name, values }) => (
        <section key={name} className="day trait-group">
          <header>
            <h2>{name}</h2>
            <p>{many(values.length, "kind")}</p>
          </header>
          <div role="table" aria-label={name}>
            <div role="row" className="trait-row trait-names">
              {["Kind", "Which ones", "For sale", "Floor", "Best offer", "What to do"].map((title, i) => <span key={title} role="columnheader">{UNNAMED.has(i) ? <span className="unseen">{title}</span> : title}</span>)}
            </div>
            {values.map(({ value, items, listed, floor, best, several }) => (
              <div key={value} role="row" className="trait-row">
                <span role="cell">
                  {dyeOf(value) && <i className="dye" style={{ background: dyeOf(value) }} />}
                  <span><b>{value}</b><small>{many(items.length, "piece")}, {percent(items.length / Math.max(all, items.length))}</small></span>
                </span>
                <span role="cell"><Few state={state} items={items} most={7} /></span>
                <span role="cell">{listed || <i className="none">None</i>}</span>
                <span role="cell">{floor === undefined ? <i className="none">None</i> : <Price value={floor} />}</span>
                <span role="cell">{best ? <Price value={best.amount} /> : <i className="none">None</i>}</span>
                <span role="cell">
                  {several ? <Button className="small" aria-label={`Offer for any with ${name}: ${value}`} onClick={() => onOffer(name, value)}>Offer</Button>
                    : <Link to={itemPath(state, items[0]!)} className="button quiet small" aria-label={`Look at the only one with ${name}: ${value}`}>Look</Link>}
                </span>
              </div>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
