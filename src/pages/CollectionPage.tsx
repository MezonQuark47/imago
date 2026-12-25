import { useEffect, useMemo, useRef, useState } from "react";
import { explorer } from "../chain/config.ts";
import { canLive } from "../butterfly/stage.ts";
import { useWallet } from "../chain/wallet.ts";
import { faceOf, houseOf, quickCard, useArrivals, useCard } from "../market/cards.ts";
import { put } from "../market/cart.ts";
import { dyeOf } from "../market/colors.ts";
import { findCollection, pathOf } from "../market/paths.ts";
import { askOf, DAY, floorAt, growth, itemsIn, type Sort, sortItems, type Summary, summarize, wideOffers } from "../market/queries.ts";
import { type Collection, isEdition, isOpen, type Item, type Piece, type State } from "../market/state.ts";
import { useMarket } from "../market/store.ts";
import type { Chosen } from "../market/targets.ts";
import { Alive } from "../ui/Alive.tsx";
import { type Order, ORDERS, WALLS } from "../ui/arrange.ts";
import { Art, Button, Empty, Icon, Price, Roll, useNow, Who, wallOf } from "../ui/bits.tsx";
import { SalesChart } from "../ui/Charts.tsx";
import { Choice, Switch, Tabs } from "../ui/fields.tsx";
import { Chips, Colors, FilterGroup, Pick, PriceRange, toggled } from "../ui/Filters.tsx";
import { Grid } from "../ui/Grid.tsx";
import { History } from "../ui/History.tsx";
import { Menu } from "../ui/Menu.tsx";
import { Owners } from "../ui/Owners.tsx";
import { panel } from "../ui/panels.ts";
import { PieceCard } from "../ui/PieceCard.tsx";
import { useQuery } from "../ui/router.tsx";
import { Swarm } from "../ui/Swarm.tsx";
import { CopyLink, Grew, Namesake, Ours } from "../ui/Tools.tsx";
import { TraitTable } from "../ui/TraitTable.tsx";
import { WideOffers } from "../ui/WideOffers.tsx";
import { coins, short } from "../ui/words.ts";
import { count, inRange, NotThere, pricesOf, rangeName, SORTS } from "./Explore.tsx";
import { Waiting } from "./Waiting.tsx";

type Tab = "pieces" | "traits" | "offers" | "owners" | "activity";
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
  const offers = wideOffers(state, collection.address, now);
  const name = collection.name || short(collection.address);
  const chosen: Chosen = [...new Set(query.keys())].filter((key) => !OURS.has(key)).map((key) => [key, query.getAll(key)]);
  const forget = () => Object.fromEntries(chosen.map(([key]) => [key, undefined]));
  const turn = (next: Tab, more: Record<string, string[]> = {}) => change({ ...(next !== "pieces" && forget()), tab: next === "pieces" ? undefined : next, ...more });

  useEffect(() => {
    document.title = `${name}, Imago`;
  }, [name]);

  // Some buttons further down lead to another tab, which should not open somewhere in its middle.
  const below = useRef<HTMLDivElement>(null);
  const before = useRef(tab);
  useEffect(() => {
    if (before.current !== tab && below.current!.getBoundingClientRect().top < 0) below.current!.scrollIntoView();
    before.current = tab;
  }, [tab]);

  return (
    <>
      <Head state={state} collection={collection} name={name} facts={facts} now={now} />
      <div ref={below} className="page under-wall">
        <Tabs label="What to show" options={[["pieces", "Pieces", facts.size], ["traits", "Traits"], ["offers", "Offers", offers.length], ["owners", "Owners", facts.owners], ["activity", "Activity"]] as const} value={tab} onChange={turn} />
        {tab === "pieces" ? <Pieces state={state} collection={collection} chosen={chosen} />
          : tab === "traits" ? <TraitTable state={state} collection={collection} onOffer={(trait, value) => turn("offers", { [trait]: [value] })} />
          : tab === "offers" ? <WideOffers state={state} collection={collection} chosen={chosen} onChoose={change} onTraits={() => turn("traits")} />
          : tab === "owners" ? <Owners state={state} collection={collection} />
          : <Activity state={state} collection={collection} floor={facts.floor} now={now} />}
      </div>
    </>
  );
}

function Head({ state, collection, name, facts, now }: { state: State; collection: Collection; name: string; facts: Summary; now: number }) {
  const face = faceOf(collection);
  const change = useMemo(() => trend(collection, facts.floor, now), [state, state.happenings.length, collection, facts.floor, now]);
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
          <div><dt>For sale</dt><dd>{facts.listed} of {facts.size}</dd></div>
          <div><dt>Owners</dt><dd>{facts.owners}</dd></div>
        </dl>
      </div>
      {face && <Face state={state} piece={face} />}
    </header>
  );
}

/** This week against the one before. */
function trend(collection: Collection, floor: bigint | undefined, now: number) {
  const between = (a: number, b: number) => collection.sales.filter((s) => s.time > now - a * DAY && s.time <= now - b * DAY).reduce((sum, s) => sum + s.price, 0n);
  const [week, before] = [between(7, 0), between(14, 7)];
  return { week, traded: growth(before, week), floor: growth(floorAt(collection.asks, now - 7 * DAY), floor) };
}

function Face({ state, piece }: { state: State; piece: Item }) {
  const card = useCard(state, piece);
  const spot = useRef<HTMLDivElement>(null);
  const { portrait } = card;
  if (portrait && !portrait.near && canLive()) return <><div ref={spot} className="set-spot" /><Alive portrait={portrait} spot={spot} entrance="unfold" /></>;
  return <div ref={spot} className="set-spot framed">{portrait ? <Alive portrait={portrait} spot={spot} entrance="wake" /> : <Art card={card} size="large" eager />}</div>;
}

function Pieces({ state, collection, chosen }: { state: State; collection: Collection; chosen: Chosen }) {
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
  const wanted = JSON.stringify([chosen, onlySale, from, to]);

  const all = useMemo(() => itemsIn(collection).map((piece) => ({ piece, traits: new Map(quickCard(state, piece).traits.map((t) => [t.name, t.value])) })), [state, version, arrivals, collection]);
  const { pieces, groups, prices, allPrices } = useMemo(() => {
    const priced = inRange(state, now, from, to);
    const offered = all.filter(({ piece }) => !onlySale || askOf(state, piece, now, me) !== undefined || (!isEdition(piece) && isOpen(piece.auction, now)));
    const some = offered.filter(({ piece }) => priced(piece));
    const fit = (traits: Map<string, string>, except?: string) => chosen.every(([key, values]) => key === except || values.includes(traits.get(key) ?? ""));
    const names = [...new Set(all.flatMap(({ traits }) => [...traits.keys()]))].slice(0, 8);
    return {
      pieces: sortItems(state, some.filter(({ traits }) => fit(traits)).map((x) => x.piece), sort, now),
      prices: pricesOf(state, offered.filter(({ traits }) => fit(traits)).map((x) => x.piece), now),
      allPrices: pricesOf(state, all.map((x) => x.piece), now),
      groups: names.map((name) => {
        const counts = count(some.filter(({ traits }) => fit(traits, name)), ({ traits }) => traits.get(name));
        const values = [...count(all, ({ traits }) => traits.get(name))].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 24);
        return { name, options: values.map(([value]) => ({ key: value, name: value, count: counts.get(value) ?? 0 })) };
      }),
    };
  }, [all, wanted, sort, now, me]);

  const sweepable = sortItems(state, pieces.filter((p): p is Piece => !isEdition(p) && askOf(state, p, now) !== undefined && p.owner !== me), "cheap", now);
  const clear = () => change(Object.fromEntries([...chosen.map(([key]) => key), "sale", "from", "to"].map((key) => [key, undefined])));
  const chips = [
    ...chosen.flatMap(([key, values]) => values.map((value) => ({ name: value, onRemove: () => change({ [key]: toggled(values, value) }) }))),
    ...(from || to ? [{ name: rangeName(from, to), onRemove: () => change({ from: undefined, to: undefined }) }] : []),
  ];
  const none = <Empty title="No piece fits all of that"><Button onClick={clear}>Clear all filters</Button></Empty>;

  return (
    <div className="browse">
      <aside className="filters">
        <Switch on={onlySale} onChange={(on) => change({ sale: on ? "yes" : undefined })}>Only what is for sale</Switch>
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
          {chosen.length > 0 && pieces.length > 1 && <Button className="small" onClick={() => change({ tab: "offers", sale: undefined, from: undefined, to: undefined })}>Offer for any of these</Button>}
          {sweepable.length > 1 && <Sweep state={state} pieces={sweepable} now={now} />}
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
function Sweep({ state, pieces, now }: { state: State; pieces: Piece[]; now: number }) {
  const most = Math.min(pieces.length, 12);
  const [wanted, setWanted] = useState(0);
  const n = Math.min(wanted, most);
  const sum = pieces.slice(0, n).reduce((total, p) => total + (askOf(state, p, now) ?? 0n), 0n);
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

function Activity({ state, collection, floor, now }: { state: State; collection: Collection; floor?: bigint; now: number }) {
  const news = useMemo(() => state.happenings.filter((h) => h.collection === collection.address && h.kind !== "mint").reverse(), [state, state.happenings.length, collection]);
  return (
    <>
      <SalesChart state={state} collection={collection} floor={floor} now={now} />
      <History state={state} happenings={news} withPiece most={30} older />
    </>
  );
}
