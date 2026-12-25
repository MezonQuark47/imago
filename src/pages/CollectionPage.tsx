import { useEffect, useMemo, useRef, useState } from "react";
import { explorer } from "../chain/config.ts";
import { canLive } from "../butterfly/stage.ts";
import { useWallet } from "../chain/wallet.ts";
import { faceOf, houseOf, quickCard, useArrivals, useCard } from "../market/cards.ts";
import { put } from "../market/cart.ts";
import { dyeOf } from "../market/colors.ts";
import { findCollection, pathOf } from "../market/paths.ts";
import { DAY, floorAt, floorSteps, growth, offersFor, type Sort, sortPieces, type Summary, summarize } from "../market/queries.ts";
import { type Collection, liveListing, type Piece, type State } from "../market/state.ts";
import { useMarket } from "../market/store.ts";
import { Alive } from "../ui/Alive.tsx";
import { type Order, ORDERS, WALLS } from "../ui/arrange.ts";
import { Art, Button, Empty, Icon, Price, Roll, useNow, Who, wallOf } from "../ui/bits.tsx";
import { SalesChart } from "../ui/Charts.tsx";
import { Choice, Tabs } from "../ui/fields.tsx";
import { Chips, Colors, FilterGroup, Pick, PriceRange, toggled } from "../ui/Filters.tsx";
import { Grid } from "../ui/Grid.tsx";
import { History } from "../ui/History.tsx";
import { Menu } from "../ui/Menu.tsx";
import { OfferForm, OfferList } from "../ui/Offers.tsx";
import { Owners } from "../ui/Owners.tsx";
import { panel } from "../ui/panels.ts";
import { PieceCard } from "../ui/PieceCard.tsx";
import { useQuery } from "../ui/router.tsx";
import { Swarm } from "../ui/Swarm.tsx";
import { CopyLink, Grew, Namesake, Ours } from "../ui/Tools.tsx";
import { coins, many, short } from "../ui/words.ts";
import { count, inRange, NotThere, pricesOf, rangeName, SORTS } from "./Explore.tsx";
import { Waiting } from "./Waiting.tsx";

type Tab = "pieces" | "offers" | "owners" | "activity";
const OURS = new Set(["tab", "sort", "sale", "from", "to", "swarm", "order"]);
const BOX = { top: 84, bottom: 46, side: 44 };

export function CollectionPage({ slug }: { slug: string }) {
  const { state, phase } = useMarket();
  const collection = findCollection(state, slug);
  if (collection) return <Inside key={collection.address} state={state} collection={collection} />;
  return phase === "ready" ? <NotThere title="There is no such collection" /> : <Waiting />;
}

function Inside({ state, collection }: { state: State; collection: Collection }) {
  const now = useNow();
  const [query, change] = useQuery();
  const tab = (query.get("tab") ?? "pieces") as Tab;
  const facts = summarize(state, collection, now);
  const offers = offersFor(state, collection.address, undefined, now);
  const name = collection.name || short(collection.address);

  useEffect(() => {
    document.title = `${name}, Imago`;
  }, [name]);

  return (
    <>
      <Head state={state} collection={collection} name={name} facts={facts} now={now} />
      <div className="page under-wall">
        <Tabs label="What to show" options={[["pieces", "Pieces", collection.pieces.size], ["offers", "Offers", offers.length], ["owners", "Owners", facts.owners], ["activity", "Activity"]] as const} value={tab} onChange={(next) => change({ tab: next === "pieces" ? undefined : next })} />
        {tab === "pieces" ? <Pieces state={state} collection={collection} />
          : tab === "offers" ? <Offers state={state} collection={collection} facts={facts} />
          : tab === "owners" ? <Owners state={state} collection={collection} />
          : <Activity state={state} collection={collection} floor={facts.floor} now={now} />}
      </div>
    </>
  );
}

function Head({ state, collection, name, facts, now }: { state: State; collection: Collection; name: string; facts: Summary; now: number }) {
  const face = faceOf(collection);
  const change = useMemo(() => trend(state, collection, facts.floor, now), [state, state.happenings.length, collection, facts.floor, now]);
  return (
    <header className="set-head wall" style={face ? wallOf(quickCard(state, face).wall) : undefined}>
      <div className="set-words">
        <h1>{name}{houseOf(collection) && <Ours />}</h1>
        <Namesake state={state} collection={collection} />
        {collection.about && <p>{collection.about}</p>}
        <div className="by">
          {collection.artist && <span>By <Who address={collection.artist} /></span>}
          <a href={explorer("address", collection.address)} target="_blank" rel="noreferrer">Contract <Icon name="out" /></a>
          <CopyLink to={pathOf(collection)} />
        </div>
        <dl className="stats">
          <div><dt>Floor</dt><dd>{facts.floor === undefined ? "None" : <Price value={facts.floor} />} {change.floor !== undefined && change.floor !== 0 && <small data-tip="Against 7 days ago"><Grew by={change.floor} /></small>}</dd></div>
          <div><dt>Best offer</dt><dd>{facts.bestOffer ? <Price value={facts.bestOffer.amount} /> : "None"}</dd></div>
          <div><dt>Traded in 7 days</dt><dd><Price value={change.week} /> {change.traded !== undefined && <small data-tip="Against the 7 days before"><Grew by={change.traded} /></small>}</dd></div>
          <div><dt>For sale</dt><dd>{facts.listed} of {collection.pieces.size}</dd></div>
          <div><dt>Owners</dt><dd>{facts.owners}</dd></div>
        </dl>
      </div>
      {face && <Face state={state} piece={face} />}
    </header>
  );
}

/** This week against the one before. */
function trend(state: State, collection: Collection, floor: bigint | undefined, now: number) {
  const between = (a: number, b: number) => collection.sales.filter((s) => s.time > now - a * DAY && s.time <= now - b * DAY).reduce((sum, s) => sum + s.price, 0n);
  const [week, before] = [between(7, 0), between(14, 7)];
  return { week, traded: growth(before, week), floor: growth(floorAt(floorSteps(state, collection, now), now - 7 * DAY), floor) };
}

function Face({ state, piece }: { state: State; piece: Piece }) {
  const card = useCard(state, piece);
  const spot = useRef<HTMLDivElement>(null);
  const { portrait } = card;
  if (portrait && !portrait.near && canLive()) return <><div ref={spot} className="set-spot" /><Alive portrait={portrait} spot={spot} entrance="unfold" /></>;
  return <div ref={spot} className="set-spot framed">{portrait ? <Alive portrait={portrait} spot={spot} entrance="wake" /> : <Art card={card} size="large" eager />}</div>;
}

function Pieces({ state, collection }: { state: State; collection: Collection }) {
  const { version } = useMarket();
  const arrivals = useArrivals();
  const now = useNow();
  const me = useWallet().address;
  const [query, change] = useQuery();
  const sort = (query.get("sort") ?? "cheap") as Sort;
  const order = (query.get("order") ?? "number") as Order;
  const [from, to] = [query.get("from") ?? undefined, query.get("to") ?? undefined];
  const onlySale = query.has("sale");
  const flies = houseOf(collection)?.folder === "kaleidoscope";
  const swarm = flies && query.has("swarm");
  const chosen = [...new Set(query.keys())].filter((key) => !OURS.has(key)).map((key) => [key, query.getAll(key)] as const);
  const wanted = JSON.stringify([chosen, onlySale, from, to]);

  const all = useMemo(() => [...collection.pieces.values()].map((piece) => ({ piece, traits: new Map(quickCard(state, piece).traits.map((t) => [t.name, t.value])) })), [state, version, arrivals, collection]);
  const { pieces, groups, prices, allPrices } = useMemo(() => {
    const priced = inRange(state, now, from, to);
    const offered = all.filter(({ piece }) => !onlySale || liveListing(state, piece, now) || piece.auction);
    const some = offered.filter(({ piece }) => priced(piece));
    const fit = (traits: Map<string, string>, except?: string) => chosen.every(([key, values]) => key === except || values.includes(traits.get(key) ?? ""));
    const names = [...new Set(all.flatMap(({ traits }) => [...traits.keys()]))].slice(0, 8);
    return {
      pieces: sortPieces(state, some.filter(({ traits }) => fit(traits)).map((x) => x.piece), sort, now),
      prices: pricesOf(state, offered.filter(({ traits }) => fit(traits)).map((x) => x.piece), now),
      allPrices: pricesOf(state, all.map((x) => x.piece), now),
      groups: names.map((name) => {
        const counts = count(some.filter(({ traits }) => fit(traits, name)), ({ traits }) => traits.get(name));
        const values = [...count(all, ({ traits }) => traits.get(name))].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 24);
        return { name, options: values.map(([value]) => ({ key: value, name: value, count: counts.get(value) ?? 0 })) };
      }),
    };
  }, [all, wanted, sort, now]);

  const sweepable = sortPieces(state, pieces.filter((p) => liveListing(state, p, now) && p.owner !== me), "cheap", now);
  const clear = () => change(Object.fromEntries([...chosen.map(([key]) => key), "sale", "from", "to"].map((key) => [key, undefined])));
  const chips = [
    ...chosen.flatMap(([key, values]) => values.map((value) => ({ name: value, onRemove: () => change({ [key]: toggled(values, value) }) }))),
    ...(from || to ? [{ name: rangeName(from, to), onRemove: () => change({ from: undefined, to: undefined }) }] : []),
  ];
  const none = <Empty title="No piece fits all of that"><Button onClick={clear}>Clear all filters</Button></Empty>;

  return (
    <div className="browse">
      <aside className="filters">
        <label className="switch"><input type="checkbox" checked={onlySale} onChange={() => change({ sale: onlySale ? undefined : "yes" })} /><span /> Only what is for sale</label>
        <FilterGroup title="Price"><PriceRange all={allPrices} prices={prices} from={from} to={to} onChange={(next) => change({ from: undefined, to: undefined, ...next })} /></FilterGroup>
        {groups.map(({ name, options }) => {
          const List = options.every(({ key }) => dyeOf(key)) ? Colors : Pick;
          return <FilterGroup key={name} title={name}><List options={options} chosen={query.getAll(name)} onChange={(next) => change({ [name]: next })} /></FilterGroup>;
        })}
      </aside>
      <div>
        <h2 className="unseen">Pieces</h2>
        <div className="tools">
          <p><Roll text={String(pieces.length)} /> {pieces.length === 1 ? "piece" : "pieces"}</p>
          <Chips chips={chips} onClear={clear} />
          {sweepable.length > 1 && <Sweep pieces={sweepable} />}
          {flies && <Choice label="How to look at them" options={[["grid", "Grid"], ["swarm", "Swarm"]] as const} value={swarm ? "swarm" : "grid"} onChange={(next) => change({ swarm: next === "swarm" ? "yes" : undefined })} />}
          {!swarm && <Menu label="Order" options={SORTS} value={sort} onChange={(next) => change({ sort: next })} />}
        </div>
        {swarm ? (
          <div className="swarm-box wall" style={wallOf(WALLS[order] ?? quickCard(state, faceOf(collection)!).wall)}>
            <Swarm state={state} pieces={pieces} order={order} now={now} spot="swarm" room={BOX} labels={order === "number"}>
              <div className="swarm-order"><span>Sorted by</span><Choice label="Sorted by" options={ORDERS} value={order} onChange={(next) => change({ order: next === "number" ? undefined : next })} /></div>
              {pieces.length === 0 && none}
            </Swarm>
          </div>
        ) : pieces.length > 0 ? (
          <Grid pieces={pieces} dense>{(piece, i) => <PieceCard state={state} piece={piece} now={now} spot="set" hideSet eager={i < 6} />}</Grid>
        ) : none}
      </div>
    </div>
  );
}

/** Takes the cheapest few into the cart with one move. */
function Sweep({ pieces }: { pieces: Piece[] }) {
  const most = Math.min(pieces.length, 12);
  const [wanted, setWanted] = useState(0);
  const n = Math.min(wanted, most);
  const sum = pieces.slice(0, n).reduce((total, p) => total + p.listing!.price, 0n);
  return (
    <div className="sweep">
      <label>
        <span>{n ? `The ${n} cheapest` : "Pick the cheapest"}</span>
        <input type="range" min={0} max={most} value={n} style={{ "--part": n / most } as object} onChange={(event) => setWanted(Number(event.target.value))} />
      </label>
      {n > 0 && <Button look="main" className="small" onClick={() => { put(pieces.slice(0, n).map((p) => p.key)); setWanted(0); panel.set("cart"); }}>Into the cart, {coins(sum)} AGLS</Button>}
    </div>
  );
}

function Offers({ state, collection, facts }: { state: State; collection: Collection; facts: Summary }) {
  const now = useNow();
  const me = useWallet().address;
  const [offering, setOffering] = useState(false);
  const offers = offersFor(state, collection.address, undefined, now);
  const earlier = offers.find((o) => o.maker === me);
  const pieces = [...collection.pieces.values()];
  const mine = pieces.filter((p) => p.owner === me && !p.auction);
  const [cheapest] = sortPieces(state, pieces.filter((p) => p.owner !== me && liveListing(state, p, now)), "cheap", now);
  const open = () => (me ? setOffering(true) : panel.set("wallet"));
  return (
    <div className="two">
      <section>
        <h2>For any piece</h2>
        {offers.length > 0 ? <OfferList offers={offers} collection={collection} onChange={open} /> : <p className="quiet">Nobody has made one yet.</p>}
        {offers.length > 0 && mine.length > 0 && <p className="note">You own {many(mine.length, "piece")} of this collection. Open one of them to accept an offer with it.</p>}
      </section>
      <section className="boxed">
        {offering ? <OfferForm collection={collection} best={facts.bestOffer?.amount} floor={facts.floor} price={cheapest && liveListing(state, cheapest, now)?.price} earlier={earlier} onDone={() => setOffering(false)} /> : (
          <>
            <p>Name a price for any piece of {collection.name || "this collection"}. Whoever wants to sell at that price can take it.</p>
            <Button look="main" onClick={open}>{earlier ? "Change your offer" : "Offer for any piece"}</Button>
          </>
        )}
      </section>
    </div>
  );
}

function Activity({ state, collection, floor, now }: { state: State; collection: Collection; floor?: bigint; now: number }) {
  const [shown, setShown] = useState(30);
  const news = useMemo(() => state.happenings.filter((h) => h.collection === collection.address && h.kind !== "mint").reverse(), [state, state.happenings.length, collection]);
  return (
    <>
      <SalesChart state={state} collection={collection} floor={floor} now={now} />
      <History state={state} happenings={news.slice(0, shown)} withPiece />
      {news.length > shown && <Button onClick={() => setShown(shown + 60)}>Show older</Button>}
    </>
  );
}
