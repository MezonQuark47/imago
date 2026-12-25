import { startTransition, useEffect, useMemo, useRef, useState } from "react";
import { explorer } from "../chain/config.ts";
import { useWallet } from "../chain/wallet.ts";
import { buy } from "../market/actions.ts";
import { type Card, houseOf, quickCard, useCard } from "../market/cards.ts";
import { findCollection, pathOf, piecePath } from "../market/paths.ts";
import { sortPieces } from "../market/queries.ts";
import { type Collection, liveListing, phaseOf, type Piece, type State, topBid } from "../market/state.ts";
import { useMarket } from "../market/store.ts";
import { SOURCE } from "../site.ts";
import { Art, Button, Countdown, Icon, Price, useBusy, useNow, Who, wallOf } from "../ui/bits.tsx";
import { PriceLine } from "../ui/Charts.tsx";
import { changeCourse } from "../ui/flight.tsx";
import { History } from "../ui/History.tsx";
import { panel } from "../ui/panels.ts";
import { PieceCard } from "../ui/PieceCard.tsx";
import { Link, urlOf, usePlace } from "../ui/router.tsx";
import { CopyLink, Namesake, Ours, Save } from "../ui/Tools.tsx";
import { Trade } from "../ui/Trade.tsx";
import { many, percent, short } from "../ui/words.ts";
import { NotThere } from "./Explore.tsx";
import { Picture } from "./Picture.tsx";
import { Waiting } from "./Waiting.tsx";

export function ItemPage({ slug, id }: { slug: string; id: string }) {
  const { state, phase } = useMarket();
  const collection = findCollection(state, slug);
  const piece = collection?.pieces.get(id);
  if (collection && piece) return <Item state={state} collection={collection} piece={piece} />;
  return phase === "ready" ? <NotThere title="There is no such piece" /> : <Waiting />;
}

/** The arrow keys walk through the set. */
function useWalk(state: State, collection: Collection, piece: Piece) {
  const { go } = usePlace();
  const ids = useMemo(() => [...collection.pieces.keys()].sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : 1)), [collection, collection.pieces.size]);
  const at = ids.indexOf(piece.id);
  const step = (by: 1 | -1) => {
    const next = collection.pieces.get(ids[(at + by + ids.length) % ids.length]!)!;
    startTransition(() => {
      changeCourse(next.key);
      go(piecePath(state, next), { replace: true, quiet: true });
    });
  };
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (ids.length < 2 || (event.target as HTMLElement).matches("input, textarea") || document.querySelector("dialog[open]")) return;
      if (event.key === "ArrowRight") step(1);
      if (event.key === "ArrowLeft") step(-1);
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  });
  return { step, place: ids.length > 1 ? `${at + 1} of ${ids.length}` : undefined };
}

function Item({ state, collection, piece }: { state: State; collection: Collection; piece: Piece }) {
  const card = useCard(state, piece);
  const me = useWallet().address;
  const { step, place } = useWalk(state, collection, piece);
  const news = state.happenings.filter((h) => h.id === piece.id && h.collection === piece.collection && h.kind !== "withdraw").reverse();
  const now = useNow();
  const side = useRef<HTMLElement>(null);

  useEffect(() => {
    document.title = `${card.name}, Imago`;
  }, [card.name]);

  return (
    <div className="item">
      <div className="item-stage wall" style={wallOf(card.wall)}>
        <Picture state={state} card={card} piece={piece} now={now} />
        <aside ref={side} className="item-side">
          <div className="item-top">
            <p className="crumb"><Link to={pathOf(collection)}>{collection.name || short(collection.address)}</Link>{houseOf(collection) && <Ours />}</p>
            <Save pieceKey={piece.key} />
            <CopyLink to={piecePath(state, piece)} />
          </div>
          <h1>{card.name}</h1>
          <p className="owner">Owned by <Who address={piece.owner} me={me} /></p>
          <Namesake state={state} collection={collection} />
          <Trade key={piece.key} state={state} collection={collection} piece={piece} thing={{ piece, name: card.name, image: card.small }} />
        </aside>
        {place && (
          <div className="walk">
            <button type="button" className="icon-button" aria-label="The one before" data-tip="The one before" onClick={() => step(-1)}><Icon name="back" /></button>
            <span>{place}</span>
            <button type="button" className="icon-button" aria-label="The next one" data-tip="The next one" onClick={() => step(1)}><Icon name="next" /></button>
          </div>
        )}
      </div>
      <div className="page two item-below">
        <section>
          {card.about && <p className="about">{card.about}</p>}
          <Traits state={state} collection={collection} card={card} now={now} />
          <Facts state={state} collection={collection} piece={piece} />
        </section>
        <section>
          <h2>Its story so far</h2>
          <PriceLine piece={piece} now={now} />
          <History state={state} happenings={news} />
        </section>
      </div>
      <More state={state} collection={collection} piece={piece} now={now} />
      <Reminder state={state} card={card} piece={piece} now={now} side={side} />
    </div>
  );
}

/** Comes down as soon as the card with the price is out of sight. */
function Reminder({ state, card, piece, now, side }: { state: State; card: Card; piece: Piece; now: number; side: React.RefObject<HTMLElement | null> }) {
  const me = useWallet().address;
  const [gone, setGone] = useState(false);
  const [busy, run] = useBusy();
  const listing = liveListing(state, piece, now);
  const auction = piece.auction && phaseOf(piece.auction, now) !== "over" ? piece.auction : undefined;

  useEffect(() => {
    const seen = new IntersectionObserver(([entry]) => setGone(!entry!.isIntersecting));
    seen.observe(side.current!);
    return () => seen.disconnect();
  }, []);

  if (piece.owner === me || (!listing && !auction)) return null;
  const up = () => window.scrollTo({ top: 0, behavior: "smooth" });
  return (
    <div className={gone ? "reminder on" : "reminder"} inert={!gone} style={wallOf(card.wall)}>
      <Art card={card} />
      <b>{card.name}</b>
      {auction?.endsAt && <Countdown endsAt={auction.endsAt} />}
      <Price value={listing?.price ?? (topBid(auction!)?.amount ?? auction!.reserve)} />
      {listing ? <Button look="main" className="small" busy={busy} onClick={() => (me ? run(() => buy([{ piece, name: card.name, image: card.small }])) : panel.set("wallet"))}>Buy now</Button>
        : <Button look="main" className="small" onClick={up}>Place a bid</Button>}
    </div>
  );
}

function Traits({ state, collection, card, now }: { state: State; collection: Collection; card: Card; now: number }) {
  const { version } = useMarket();
  const rows = useMemo(() => {
    const all = [...collection.pieces.values()].map((piece) => ({ traits: quickCard(state, piece).traits, price: liveListing(state, piece, now)?.price }));
    return card.traits.map(({ name, value }) => {
      const same = all.filter(({ traits }) => traits.some((t) => t.name === name && t.value === value));
      const prices = same.flatMap(({ price }) => (price === undefined ? [] : [price]));
      return { name, value, share: same.length / all.length, floor: prices.length ? prices.reduce((a, b) => (a < b ? a : b)) : undefined };
    });
  }, [state, version, collection, card, now]);
  if (rows.length === 0) return null;
  return (
    <ul className="traits">
      {rows.map(({ name, value, share, floor }) => (
        <li key={name}>
          <Link to={`${pathOf(collection)}?${new URLSearchParams({ [name]: value })}`}>
            <span>{name}</span><strong>{value}</strong>
            <small>{percent(share)} have it</small>
            <small>{floor === undefined ? "None for sale" : <>from <Price value={floor} /></>}</small>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Facts({ state, collection, piece }: { state: State; collection: Collection; piece: Piece }) {
  const report = new URLSearchParams({ title: `Something is wrong with ${collection.name || "a piece"}, no. ${piece.id}`, body: `${urlOf(piecePath(state, piece))}\n\nWhat is wrong with it?\n` });
  const kept = piece.work ? (piece.work.file.length > 0 ? "Whole, on the chain" : "At a link given by the artist") : collection.folder ? "In a folder on the web" : "Wherever its contract says";
  return (
    <dl className="facts">
      <div><dt>Contract</dt><dd><a href={explorer("address", collection.address)} target="_blank" rel="noreferrer">{short(collection.address)} <Icon name="out" /></a></dd></div>
      <div><dt>Number</dt><dd>{piece.id}</dd></div>
      <div><dt>Picture</dt><dd>{kept}</dd></div>
      {collection.artist && <div><dt>Artist</dt><dd><Who address={collection.artist} /></dd></div>}
      {collection.royalty > 0 && <div><dt>Artist's share</dt><dd>{collection.royalty / 100}% of every sale</dd></div>}
      <div><dt>Something wrong with it?</dt><dd><a href={`${SOURCE}/issues/new?${report}`} target="_blank" rel="noreferrer">Report it <Icon name="out" /></a></dd></div>
    </dl>
  );
}

function More({ state, collection, piece, now }: { state: State; collection: Collection; piece: Piece; now: number }) {
  const others = sortPieces(state, [...collection.pieces.values()].filter((p) => p !== piece), "cheap", now).slice(0, 4);
  if (others.length === 0) return null;
  return (
    <section className="page more">
      <header className="head"><h2>More from {collection.name || "this collection"}</h2><Link to={pathOf(collection)}>All {many(collection.pieces.size, "piece")}</Link></header>
      <div className="grid">{others.map((p) => <PieceCard key={p.key} state={state} piece={p} now={now} spot="more" hideSet />)}</div>
    </section>
  );
}
