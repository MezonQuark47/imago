import { type PointerEvent, useEffect, useMemo, useState } from "react";
import { faceOf, houseOf, quickCard, useCard } from "../market/cards.ts";
import { pathOf, piecePath } from "../market/paths.ts";
import { isHidden } from "../market/hidden.ts";
import { DAY, openAuctions, shownCollections, shownPieces, sortPieces, summarize } from "../market/queries.ts";
import { type Collection, liveListing, type Piece, type State } from "../market/state.ts";
import { useMarket } from "../market/store.ts";
import { Art, Price, useNow, wallOf } from "../ui/bits.tsx";
import { Drop, dropped } from "../ui/Drop.tsx";
import { Flying, takeOff } from "../ui/flight.tsx";
import { History } from "../ui/History.tsx";
import { PieceCard } from "../ui/PieceCard.tsx";
import { Link, usePlace } from "../ui/router.tsx";
import { Dive } from "./Dive.tsx";
import { Opening } from "./Opening.tsx";
import { Room } from "./Room.tsx";
import { Waiting } from "./Waiting.tsx";

export function Home() {
  const { state, waiting, version } = useMarket();
  const now = useNow();
  const { go } = usePlace();
  useEffect(() => {
    document.title = "Imago, a market for art on Quip";
  }, []);
  const drawer = useMemo(() => shownPieces(state).filter((p) => houseOf(state.collections.get(p.collection))?.folder === "kaleidoscope").sort((a, b) => Number(a.id) - Number(b.id)), [state, version]);
  const best = useMemo(() => pickBest(state, drawer, now), [state, drawer, now]);
  if (waiting) return <Waiting />;

  const auctions = openAuctions(state, now).slice(0, 5);
  const fresh = sortPieces(state, shownPieces(state).filter((p) => liveListing(state, p, now)), "recent", now).slice(0, 8);
  const sets = shownCollections(state).filter((c) => c.pieces.size > 2).sort((a, b) => Number(b.volume - a.volume)).slice(0, 5);
  const sales = state.happenings.filter((h) => h.kind === "sale" && !isHidden(h)).slice(-6).reverse();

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
        {fresh.length > 0 && (
          <section>
            <header className="head"><h2>Just listed</h2><Link to="/explore">Everything for sale</Link></header>
            <div className="grid">{fresh.map((piece) => <PieceCard key={piece.key} state={state} piece={piece} now={now} spot="fresh" />)}</div>
          </section>
        )}
        {sales.length > 0 && (
          <section>
            <header className="head"><h2>Latest sales</h2><Link to="/activity">All activity</Link></header>
            <History state={state} happenings={sales} withPiece />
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
    .filter((p) => liveListing(state, p, now))
    .sort((a, b) => luck(a) - luck(b))
    .slice(0, 5);
}

/** A collection to leaf through: the pointer goes over its pieces from left to right. */
function Cover({ state, collection, now }: { state: State; collection: Collection; now: number }) {
  const facts = summarize(state, collection, now);
  const pieces = useMemo(() => [...collection.pieces.values()].sort((a, b) => Number(a.id) - Number(b.id)).slice(0, 24), [collection, collection.pieces.size]);
  const [at, setAt] = useState<number>();
  const piece = at === undefined ? faceOf(collection)! : pieces[at]!;
  const card = useCard(state, piece);
  const listing = liveListing(state, piece, now);

  const seek = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType !== "mouse") return;
    const box = event.currentTarget.getBoundingClientRect();
    setAt(Math.min(pieces.length - 1, Math.max(0, Math.floor(((event.clientX - box.x) / box.width) * pieces.length))));
  };
  const open = () => {
    for (const one of pieces) if (quickCard(state, one).medium) new Image().src = quickCard(state, one).medium!;
  };

  return (
    <article className="cover" style={wallOf(card.wall)}>
      <Link to={at === undefined ? pathOf(collection) : piecePath(state, piece)} className="cover-top" aria-label={at === undefined ? collection.name : card.name} onPointerEnter={open} onPointerMove={seek} onPointerLeave={() => setAt(undefined)} onClick={() => at !== undefined && takeOff(`cover|${piece.key}`)}>
        <Flying spot="cover" pieceKey={piece.key}><div className={card.portrait && !card.portrait.near ? "cover-picture open" : "cover-picture"}><Art key={piece.key} card={card} size="large" eager={at !== undefined} /></div></Flying>
        <span className="cover-tag"><b>{card.name}</b>{listing ? <Price value={listing.price} /> : piece.auction ? "In an auction" : "Not for sale"}</span>
        <span className="cover-pages" aria-hidden>{pieces.map((p, i) => <i key={p.key} className={`${i === at ? "at" : ""} ${liveListing(state, p, now) || p.auction ? "" : "gone"}`} />)}</span>
      </Link>
      <div className="cover-words">
        <h3><Link to={pathOf(collection)}>{collection.name || "Unnamed"}</Link></h3>
        <dl>
          <div><dt>Floor</dt><dd>{facts.floor === undefined ? "None" : <Price value={facts.floor} />}</dd></div>
          <div><dt>For sale</dt><dd>{facts.listed} of {collection.pieces.size}</dd></div>
          {facts.volume > 0n && <div><dt>Traded</dt><dd><Price value={facts.volume} /></dd></div>}
        </dl>
      </div>
    </article>
  );
}
