import { useEffect, useMemo, useState } from "react";
import type { Address } from "viem";
import { explorer } from "../chain/config.ts";
import { useWallet } from "../chain/wallet.ts";
import { list, unlist } from "../market/actions.ts";
import { namePiece } from "../market/cards.ts";
import { wallFor } from "../market/colors.ts";
import { newsFor, waits } from "../market/news.ts";
import { itemPath, pathOf } from "../market/paths.ts";
import { allPieces, doubtAbout, floorFor, itemsIn, offersFor, sortItems } from "../market/queries.ts";
import { type Item, listingOf, type Piece, type State } from "../market/state.ts";
import { useMarket } from "../market/store.ts";
import { wordsFor } from "../market/targets.ts";
import { Button, dyeOfPerson, Empty, Flutter, Icon, Price, useBusy, useNow, wallOf } from "../ui/bits.tsx";
import { Choice, isAmount, LASTS, Tabs } from "../ui/fields.tsx";
import { Grid } from "../ui/Grid.tsx";
import { History } from "../ui/History.tsx";
import { NewsList } from "../ui/News.tsx";
import { OfferList } from "../ui/Offers.tsx";
import { PieceCard } from "../ui/PieceCard.tsx";
import { Link, useQuery } from "../ui/router.tsx";
import { PLAN, termsOf } from "../ui/Terms.tsx";
import { CopyLink } from "../ui/Tools.tsx";
import { coins, readCoins, short, tooCheap, typed } from "../ui/words.ts";
import { Waiting } from "./Waiting.tsx";

type Tab = "pieces" | "sale" | "made" | "offers" | "activity";

export function Profile({ address }: { address: Address }) {
  const { state, waiting, version } = useMarket();
  const now = useNow();
  const me = useWallet().address;
  const [query, change] = useQuery();
  const [picked, setPicked] = useState<Set<string>>();
  const mine = address === me;
  const tab = (query.get("show") ?? "pieces") as Tab;

  useEffect(() => {
    document.title = `${mine ? "Your pieces" : short(address)}, Imago`;
  }, [address, mine]);

  const owned = useMemo(() => sortItems(state, allPieces(state).filter((p) => p.owner === address), "recent", now), [state, version, address, now]);
  const works = useMemo(() => sortItems(state, [...state.collections.values()].filter((c) => c.artist === address).flatMap(itemsIn), "recent", now), [state, version, address, now]);
  if (waiting) return <Waiting />;

  const sale = owned.filter((p) => listingOf(state, p, now) || p.auction);
  const offers = [...state.offers.values()].filter((o) => o.maker === address).length;
  const spent = state.sales.filter((s) => s.buyer === address).reduce((sum, s) => sum + s.price, 0n);
  const earned = state.sales.filter((s) => s.seller === address).reduce((sum, s) => sum + s.price, 0n);
  const pieces = tab === "sale" ? sale : owned;
  const pick = (key: string) =>
    setPicked((before) => {
      const next = new Set(before);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  return (
    <>
      <header className="profile-head wall" style={wallOf(wallFor(dyeOfPerson(address)))}>
        <div>
          <h1>{mine ? "Your pieces" : short(address)}</h1>
          <dl className="stats">
            <div><dt>Pieces</dt><dd>{owned.length}</dd></div>
            <div><dt>For sale</dt><dd>{sale.length}</dd></div>
            <div><dt>Bought for</dt><dd><Price value={spent} /></dd></div>
            <div><dt>Sold for</dt><dd><Price value={earned} /></dd></div>
            <div><dt>On the explorer</dt><dd><a href={explorer("address", address)} target="_blank" rel="noreferrer">{short(address)} <Icon name="out" /></a></dd></div>
            <div><dt>This page</dt><dd><CopyLink to={`/u/${address}`} /></dd></div>
          </dl>
        </div>
        <Flutter address={address} />
      </header>
      <div className="page under-wall">
        {mine && <Waits state={state} me={address} now={now} />}
        <h2 className="unseen">Pieces</h2>
        <div className="tools">
          <Tabs label="What to show" options={[["pieces", "All", owned.length], ["sale", "For sale", sale.length], ...(works.length > 0 ? [["made", mine ? "Made by you" : "Made", works.length] as const] : []), ["offers", "Offers", offers], ["activity", "Activity"]] as const} value={tab} onChange={(next) => { setPicked(undefined); change({ show: next === "pieces" ? undefined : next }); }} />
          {mine && (tab === "pieces" || tab === "sale") && owned.length > 0 && <Button look={picked ? "main" : "quiet"} className="small" onClick={() => setPicked(picked ? undefined : new Set())}>{picked ? "Done" : "Sell several"}</Button>}
        </div>
        {tab === "offers" ? <TheirOffers state={state} address={address} mine={mine} now={now} />
          : tab === "activity" ? <History state={state} happenings={state.happenings.filter((h) => h.who === address || h.other === address).reverse()} withPiece most={60} older />
          : tab === "made" ? <Grid<Item> pieces={works}>{(piece, i) => <PieceCard state={state} piece={piece} now={now} spot="made" eager={i < 8} />}</Grid>
          : pieces.length > 0 ? (
            <Grid pieces={pieces}>
              {(piece, i) => <PieceCard state={state} piece={piece} now={now} spot="own" eager={i < 8} picked={picked?.has(piece.key)} onPick={picked && !piece.auction ? () => pick(piece.key) : undefined} />}
            </Grid>
          ) : (
            <Empty title={mine ? "Nothing here yet" : "Nothing to see here"}>
              {mine && <><p>Buy something, or put up a work of your own.</p><p><Link to="/explore" className="button main">See what is for sale</Link> <Link to="/create" className="button quiet">Create</Link></p></>}
            </Empty>
          )}
        {picked && picked.size > 0 && <Bulk state={state} pieces={owned.filter((p) => picked.has(p.key))} now={now} onDone={() => setPicked(undefined)} />}
      </div>
    </>
  );
}

/** Things and coins that only come home when their owner asks for them. */
function Waits({ state, me, now }: { state: State; me: Address; now: number }) {
  const news = newsFor(state, me, now).filter(waits);
  if (news.length === 0) return null;
  return (
    <section className="notices">
      <h2>Waiting for you</h2>
      <NewsList state={state} news={news} since={now} />
    </section>
  );
}

function TheirOffers({ state, address, mine, now }: { state: State; address: Address; mine: boolean; now: number }) {
  const made = [...state.offers.values()].filter((o) => o.maker === address).sort((a, b) => b.since - a.since);
  const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);
  const pieces = mine ? allPieces(state).filter((p) => p.owner === address && !p.auction) : [];
  const got = pieces.map((piece) => ({ piece, offers: offersFor(state, piece.collection, piece.id, now).slice(0, 3) })).filter((x) => x.offers.length > 0);
  return (
    <div className="their-offers">
      {mine && (
        <section>
          <h2>For your pieces</h2>
          {got.length === 0 && <p className="quiet">No offers at the moment.</p>}
          {got.map(({ piece, offers }) => (
            <div key={piece.key} className="got">
              <PieceCard state={state} piece={piece} now={now} spot="offered" />
              <OfferList offers={offers} sell={() => namePiece(state, piece)} />
            </div>
          ))}
        </section>
      )}
      <section>
        <h2>{mine ? "Made by you" : "Offers made"}</h2>
        {made.length === 0 && <p className="quiet">None that are still open.</p>}
        {made.map((offer) => {
          const collection = state.collections.get(offer.collection)!;
          return (
            <div key={offer.offerId} className="made">
              <strong><Link to={offer.id ? itemPath(state, { collection: collection.address, id: offer.id }) : `${pathOf(collection)}?tab=offers`}>{capital(wordsFor(state, offer))}</Link></strong>
              {offer.scope === "some" && <span className="quiet"> in {collection.name}</span>}
              <OfferList offers={[offer]} plain />
            </div>
          );
        })}
      </section>
    </div>
  );
}

/** Several pieces for sale in one transaction, each at its own price. */
function Bulk({ state, pieces, now, onDone }: { state: State; pieces: Piece[]; now: number; onDone: () => void }) {
  const [busy, run] = useBusy();
  const [days, setDays] = useState<number>(30);
  const [entered, setEntered] = useState<Record<string, string>>({});
  const [sure, setSure] = useState(false);
  const enter = (next: Record<string, string>) => {
    setSure(false);
    setEntered(next);
  };
  const amountOf = (p: Piece) => {
    const start = listingOf(state, p, now)?.endPrice ?? floorFor(state, p, now);
    return entered[p.key] ?? (start ? typed(start) : "");
  };
  const things = pieces.map((p) => namePiece(state, p));
  const prices = pieces.map((p) => readCoins(amountOf(p)));
  const listed = things.filter(({ piece }) => listingOf(state, piece, now));
  const doubts = things.flatMap(({ piece, name }, i) => {
    const doubt = prices[i] && doubtAbout(state, piece, prices[i], now);
    return doubt ? [{ key: piece.key, words: `${name}: ${tooCheap(prices[i]!, doubt)}` }] : [];
  });
  const total = prices.reduce<bigint>((sum, p) => sum + (p ?? 0n), 0n);
  const finish = (work: () => Promise<boolean>) => run(async () => { if (await work()) onDone(); });
  return (
    <div className="bulk">
      <ul>
        {things.map(({ piece, name, image }) => (
          <li key={piece.key}>
            <img src={image} alt="" />
            <span>{name}</span>
            <input inputMode="decimal" aria-label={`Price for ${name}`} placeholder="Price" value={amountOf(piece)} onChange={(event) => isAmount(event.target.value) && enter({ ...entered, [piece.key]: event.target.value })} aria-invalid={doubts.some((d) => d.key === piece.key)} />
          </li>
        ))}
      </ul>
      <div>
        <button type="button" className="text-button" onClick={() => enter(Object.fromEntries(pieces.map((p) => { const floor = floorFor(state, p, now); return [p.key, floor ? typed(floor) : ""]; })))}>Set all to floor</button>
        <Choice label="For how long" options={LASTS} value={days} onChange={setDays} />
        {listed.length > 0 && <Button busy={busy} onClick={() => finish(() => unlist(listed))}>Take {listed.length} off sale</Button>}
        <Button look="main" busy={busy} disabled={pieces.length > 40 || prices.some((p) => !p)} onClick={() => (doubts.length > 0 && !sure ? setSure(true) : finish(() => list(things, pieces.map((p) => termsOf({ ...PLAN, amount: amountOf(p), days })!))))}>
          {doubts.length > 0 && sure ? "Yes, for" : `List ${pieces.length === 1 ? "it" : `all ${pieces.length}`} for`} {coins(total)} AGLS
        </Button>
      </div>
      {doubts[0] && <p className="problem">{doubts[0].words} {doubts.length > 1 && `And ${doubts.length - 1} more look too cheap.`}</p>}
    </div>
  );
}
