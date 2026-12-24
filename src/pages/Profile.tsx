import { useEffect, useMemo, useState } from "react";
import type { Address } from "viem";
import { explorer } from "../chain/config.ts";
import { useWallet } from "../chain/wallet.ts";
import { cancelOffer, list, type Named, settleAuction, unlist } from "../market/actions.ts";
import { quickCard } from "../market/cards.ts";
import { wallFor } from "../market/colors.ts";
import { allPieces, offersFor, sortPieces, summarize } from "../market/queries.ts";
import { liveListing, phaseOf, type Piece, type State, topBid } from "../market/state.ts";
import { useMarket } from "../market/store.ts";
import { Button, dyeOfPerson, Empty, Flutter, Icon, Price, useBusy, useNow, wallOf } from "../ui/bits.tsx";
import { Choice, isAmount, LASTS, Tabs, until } from "../ui/fields.tsx";
import { Grid } from "../ui/Grid.tsx";
import { History } from "../ui/History.tsx";
import { OfferList } from "../ui/Offers.tsx";
import { PieceCard } from "../ui/PieceCard.tsx";
import { Link, useQuery } from "../ui/router.tsx";
import { coins, readCoins, short, typed } from "../ui/words.ts";
import { Waiting } from "./Waiting.tsx";

type Tab = "pieces" | "sale" | "offers" | "activity";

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

  const owned = useMemo(() => sortPieces(state, allPieces(state).filter((p) => p.owner === address), "recent", now), [state, version, address, now]);
  if (waiting) return <Waiting />;

  const sale = owned.filter((p) => liveListing(state, p, now) || p.auction);
  const pieces = tab === "sale" ? sale : owned;
  const made = [...state.offers.values()].filter((o) => o.maker === address).length;
  const spent = state.sales.filter((s) => s.buyer === address).reduce((sum, s) => sum + s.price, 0n);
  const earned = state.sales.filter((s) => s.seller === address).reduce((sum, s) => sum + s.price, 0n);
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
          </dl>
        </div>
        <Flutter address={address} />
      </header>
      <div className="page under-wall">
        {mine && <Notices state={state} me={address} now={now} />}
        <div className="tools">
          <Tabs label="What to show" options={[["pieces", "All", owned.length], ["sale", "For sale", sale.length], ["offers", "Offers", made], ["activity", "Activity"]] as const} value={tab} onChange={(next) => { setPicked(undefined); change({ show: next === "pieces" ? undefined : next }); }} />
          {mine && (tab === "pieces" || tab === "sale") && owned.length > 0 && <Button look={picked ? "main" : "quiet"} className="small" onClick={() => setPicked(picked ? undefined : new Set())}>{picked ? "Done" : "Sell several"}</Button>}
        </div>
        {tab === "offers" ? <TheirOffers state={state} address={address} mine={mine} now={now} />
          : tab === "activity" ? <History state={state} happenings={state.happenings.filter((h) => h.who === address || h.other === address).reverse().slice(0, 80)} withPiece />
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

const named = (state: State, piece: Piece): Named => {
  const card = quickCard(state, piece);
  return { piece, name: card.name, image: card.small };
};

const SEEN = "imago/seen";

/** What happened since the last visit, and things that wait for the owner. */
function Notices({ state, me, now }: { state: State; me: Address; now: number }) {
  const [since] = useState(() => {
    const before = Number(localStorage.getItem(SEEN) ?? now - 86_400);
    localStorage.setItem(SEEN, String(now));
    return before;
  });
  const old = [...state.offers.values()].filter((o) => o.maker === me && o.expiry < now);
  const over = allPieces(state).filter((p) => p.auction && phaseOf(p.auction, now) === "over" && (p.auction.seller === me || topBid(p.auction)?.who === me));
  const sold = state.sales.filter((s) => s.seller === me && s.time > since);
  const offered = [...state.offers.values()].filter((o) => !o.any && o.since > since && o.expiry >= now && o.maker !== me && state.piece(o.collection, o.id)?.owner === me);
  if (old.length + over.length + sold.length + offered.length === 0) return null;
  return (
    <section className="notices">
      <h2>While you were away</h2>
      <ul>
        {over.map((piece) => {
          const won = topBid(piece.auction!)?.who === me;
          return (
            <li key={piece.key}>
              <p>{won ? "You won" : "Your auction is over:"} <b>{quickCard(state, piece).name}</b> for <Price value={topBid(piece.auction!)!.amount} /></p>
              <Button look="main" className="small" onClick={() => void settleAuction(named(state, piece))}>{won ? "Take it home" : "Close it and be paid"}</Button>
            </li>
          );
        })}
        {old.map((offer) => (
          <li key={offer.offerId}>
            <p>Nobody took your offer in time. <Price value={offer.amount} /> is waiting for you.</p>
            <Button look="main" className="small" onClick={() => void cancelOffer(offer)}>Take it back</Button>
          </li>
        ))}
        {sold.map((sale) => <li key={sale.key}><p><b>{quickCard(state, state.piece(sale.collection, sale.id)!).name}</b> was sold for <Price value={sale.price} /></p></li>)}
        {offered.map((offer) => {
          const piece = state.piece(offer.collection, offer.id)!;
          return <li key={offer.offerId}><p>Somebody offers <Price value={offer.amount} /> for <b>{quickCard(state, piece).name}</b></p><Link to="?show=offers" className="text-button">See offers</Link></li>;
        })}
      </ul>
    </section>
  );
}

function TheirOffers({ state, address, mine, now }: { state: State; address: Address; mine: boolean; now: number }) {
  const made = [...state.offers.values()].filter((o) => o.maker === address).sort((a, b) => b.since - a.since);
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
              <OfferList offers={offers} collection={state.collections.get(piece.collection)} sell={named(state, piece)} />
            </div>
          ))}
        </section>
      )}
      <section>
        <h2>{mine ? "Made by you" : "Offers made"}</h2>
        {made.length === 0 && <p className="quiet">None that are still open.</p>}
        {made.map((offer) => {
          const collection = state.collections.get(offer.collection);
          const piece = offer.any ? undefined : collection?.pieces.get(offer.id);
          return (
            <div key={offer.offerId} className="made">
              <strong>{piece ? quickCard(state, piece).name : `Any ${collection?.name ?? "piece"}`}</strong>
              <OfferList offers={[offer]} collection={collection} />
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
  const floorOf = (p: Piece) => summarize(state, state.collections.get(p.collection)!, now).floor;
  const amountOf = (p: Piece) => {
    const start = liveListing(state, p, now)?.price ?? floorOf(p);
    return entered[p.key] ?? (start ? typed(start) : "");
  };
  const things = pieces.map((p) => named(state, p));
  const prices = pieces.map((p) => readCoins(amountOf(p)));
  const listed = things.filter(({ piece }) => liveListing(state, piece, now));
  const total = prices.reduce<bigint>((sum, p) => sum + (p ?? 0n), 0n);
  const finish = (work: () => Promise<boolean>) => run(async () => { if (await work()) onDone(); });
  return (
    <div className="bulk">
      <ul>
        {things.map(({ piece, name, image }) => (
          <li key={piece.key}>
            <img src={image} alt="" />
            <span>{name}</span>
            <input inputMode="decimal" aria-label={`Price for ${name}`} placeholder="Price" value={amountOf(piece)} onChange={(event) => isAmount(event.target.value) && setEntered({ ...entered, [piece.key]: event.target.value })} />
          </li>
        ))}
      </ul>
      <div>
        <button type="button" className="text-button" onClick={() => setEntered(Object.fromEntries(pieces.map((p) => { const floor = floorOf(p); return [p.key, floor ? typed(floor) : ""]; })))}>Set all to floor</button>
        <Choice label="For how long" options={LASTS} value={days} onChange={setDays} />
        {listed.length > 0 && <Button busy={busy} onClick={() => finish(() => unlist(listed))}>Take {listed.length} off sale</Button>}
        <Button look="main" busy={busy} disabled={pieces.length > 40 || prices.includes(undefined)} onClick={() => finish(() => list(things, prices as bigint[], until(days)))}>List {pieces.length === 1 ? "it" : `all ${pieces.length}`} for {coins(total)} AGLS</Button>
      </div>
    </div>
  );
}
