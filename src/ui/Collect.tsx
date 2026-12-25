import { useMemo, useState } from "react";
import { useWallet } from "../chain/wallet.ts";
import { buy, collect, listEdition, type NamedEdition, priceToSend, takeCopies, unlistEdition } from "../market/actions.ts";
import { namePiece } from "../market/cards.ts";
import { itemPath } from "../market/paths.ts";
import { askOf, covers, freshOf, holdersOf, wideOffers } from "../market/queries.ts";
import { type Collection, type Edition, falls, isSoldOut, type Offer, type Piece, saleOf, type State } from "../market/state.ts";
import { useMarket } from "../market/store.ts";
import { fitInOne } from "../market/sets.ts";
import { anyCopyOf, targetOf } from "../market/targets.ts";
import { Button, Countdown, Price, Roll, useBusy, useNow, useSecond } from "./bits.tsx";
import { Field, Stepper } from "./fields.tsx";
import { OfferForm, OfferList } from "./Offers.tsx";
import { panel } from "./panels.ts";
import { Link } from "./router.tsx";
import { Share } from "./Share.tsx";
import { copies } from "./Standing.tsx";
import { CopyPrice, PLAN, type Plan, planOf, termsOf } from "./Terms.tsx";
import { TellMe } from "./Tools.tsx";
import { Asking, Poor, readPerson, Worth } from "./Trade.tsx";
import { Tray } from "./Tray.tsx";
import { ago, coins, day, many, readCoins } from "./words.ts";

interface Props {
  state: State;
  collection: Collection;
  thing: NamedEdition;
}

/** More than this at once would not fit in a block with certainty. */
const MOST = 20;
/** How many of their own copies people see by number. */
const SOME = 5;
const roomFor = ({ limit, copies: { length } }: Edition) => (limit === undefined ? MOST : Math.min(MOST, limit - length));

/** Everything one can do with a work of which there are several copies. */
export function Collect(props: Props) {
  const { state, collection, thing: { edition } } = props;
  const { version } = useMarket();
  const me = useWallet().address;
  const now = useNow();
  const [mode, setMode] = useState<"price" | "take" | Offer | "offer">();
  const { offers, owners, resold } = useMemo(() => ({
    offers: wideOffers(state, edition.collection, now).filter((offer) => edition.copies.some((copy) => covers(offer, copy.id))),
    owners: holdersOf(edition.copies).length,
    resold: edition.copies.flatMap((copy) => { const price = askOf(state, copy, now, me); return price === undefined || copy.owner === me ? [] : [{ copy, price }]; }).sort((a, b) => (a.price < b.price ? -1 : 1))[0],
  }), [state, version, edition, now, me]);
  const mine = edition.copies.filter((copy) => copy.owner === me && !copy.auction);
  const close = () => setMode(undefined);
  const title = mode === undefined ? undefined : mode === "price" ? (saleOf(edition, now) ? "Change the sale" : "Sell copies") : mode === "take" ? "Take copies" : mode === "offer" ? "Offer for a copy" : "Change your offer";
  const numbers = [
    ["Copies", edition.copies.length], ["Owners", owners], ["Last sale", edition.sales.at(-1)?.price], ["Best offer", offers[0]?.amount],
  ] as const;

  return (
    <div className="trade">
      <Tray step={typeof mode === "object" ? "offer" : (mode ?? "look")} title={title} onBack={mode && close}>
        <section>
          {mode === undefined ? <Look {...props} artist={me !== undefined && collection.artist === me} mine={mine} resold={resold} onMode={setMode} />
            : mode === "price" ? <PriceForm {...props} onDone={close} />
            : mode === "take" ? <TakeForm {...props} onDone={close} />
            : <OfferForm target={mode === "offer" ? anyCopyOf(state, edition) : targetOf(state, mode)} best={offers[0]?.amount} floor={askOf(state, edition, now, me)} price={askOf(state, edition, now, me)} earlier={mode === "offer" ? undefined : mode} onDone={close} />}
        </section>
      </Tray>
      {edition.copies.length > 0 && (
        <dl className="numbers">
          {numbers.map(([name, value]) => value !== undefined && <div key={name}><dt>{name}</dt><dd>{typeof value === "bigint" ? <Price value={value} /> : value}</dd></div>)}
        </dl>
      )}
      {offers.length > 0 && (
        <section className="offer-box">
          <h2>{offers.length === 1 ? "One offer" : `${offers.length} offers`}</h2>
          <OfferList offers={offers.slice(0, 5)} sell={(offer) => { const copy = mine.find((one) => covers(offer, one.id)); return copy && namePiece(state, copy); }} onChange={setMode} />
        </section>
      )}
    </div>
  );
}

interface LookProps extends Props {
  artist: boolean;
  /** The copies the viewer has already. */
  mine: Piece[];
  /** The cheapest copy that somebody sells again. */
  resold?: { copy: Piece; price: bigint };
  onMode: (mode: "price" | "take" | "offer") => void;
}

function Look({ state, thing, artist, mine, resold, onMode }: LookProps) {
  const { edition } = thing;
  const { address, balance } = useWallet();
  const now = useSecond();
  const [busy, run] = useBusy();
  const [wanted, setWanted] = useState(1);
  const sale = saleOf(edition, now);
  const fresh = freshOf(edition, now);
  const n = Math.min(wanted, roomFor(edition));
  const withWallet = (work: () => Promise<unknown>) => () => (address ? run(work) : panel.set("wallet"));
  const again = resold && (fresh === undefined || resold.price < fresh) ? namePiece(state, resold.copy) : undefined;
  const over = edition.closesAt !== undefined && edition.closesAt <= now;

  return (
    <>
      {sale ? <Asking terms={sale} label={artist ? "You sell each copy for" : "Price of a copy"} beside={<Rest edition={edition} />} /> : (
        <Worth
          label={isSoldOut(edition) ? `All ${edition.limit} copies are collected${resold ? ". The cheapest one costs" : ""}` : over ? `Closed ${ago(edition.closesAt!, now)}, with ${copies(edition.copies.length)}` : artist ? "You sell no new copies" : "No new copies are sold"}
          value={resold?.price}
        />
      )}
      {artist ? (
        !over && !isSoldOut(edition) && (
          <>
            {sale && <Share value={fresh ?? sale.price} share={{ artist: 0, market: state.fee }} lead="You get" />}
            <div className="acts">
              <Button look="main" onClick={() => onMode("price")}>{sale ? "Change it" : "Sell copies"}</Button>
              {sale && <Button busy={busy} onClick={() => run(() => unlistEdition(thing))}>Stop selling</Button>}
            </div>
            <Button onClick={() => onMode("take")}>Take copies without paying</Button>
          </>
        )
      ) : fresh !== undefined && (
        <div className="acts to-collect">
          <Stepper label="How many" value={n} most={roomFor(edition)} onChange={setWanted} />
          {balance !== undefined && balance < priceToSend(sale!) * BigInt(n) ? <Poor /> : (
            <Button look="main" busy={busy} onClick={withWallet(async () => { if (await collect(thing, n)) setWanted(1); })}>{!address ? "Connect a wallet" : n === 1 ? "Collect it" : <>Collect {n} for {coins(fresh * BigInt(n))} AGLS</>}</Button>
          )}
        </div>
      )}
      {again && <Button look={fresh === undefined && !artist ? "main" : "quiet"} busy={busy} onClick={withWallet(() => buy([again]))}>Buy #{resold!.copy.number} for {coins(resold!.price)} AGLS</Button>}
      {!artist && edition.copies.length > 0 && fitInOne(edition.copies.map((copy) => copy.id)) && <Button onClick={() => (address ? onMode("offer") : panel.set("wallet"))}>Offer for any copy</Button>}
      {mine.length > 0 && (
        <p className="your-copies">
          You have {mine.slice(0, SOME).map((copy, i) => <span key={copy.key}>{i > 0 && (i === mine.length - 1 ? " and " : ", ")}<Link to={itemPath(state, copy)}>#{copy.number}</Link></span>)}{mine.length > SOME && <> and <Link to={`/u/${address}`}>{mine.length - SOME} more</Link></>}
        </p>
      )}
      {!artist && fresh !== undefined && falls(sale!) && now < sale!.fallsUntil && <p className="note">Your wallet shows a little more than the price, because it falls on the way. The rest comes back at once.</p>}
      {sale && sale.start > now && !artist && <TellMe pieceKey={edition.key} />}
    </>
  );
}

/** How many are left, or how much time. */
function Rest({ edition: { limit, closesAt, copies: { length } } }: { edition: Edition }) {
  if (limit !== undefined) return <div className="deal clock"><span>Left</span><strong><Roll text={String(limit - length)} /></strong><small>of {limit}{closesAt !== undefined && `, until ${day(closesAt)}`}</small></div>;
  return <div className="deal clock"><span>Closes in</span><strong><Countdown endsAt={closesAt!} /></strong><small>{length ? `${length} collected so far` : "as many as are wanted"}</small></div>;
}

function PriceForm({ state, thing, onDone }: Props & { onDone: () => void }) {
  const { edition } = thing;
  const now = useNow();
  const [busy, run] = useBusy();
  const sale = saleOf(edition, now);
  const [plan, setPlan] = useState<Plan>(() => (sale ? planOf(sale, now) : PLAN));
  const terms = termsOf(plan, edition.closesAt && edition.closesAt - 1);
  const last = edition.sales.at(-1)?.price;
  return (
    <div className="form">
      <CopyPrice plan={plan} onChange={setPlan} hints={last ? [["Last sale", last]] : []} endless={edition.closesAt !== undefined} autoFocus />
      <Share value={readCoins(plan.amount)} share={{ artist: 0, market: state.fee }} lead={plan.falling ? "You get at first" : "You get"} />
      <Button look="main" busy={busy} disabled={!terms} onClick={() => run(async () => { if (await listEdition(thing, terms!)) onDone(); })}>Sell copies</Button>
      <p className="note">The new price is for whoever comes next. Copies that are collected already stay as they are.</p>
    </div>
  );
}

function TakeForm({ thing, onDone }: Props & { onDone: () => void }) {
  const me = useWallet().address!;
  const [busy, run] = useBusy();
  const [n, setN] = useState(1);
  const [to, setTo] = useState<string>(me);
  const who = readPerson(to, thing.edition.collection);
  return (
    <div className="form">
      <div className="field"><span>How many</span><Stepper label="How many" value={n} most={roomFor(thing.edition)} onChange={setN} /></div>
      <Field label="Who gets them" note={who ? (who.toLowerCase() === me ? "This is you." : undefined) : "This is not an address one can send to."}>
        <input className="address" value={to} onChange={(event) => setTo(event.target.value)} spellCheck={false} />
      </Field>
      <Button look="main" busy={busy} disabled={!who} onClick={() => run(async () => { if (await takeCopies(thing, who!, n)) onDone(); })}>Make {copies(n)}</Button>
      <p className="note">You only pay the network. {thing.edition.limit ? `They count towards the ${many(thing.edition.limit, "copy", "copies")} there will ever be.` : "They count like all the others."}</p>
    </div>
  );
}
