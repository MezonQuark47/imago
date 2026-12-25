import { useEffect, useMemo } from "react";
import { type Address, formatEther } from "viem";
import { useWallet } from "../chain/wallet.ts";
import { quickCard, useArrivals } from "../market/cards.ts";
import { COLORS, wallNamed } from "../market/colors.ts";
import { isHidden } from "../market/hidden.ts";
import { slugOf } from "../market/paths.ts";
import { askOf, comingUp, priceOf, shownCollections, shownItems, sizeOf, type Sort, sortItems } from "../market/queries.ts";
import { useSaved } from "../market/saved.ts";
import { isEdition, isOpen, type Item, type State } from "../market/state.ts";
import { useMarket } from "../market/store.ts";
import { Button, Empty, Roll, useNow, wallOf } from "../ui/bits.tsx";
import { Choice } from "../ui/fields.tsx";
import { Chips, FilterGroup, Pick, PriceRange, toggled } from "../ui/Filters.tsx";
import { Grid } from "../ui/Grid.tsx";
import { Menu } from "../ui/Menu.tsx";
import { PieceCard } from "../ui/PieceCard.tsx";
import { Link, useQuery } from "../ui/router.tsx";
import { Spectrum } from "../ui/Spectrum.tsx";
import { readCoins } from "../ui/words.ts";
import { Waiting } from "./Waiting.tsx";

export const SORTS: readonly (readonly [Sort, string])[] = [
  ["recent", "Newest first"], ["cheap", "Lowest price"], ["dear", "Highest price"], ["ending", "Ending soonest"], ["sold", "Last sold"],
];

const SHOWS = [["sale", "For sale"], ["auctions", "Auctions"], ["soon", "Opening soon"], ["all", "Everything"], ["saved", "Saved"]] as const;
type Show = (typeof SHOWS)[number][0];

function itemsFor(state: State, show: Show, saved: string[], now: number, me?: Address): Item[] {
  // One can also save a single copy, though in all other lists its edition stands for it.
  if (show === "saved") return saved.flatMap((key) => { const item = state.item(...(key.split("/") as [string, string])); return item && !isHidden(item) ? [item] : []; });
  const items = shownItems(state);
  if (show === "soon") return comingUp(state, items, now);
  return items.filter((item) => show === "all" || (!isEdition(item) && isOpen(item.auction, now)) || (show === "sale" && askOf(state, item, now, me) !== undefined));
}

const KINDS = [["one", "Only one"], ["several", "Several copies"]] as const;
const kindOf = (item: Item) => (isEdition(item) ? "several" : "one");

/** Keeps a piece when its price lies between two amounts typed by hand. */
export const inRange = (state: State, now: number, from?: string, to?: string) => {
  const [low, high] = [readCoins(from ?? ""), readCoins(to ?? "")];
  return (piece: Item) => {
    if (low === undefined && high === undefined) return true;
    const price = priceOf(state, piece, now);
    return price !== undefined && (low === undefined || price >= low) && (high === undefined || price <= high);
  };
};

export const pricesOf = (state: State, pieces: Item[], now: number) =>
  pieces.flatMap((p) => {
    const price = priceOf(state, p, now);
    return price === undefined ? [] : [Number(formatEther(price))];
  });

export const rangeName = (from?: string, to?: string) => (from && to ? `${from} to ${to} AGLS` : from ? `From ${from} AGLS` : `Up to ${to} AGLS`);

export function count<T>(things: T[], key: (thing: T) => string | undefined) {
  const counts = new Map<string, number>();
  for (const thing of things) {
    const name = key(thing);
    if (name !== undefined) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return counts;
}

const listed = (words: string[]) => (words.length < 2 ? words.join() : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);

export function Explore() {
  const { state, waiting, version } = useMarket();
  const me = useWallet().address;
  const arrivals = useArrivals();
  const now = useNow();
  const [query, change] = useQuery();
  const saved = useSaved();
  const show = (query.get("show") ?? "sale") as Show;
  const sort = (query.get("sort") ?? (show === "auctions" ? "ending" : "recent")) as Sort;
  const [sets, kinds, colors] = [query.getAll("set"), query.getAll("copies"), query.getAll("color").filter((c) => c in COLORS)];
  const [from, to] = [query.get("from") ?? undefined, query.get("to") ?? undefined];

  useEffect(() => {
    document.title = "Explore, Imago";
  }, []);

  // Each group counts with the other choices in place, so that no filter leads to an empty wall.
  const { pieces, band, counts, copies, all, prices } = useMemo(() => {
    const slugs = new Map([...state.collections.values()].map((c) => [c.address, slugOf(c)]));
    const bySet = (p: Item) => sets.length === 0 || sets.includes(slugs.get(p.collection)!);
    const byKind = (p: Item) => kinds.length === 0 || kinds.includes(kindOf(p));
    const byColor = (p: Item) => colors.length === 0 || colors.includes(quickCard(state, p).color ?? "");
    const byPrice = inRange(state, now, from, to);
    const shown = itemsFor(state, show, saved, now, me);
    const band = shown.filter((p) => bySet(p) && byKind(p) && byPrice(p));
    const fit = band.filter(byColor);
    return {
      band,
      pieces: show === "soon" ? fit : sortItems(state, fit, sort, now),
      counts: count(shown.filter((p) => byKind(p) && byPrice(p) && byColor(p)), (p) => slugs.get(p.collection)),
      copies: count(shown.filter((p) => bySet(p) && byPrice(p) && byColor(p)), kindOf),
      all: pricesOf(state, shown, now),
      prices: pricesOf(state, shown.filter((p) => bySet(p) && byKind(p) && byColor(p)), now),
    };
  }, [state, version, arrivals, show, saved, sort, sets.join(), kinds.join(), colors.join(), from, to, now, me]);

  if (waiting) return <Waiting />;
  const collections = shownCollections(state).map((c) => ({ key: slugOf(c), name: c.name || "Unnamed", count: counts.get(slugOf(c)) ?? 0, size: sizeOf(c) })).sort((a, b) => b.size - a.size);
  const several = [...state.collections.values()].some((c) => c.editions.size > 0);
  const views = SHOWS.filter(([key]) => key === show || (key === "soon" ? comingUp(state, shownItems(state), now).length > 0 : key !== "saved" || saved.length > 0));
  const chips = [
    ...colors.map((color) => ({ name: color, onRemove: () => change({ color: toggled(colors, color) }) })),
    ...(from || to ? [{ name: rangeName(from, to), onRemove: () => change({ from: undefined, to: undefined }) }] : []),
    ...KINDS.filter(([key]) => kinds.includes(key)).map(([key, name]) => ({ name, onRemove: () => change({ copies: toggled(kinds, key) }) })),
    ...collections.filter((c) => sets.includes(c.key)).map((c) => ({ name: c.name, onRemove: () => change({ set: toggled(sets, c.key) }) })),
  ];
  const clear = () => change({ set: undefined, copies: undefined, color: undefined, from: undefined, to: undefined });
  const words = listed(colors.map((c, i) => (i ? c.toLowerCase() : c)));
  const title = words ? `${words} things` : SHOWS.find(([key]) => key === show)?.[1] ?? "For sale";

  return (
    <>
      <header className="explore-top wall" style={wallOf(wallNamed(colors.length === 1 ? colors[0] : undefined))}>
        <div className="explore-line">
          <h1>{title}</h1>
          <Choice label="What to show" options={views} value={show} onChange={(next) => change({ show: next === "sale" ? undefined : next, sort: undefined })} />
        </div>
        {band.length > 0 && <Spectrum state={state} pieces={band} chosen={colors} now={now} onPick={(color) => change({ color: toggled(colors, color) })} />}
      </header>
      <div className="page under-wall">
        <div className="browse">
          <aside className="filters">
            <FilterGroup title="Price"><PriceRange all={all} prices={prices} from={from} to={to} onChange={(next) => change({ from: undefined, to: undefined, ...next })} /></FilterGroup>
            {several && <FilterGroup title="How many there are"><Pick options={KINDS.map(([key, name]) => ({ key, name, count: copies.get(key) ?? 0 }))} chosen={kinds} onChange={(next) => change({ copies: next })} /></FilterGroup>}
            <FilterGroup title="Collection"><Pick options={collections} chosen={sets} onChange={(next) => change({ set: next })} /></FilterGroup>
          </aside>
          <div>
            <h2 className="unseen">Pieces</h2>
            <div className="tools">
              <p><Roll text={String(pieces.length)} /> {pieces.length === 1 ? "piece" : "pieces"}</p>
              <Chips chips={chips} onClear={clear} />
              {show !== "soon" && <Menu label="Order" options={SORTS} value={sort} onChange={(next) => change({ sort: next })} />}
            </div>
            {pieces.length > 0 ? (
              <Grid pieces={pieces} dense>{(piece, i) => <PieceCard state={state} piece={piece} now={now} spot="explore" eager={i < 8} />}</Grid>
            ) : chips.length > 0 ? (
              <Empty title="Nothing fits all of that"><Button onClick={clear}>Clear all filters</Button></Empty>
            ) : show === "saved" ? (
              <Empty title="Nothing saved yet"><p>Press the star on a piece, and it waits for you here.</p><Link to="/explore" className="button main">See what is for sale</Link></Empty>
            ) : (
              <Empty title={show === "auctions" ? "No auction is running" : show === "soon" ? "Nothing is waiting to open" : "Nothing here yet"}><p>{show === "auctions" ? "Own something? Start one from its page." : "Be the first to hang something up."}</p><Link to="/create" className="button main">Create something</Link></Empty>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

export const NotThere = ({ title }: { title: string }) => <Empty title={title}><Link to="/explore" className="button main">See what is for sale</Link></Empty>;
