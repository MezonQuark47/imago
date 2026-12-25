import { type ReactNode, useEffect, useMemo, ViewTransition } from "react";
import { faceOf, houseOf, quickCard, useCard } from "../market/cards.ts";
import { pathOf } from "../market/paths.ts";
import { DAY, inOrder, itemsIn, type Rank, rankCollections, type RankOrder, shownCollections } from "../market/queries.ts";
import type { Collection, Item, State } from "../market/state.ts";
import { useMarket } from "../market/store.ts";
import { Art, Empty, Icon, Price, useNow, Who, wallOf } from "../ui/bits.tsx";
import { FloorLine } from "../ui/Charts.tsx";
import { Choice } from "../ui/fields.tsx";
import { Link, useQuery } from "../ui/router.tsx";
import { cut } from "../ui/Swarm.tsx";
import { Grew, Ours } from "../ui/Tools.tsx";
import { many, short } from "../ui/words.ts";
import { Waiting } from "./Waiting.tsx";

const TIMES = [["1", "24 hours"], ["7", "7 days"], ["30", "30 days"], ["all", "All time"]] as const;
const COLUMNS: readonly (readonly [RankOrder, string])[] = [["floor", "Floor"], ["change", "Change"], ["offer", "Best offer"], ["traded", "Traded"], ["sales", "Sales"], ["owners", "Owners"]];
const MOST = 100;

export function Collections() {
  const { state, waiting, version } = useMarket();
  const now = useNow();
  const [query, change] = useQuery();
  const time = (query.get("time") ?? "30") as (typeof TIMES)[number][0];
  const order = (query.get("sort") ?? "traded") as RankOrder;

  useEffect(() => {
    document.title = "Collections, Imago";
  }, []);

  const ranks = useMemo(() => rankCollections(state, shownCollections(state), time === "all" ? 0 : now - Number(time) * DAY, order, now), [state, version, time, order, now]);
  if (waiting) return <Waiting />;

  return (
    <div className="page">
      <header className="activity-head">
        <h1>Collections</h1>
        <Choice label="Over which time" options={TIMES} value={time} onChange={(next) => change({ time: next === "30" ? undefined : next })} />
      </header>
      {ranks.length === 0 ? <Empty title="Nobody has opened one yet"><Link to="/create" className="button main">Open the first one</Link></Empty> : (
        <div role="table" aria-label="All collections" className="ranking">
          <div role="row" className="rank rank-names">
            <span role="columnheader" className="rank-first">{many(ranks.length, "collection")}</span>
            {COLUMNS.map(([key, name]) => (
              <span key={key} role="columnheader" aria-sort={key === order ? "descending" : undefined}>
                <button type="button" className={key === order ? "on" : ""} onClick={() => change({ sort: key === "traded" ? undefined : key })}>{name}<Icon name="down" /></button>
              </span>
            ))}
            <span role="columnheader">Floor in 30 days</span>
          </div>
          {ranks.slice(0, MOST).map((rank) => (
            <ViewTransition key={rank.collection.address} update={{ arrange: "slide", default: "none" }} default="none">
              <Row state={state} rank={rank} now={now} />
            </ViewTransition>
          ))}
        </div>
      )}
    </div>
  );
}

function Row({ state, rank, now }: { state: State; rank: Rank; now: number }) {
  const { collection, size, floor, change, bestOffer, traded, sales, owners } = rank;
  const card = useCard(state, faceOf(collection)!);
  const cell = (known: unknown, children: ReactNode, otherwise = "None") => <span role="cell">{known === undefined ? <i className="none">{otherwise}</i> : children}</span>;
  return (
    <div role="row" className="rank" style={wallOf(card.wall)}>
      <div role="cell" className="rank-first">
        <Drawer state={state} collection={collection} />
        <div>
          <h2><Link to={pathOf(collection)}>{collection.name || short(collection.address)}</Link>{houseOf(collection) && <Ours />}</h2>
          <p>{many(size, "piece")}{collection.artist && <> by <Who address={collection.artist} /></>}</p>
        </div>
      </div>
      {cell(floor, <Price value={floor!} />)}
      {cell(change, <Grew by={change!} />, floor === undefined ? "None" : "New")}
      {cell(bestOffer, <Price value={bestOffer?.amount ?? 0n} />)}
      {cell(traded || undefined, <Price value={traded} />)}
      {cell(sales, sales)}
      {cell(owners, owners)}
      <span role="cell"><FloorLine asks={collection.asks} from={now - 30 * DAY} now={now} /></span>
    </div>
  );
}

const SEATS = 6;

/** A few of its pieces, side by side. They make room for each other when the pointer comes near. */
function Drawer({ state, collection }: { state: State; collection: Collection }) {
  const flock = houseOf(collection)?.folder === "kaleidoscope";
  const items = useMemo(() => inOrder(itemsIn(collection)).slice(0, SEATS), [collection, collection.pieces.size, collection.editions.size]);
  // Where there are only a few works but several copies of each, some of the copies come along.
  const often = items.every((item) => quickCard(state, item).cut) ? Math.ceil(SEATS / items.length) : 1;
  const seats = items.flatMap((item) => Array.from({ length: often }, () => item));
  return (
    <div className={flock || often > 1 ? "drawer loose" : "drawer"} aria-hidden>
      {seats.map((item, i) => (
        <span key={i} style={{ "--i": i } as object}>
          {flock ? <i className="cut" style={cut(Number(item.id))} /> : often > 1 ? <img className="cut" src={quickCard(state, item).cut} alt="" /> : <Framed state={state} piece={item} />}
        </span>
      ))}
    </div>
  );
}

const Framed = ({ state, piece }: { state: State; piece: Item }) => <Art card={useCard(state, piece)} />;
