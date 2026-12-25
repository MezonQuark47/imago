import { type PointerEvent, useEffect, useMemo, useState } from "react";
import { faceOf, houseOf, quickCard, useCard } from "../market/cards.ts";
import { itemPath, pathOf } from "../market/paths.ts";
import { askOf, comingUp, DAY, inOrder, itemsIn, openAuctions, priceOf, shownCollections, shownHappenings, shownItems, sortItems, summarize } from "../market/queries.ts";
import { type Collection, isEdition, type Item, type Piece, type State } from "../market/state.ts";
import { useMarket } from "../market/store.ts";
import { Art, Price, useNow, wallOf } from "../ui/bits.tsx";
import { Drop, dropped } from "../ui/Drop.tsx";
import { Flying, takeOff } from "../ui/flight.tsx";
import { History } from "../ui/History.tsx";
import { PieceCard } from "../ui/PieceCard.tsx";
import { Link, usePlace } from "../ui/router.tsx";
import { Standing } from "../ui/Standing.tsx";
import { Crowd, pickCrowd } from "./Crowd.tsx";
import { Dive } from "./Dive.tsx";
import { Opening } from "./Opening.tsx";
import { Room } from "./Room.tsx";
import { Soon } from "./Soon.tsx";
import { Waiting } from "./Waiting.tsx";

export function Home() {
  const { state, waiting, version } = useMarket();
  const now = useNow();
  const { go } = usePlace();
  useEffect(() => {
    document.title = "Imago, a market for art on Quip";
  }, []);
  const drawer = useMemo(() => inOrder(shownItems(state).filter((p): p is Piece => !isEdition(p) && houseOf(state.collections.get(p.collection))?.folder === "kaleidoscope")), [state, version]);
  const best = useMemo(() => pickBest(state, drawer, now), [state, drawer, now]);
  if (waiting) return <Waiting />;

  const auctions = openAuctions(state, now).slice(0, 5);
  const fresh = sortItems(state, shownItems(state).filter((p) => askOf(state, p, now) !== undefined), "recent", now).slice(0, 8);
  const crowd = pickCrowd(state, now);
  const soon = comingUp(state, shownItems(state), now).slice(0, 4);
  const sets = shownCollections(state).filter((c) => c.pieces.size > 2 || c.editions.size > 1).sort((a, b) => Number(b.volume - a.volume)).slice(0, 5);
  const sales = shownHappenings(state).filter((h) => h.kind === "sale").slice(-60).reverse();

  return (
    <>
      {best.length > 0 && <Opening state={state} best={best} all={drawer} now={now} />}
      <Dive state={state} now={now} />
      {auctions.length > 0 && <Room state={state} auctions={auctions} />}
      <div className="home">
        {sets.length > 0 && (
          <section>
            <header className="head"><h2>Collections</h2><Link to="/collections">All of them</Link></header>
            <div className="covers">{sets.map((collection) => <Cover key={collection.address} state={state} collection={collection} now={now} />)}</div>
          </section>
        )}
        {crowd && <Crowd state={state} edition={crowd} now={now} />}
        {fresh.length > 0 && (
          <section>
            <header className="head"><h2>Just listed</h2><Link to="/explore">Everything for sale</Link></header>
            <div className="grid">{fresh.map((piece) => <PieceCard key={piece.key} state={state} piece={piece} now={now} spot="fresh" />)}</div>
          </section>
        )}
        {soon.length > 0 && (
          <section>
            <header className="head"><h2>Opening soon</h2><Link to="/explore?show=soon">All of it</Link></header>
            <div className="soons">{soon.map((item) => <Soon key={item.key} state={state} item={item} now={now} />)}</div>
          </section>
        )}
        {sales.length > 0 && (
          <section>
            <header className="head"><h2>Latest sales</h2><Link to="/activity">All activity</Link></header>
            <History state={state} happenings={sales} withPiece most={6} />
          </section>
        )}
        <section className="invite wall" style={wallOf(["#ffe9a9", "#f4c654"])}>
          <div>
            <h2>This place is free</h2>
            <p>Hang your own work here. The picture itself is written to the chain, not a link to it, so it stays when websites do not.</p>
            <Link to="/create" className="button main">Create something</Link>
          </div>
          <Drop onFile={(file) => { dropped.set(file); go("/create"); }} />
        </section>
      </div>
    </>
  );
}

/** Butterflies that can be bought right now, other ones every day. */
function pickBest(state: State, drawer: Piece[], now: number): Piece[] {
  const today = Math.floor(now / DAY);
  const luck = (p: Piece) => Math.imul(Number(p.id) * 7919 + today * 104_729, 2_654_435_761) >>> 0;
  return drawer
    .filter((p) => askOf(state, p, now) !== undefined)
    .sort((a, b) => luck(a) - luck(b))
    .slice(0, 5);
}

/** A collection to leaf through: the pointer goes over its pieces from left to right. */
function Cover({ state, collection, now }: { state: State; collection: Collection; now: number }) {
  const facts = summarize(state, collection, now);
  const pieces = useMemo(() => inOrder(itemsIn(collection)).slice(0, 24), [collection, collection.pieces.size, collection.editions.size]);
  const [at, setAt] = useState<number>();
  const piece = at === undefined ? faceOf(collection)! : pieces[at]!;
  const card = useCard(state, piece);
  const open = (item: Item) => priceOf(state, item, now) !== undefined;

  const seek = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType !== "mouse") return;
    const box = event.currentTarget.getBoundingClientRect();
    setAt(Math.min(pieces.length - 1, Math.max(0, Math.floor(((event.clientX - box.x) / box.width) * pieces.length))));
  };
  const load = () => {
    for (const one of pieces) if (quickCard(state, one).medium) new Image().src = quickCard(state, one).medium!;
  };

  return (
    <article className="cover" style={wallOf(card.wall)}>
      <Link to={at === undefined ? pathOf(collection) : itemPath(state, piece)} className="cover-top" aria-label={at === undefined ? collection.name : card.name} onPointerEnter={load} onPointerMove={seek} onPointerLeave={() => setAt(undefined)} onClick={() => at !== undefined && takeOff(`cover|${piece.key}`)}>
        <Flying spot="cover" pieceKey={piece.key}><div className={card.portrait && !card.portrait.near ? "cover-picture open" : "cover-picture"}><Art key={piece.key} card={card} size="large" eager={at !== undefined} /></div></Flying>
        <span className="cover-tag"><b>{card.name}</b><Standing state={state} item={piece} now={now} /></span>
        <span className="cover-pages" aria-hidden>{pieces.map((p, i) => <i key={p.key} className={`${i === at ? "at" : ""} ${open(p) ? "" : "gone"}`} />)}</span>
      </Link>
      <div className="cover-words">
        <h3><Link to={pathOf(collection)}>{collection.name || "Unnamed"}</Link></h3>
        <dl>
          <div><dt>Floor</dt><dd>{facts.floor === undefined ? "None" : <Price value={facts.floor} />}</dd></div>
          <div><dt>For sale</dt><dd>{facts.listed} of {facts.size}</dd></div>
          {facts.volume > 0n && <div><dt>Traded</dt><dd><Price value={facts.volume} /></dd></div>}
        </dl>
      </div>
    </article>
  );
}
