import { startTransition, useEffect, useMemo, useRef, useState } from "react";
import { explorer } from "../chain/config.ts";
import { useWallet } from "../chain/wallet.ts";
import { buy, collect } from "../market/actions.ts";
import { type Card, houseOf, nameEdition, namePiece, quickCard, useCard } from "../market/cards.ts";
import { findCollection, itemPath, pathOf } from "../market/paths.ts";
import { askOf, freshOf, inOrder, itemsIn, sizeOf, sortItems } from "../market/queries.ts";
import { type Collection, isEdition, isOpen, type Item, type State, topBid } from "../market/state.ts";
import { useMarket } from "../market/store.ts";
import { SOURCE } from "../site.ts";
import { Art, Button, Countdown, Icon, Price, useBusy, useNow, Who, wallOf } from "../ui/bits.tsx";
import { PriceLine } from "../ui/Charts.tsx";
import { Collect } from "../ui/Collect.tsx";
import { Copies } from "../ui/Copies.tsx";
import { changeCourse } from "../ui/flight.tsx";
import { History } from "../ui/History.tsx";
import { panel } from "../ui/panels.ts";
import { PieceCard } from "../ui/PieceCard.tsx";
import { Link, urlOf, usePlace } from "../ui/router.tsx";
import { Left } from "../ui/Standing.tsx";
import { CopyLink, Namesake, Ours, Save } from "../ui/Tools.tsx";
import { Trade } from "../ui/Trade.tsx";
import { day, many, percent, short } from "../ui/words.ts";
import { NotThere } from "./Explore.tsx";
import { Picture } from "./Picture.tsx";
import { Waiting } from "./Waiting.tsx";

export function ItemPage({ slug, id }: { slug: string; id: string }) {
  const { state, phase } = useMarket();
  const collection = findCollection(state, slug);
  const item = collection && state.item(collection.address, id);
  if (collection && item) return <Shown state={state} collection={collection} item={item} />;
  return phase === "ready" ? <NotThere title="There is no such piece" /> : <Waiting />;
}

/** The arrow keys walk through the set, or through the copies of one work. */
function useWalk(state: State, collection: Collection, item: Item) {
  const { version } = useMarket();
  const { go } = usePlace();
  const all = useMemo(() => inOrder<Item>((!isEdition(item) && item.edition?.copies) || itemsIn(collection)), [collection, item, version]);
  const at = all.indexOf(item);
  const step = (by: 1 | -1) => {
    const next = all[(at + by + all.length) % all.length]!;
    startTransition(() => {
      changeCourse(next.key);
      go(itemPath(state, next), { replace: true, quiet: true });
    });
  };
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (all.length < 2 || (event.target as HTMLElement).matches("input, textarea") || document.querySelector("dialog[open]")) return;
      if (event.key === "ArrowRight") step(1);
      if (event.key === "ArrowLeft") step(-1);
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  });
  return { step, place: all.length > 1 ? `${at + 1} of ${all.length}` : undefined };
}

function Shown({ state, collection, item }: { state: State; collection: Collection; item: Item }) {
  const card = useCard(state, item);
  const { step, place } = useWalk(state, collection, item);
  const several = isEdition(item);
  const ids = new Set(several ? [item.id, ...item.copies.map((copy) => copy.id)] : [item.id]);
  const news = state.happenings.filter((h) => h.collection === item.collection && ids.has(h.id ?? "") && h.kind !== "withdraw").reverse();
  const now = useNow();
  const side = useRef<HTMLElement>(null);

  useEffect(() => {
    document.title = `${card.name}, Imago`;
  }, [card.name]);

  return (
    <div className="item">
      <div className="item-stage wall" style={wallOf(card.wall)}>
        <Picture state={state} card={card} piece={item} now={now} />
        <aside ref={side} className="item-side">
          <div className="item-top">
            <p className="crumb"><Link to={pathOf(collection)}>{collection.name || short(collection.address)}</Link>{houseOf(collection) && <Ours />}</p>
            <Save pieceKey={item.key} />
            <CopyLink to={itemPath(state, item)} />
          </div>
          <h1>{card.name}</h1>
          <Belongs state={state} collection={collection} item={item} now={now} />
          <Namesake state={state} collection={collection} />
          {several ? <Collect key={item.key} state={state} collection={collection} thing={nameEdition(state, item)} />
            : <Trade key={item.key} state={state} collection={collection} piece={item} thing={namePiece(state, item)} />}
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
          <Facts state={state} collection={collection} item={item} />
        </section>
        <section>
          <h2>Its story so far</h2>
          {!several && <PriceLine piece={item} now={now} />}
          <History key={item.key} state={state} happenings={news} numbered={several} most={14} older />
        </section>
      </div>
      {several && <Copies state={state} edition={item} now={now} />}
      <More state={state} collection={collection} item={item} now={now} />
      <Reminder state={state} collection={collection} card={card} item={item} now={now} side={side} />
    </div>
  );
}

/** Whose it is, or whose work it is if there are several copies. */
function Belongs({ state, collection, item, now }: { state: State; collection: Collection; item: Item; now: number }) {
  const me = useWallet().address;
  if (isEdition(item)) return <p className="owner">By <Who address={collection.artist!} me={me} /></p>;
  const { owner, edition, number } = item;
  const total = edition && (edition.limit ?? (edition.closesAt! <= now ? edition.copies.length : undefined));
  return (
    <p className="owner">
      Owned by <Who address={owner} me={me} />
      {edition && <span className="copy-no">Copy {number}{total && ` of ${total}`}. <Link to={itemPath(state, edition)}>See all of them</Link></span>}
    </p>
  );
}

/** Comes down as soon as the card with the price is out of sight. */
function Reminder({ state, collection, card, item, now, side }: { state: State; collection: Collection; card: Card; item: Item; now: number; side: React.RefObject<HTMLElement | null> }) {
  const me = useWallet().address;
  const [gone, setGone] = useState(false);
  const [busy, run] = useBusy();
  const several = isEdition(item);
  const price = several ? freshOf(item, now) : askOf(state, item, now, me);
  const auction = !several && isOpen(item.auction, now) ? item.auction : undefined;

  useEffect(() => {
    const seen = new IntersectionObserver(([entry]) => setGone(!entry!.isIntersecting));
    seen.observe(side.current!);
    return () => seen.disconnect();
  }, []);

  if ((several ? collection.artist : item.owner) === me || (price === undefined && !auction)) return null;
  const up = () => window.scrollTo({ top: 0, behavior: "smooth" });
  const take = () => (several ? collect(nameEdition(state, item), 1) : buy([namePiece(state, item)]));
  return (
    <div className={gone ? "reminder on" : "reminder"} inert={!gone} style={wallOf(card.wall)}>
      <Art card={card} />
      <b>{card.name}</b>
      {several && <span><Left edition={item} now={now} /></span>}
      {auction?.endsAt && <Countdown endsAt={auction.endsAt} />}
      <Price value={price ?? topBid(auction!)?.amount ?? auction!.reserve} />
      {price !== undefined ? <Button look="main" className="small" busy={busy} onClick={() => (me ? run(take) : panel.set("wallet"))}>{several ? "Collect it" : "Buy now"}</Button>
        : <Button look="main" className="small" onClick={up}>Place a bid</Button>}
    </div>
  );
}

function Traits({ state, collection, card, now }: { state: State; collection: Collection; card: Card; now: number }) {
  const { version } = useMarket();
  const rows = useMemo(() => {
    const all = itemsIn(collection).map((item) => ({ traits: quickCard(state, item).traits, price: askOf(state, item, now) }));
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

function Facts({ state, collection, item }: { state: State; collection: Collection; item: Item }) {
  const report = new URLSearchParams({ title: `Something is wrong with ${collection.name || "a piece"}, no. ${item.id}`, body: `${urlOf(itemPath(state, item))}\n\nWhat is wrong with it?\n` });
  const kept = item.work ? (item.work.file.length > 0 ? "Whole, on the chain" : "At a link given by the artist") : collection.folder ? "In a folder on the web" : "Wherever its contract says";
  return (
    <dl className="facts">
      <div><dt>Contract</dt><dd><a href={explorer("address", collection.address)} target="_blank" rel="noreferrer">{short(collection.address)} <Icon name="out" /></a></dd></div>
      {isEdition(item) ? <div><dt>Copies</dt><dd>{item.limit ? `${item.limit}, and never more` : `As many as are collected until ${day(item.closesAt!)}`}</dd></div> : <div><dt>Number</dt><dd>{item.id}</dd></div>}
      <div><dt>Picture</dt><dd>{kept}</dd></div>
      {collection.artist && <div><dt>Artist</dt><dd><Who address={collection.artist} /></dd></div>}
      {collection.royalty > 0 && <div><dt>Artist's share</dt><dd>{collection.royalty / 100}% of every sale</dd></div>}
      <div><dt>Something wrong with it?</dt><dd><a href={`${SOURCE}/issues/new?${report}`} target="_blank" rel="noreferrer">Report it <Icon name="out" /></a></dd></div>
    </dl>
  );
}

function More({ state, collection, item, now }: { state: State; collection: Collection; item: Item; now: number }) {
  const same = (!isEdition(item) && item.edition) || item;
  const others = sortItems(state, itemsIn(collection).filter((other) => other !== same), "cheap", now).slice(0, 4);
  if (others.length === 0) return null;
  return (
    <section className="page more">
      <header className="head"><h2>More from {collection.name || "this collection"}</h2><Link to={pathOf(collection)}>All {many(sizeOf(collection), "piece")}</Link></header>
      <div className="grid">{others.map((p) => <PieceCard key={p.key} state={state} piece={p} now={now} spot="more" hideSet />)}</div>
    </section>
  );
}
