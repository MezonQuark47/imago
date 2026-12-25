import { type ReactNode, useMemo, useState } from "react";
import { type Address, isAddress } from "viem";
import { flyHome } from "../butterfly/stage.ts";
import { FAUCET } from "../chain/config.ts";
import { useWallet } from "../chain/wallet.ts";
import { buy, cancelAuction, give, list, type Named, placeBid, priceToSend, settleAuction, startAuction, unlist } from "../market/actions.ts";
import { toggle, useCart } from "../market/cart.ts";
import { itemPath } from "../market/paths.ts";
import { DAY, doubtAbout, floorFor, freshOf, offersFor } from "../market/queries.ts";
import { type Auction, type Collection, falls, type Listing, listingOf, liveListing, minimumBid, type Offer, phaseOf, type Piece, priceAt, type State, type Terms, topBid } from "../market/state.ts";
import { useMarket } from "../market/store.ts";
import { targetOf } from "../market/targets.ts";
import { Button, Countdown, Icon, Price, Roll, useBusy, useNow, useSecond, Who } from "./bits.tsx";
import { Amount, Choice, Field, Switch } from "./fields.tsx";
import { OfferForm, OfferList } from "./Offers.tsx";
import { panel } from "./panels.ts";
import { Link } from "./router.tsx";
import { Share, useShare } from "./Share.tsx";
import { Slope } from "./Slope.tsx";
import { Later, PLAN, type Plan, planOf, PriceFields, termsOf } from "./Terms.tsx";
import { TellMe } from "./Tools.tsx";
import { Tray } from "./Tray.tsx";
import { ago, coins, left, moment, readCoins, span, tooCheap, typed } from "./words.ts";

interface Props {
  state: State;
  collection: Collection;
  piece: Piece;
  thing: Named;
}

/** Everything one can do with a piece, depending on who is looking and how it is offered. */
export function Trade(props: Props) {
  const { state, piece } = props;
  const me = useWallet().address;
  const now = useNow();
  const mine = piece.owner === me;
  const offers = offersFor(state, piece.collection, piece.id, now);
  const [offering, setOffering] = useState<Offer | true>();
  const [mode, setMode] = useState<"sell" | "send">();
  const listed = listingOf(state, piece, now) !== undefined;

  return (
    <div className="trade">
      {piece.auction ? <AuctionBox {...props} auction={piece.auction} mine={mine} />
        : mine ? (
          <Tray step={mode ?? "look"} title={mode === "sell" ? (listed ? "Change the sale" : "Sell it") : mode === "send" ? "Send it" : undefined} onBack={mode && (() => setMode(undefined))}>
            <Owner {...props} mode={mode} onMode={setMode} />
          </Tray>
        ) : (
          <Tray step={offering ? "offer" : "look"} title={offering === undefined ? undefined : offering === true ? "Make an offer" : "Change your offer"} onBack={offering && (() => setOffering(undefined))}>
            <Buyer {...props} offers={offers} offering={offering} onOffer={setOffering} />
          </Tray>
        )}
      <Numbers {...props} best={offers[0]} />
      {offers.length > 0 && (
        <section className="offer-box">
          <h2>{offers.length === 1 ? "One offer" : `${offers.length} offers`}</h2>
          <OfferList offers={offers.slice(0, 5)} sell={mine && !piece.auction ? () => props.thing : undefined} onChange={setOffering} />
        </section>
      )}
    </div>
  );
}

/** What a price can be measured against. */
function Numbers({ state, piece, best }: Props & { best?: Offer }) {
  const floor = floorFor(state, piece, useNow());
  const numbers = [["Floor", floor], ["Last sale", piece.sales.at(-1)?.price], ["Best offer", best?.amount]] as const;
  const known = numbers.flatMap(([name, value]) => (value === undefined ? [] : [[name, value] as const]));
  if (known.length === 0) return null;
  return <dl className="numbers">{known.map(([name, value]) => <div key={name}><dt>{name}</dt><dd><Price value={value} /></dd></div>)}</dl>;
}

export function Worth({ label, value, children }: { label: ReactNode; value?: bigint; children?: ReactNode }) {
  return (
    <div className="deal">
      <span>{label}</span>
      {value !== undefined && <strong><Roll text={coins(value)} /> <i>AGLS</i></strong>}
      {children && <small>{children}</small>}
    </div>
  );
}

/** A price as it is this very second, with its way down if it is falling. Before it opens: how long that takes, and the price then. */
export function Asking({ label, terms, beside, children }: { label: ReactNode; terms: Terms; beside?: ReactNode; children?: ReactNode }) {
  const now = useSecond();
  const waits = terms.start > now;
  return (
    <>
      <div className="deal-row">
        <Worth label={label} value={priceAt(terms, now)}>{children}</Worth>
        {waits ? <div className="deal clock"><span>Opens in</span><strong><Countdown endsAt={terms.start} /></strong><small>{moment(terms.start, now)}</small></div> : beside}
      </div>
      {falls(terms) && <Slope terms={terms} now={waits ? undefined : now} />}
    </>
  );
}

export const Poor = () => <a className="button main" href={FAUCET} target="_blank" rel="noreferrer">Not enough AGLS. Get some for free <Icon name="out" /></a>;

function Buyer({ state, piece, thing, offers, offering, onOffer }: Props & { offers: Offer[]; offering?: Offer | true; onOffer: (offer?: Offer | true) => void }) {
  const { version } = useMarket();
  const { address, balance } = useWallet();
  const now = useNow();
  const second = useSecond();
  const [busy, run] = useBusy();
  const inCart = useCart().includes(piece.key);
  const kept = listingOf(state, piece, second);
  const listing = liveListing(state, piece, second, address);
  const floor = useMemo(() => floorFor(state, piece, now), [state, version, piece, now]);
  const last = piece.sales.at(-1);
  const own = offers.find((o) => o.maker === address && o.scope === "piece");
  const best = offers.find((o) => o.scope === "piece")?.amount;
  const price = listing && priceAt(listing, second);

  if (offering) {
    const earlier = offering === true ? undefined : offering;
    return (
      <section>
        <OfferForm
          key={earlier?.offerId ?? "new"} target={earlier ? targetOf(state, earlier) : { collection: piece.collection, scope: "piece", pieces: [piece], words: thing.name, image: thing.image }}
          best={best} floor={price ?? floor} price={price} earlier={earlier} onDone={() => onOffer(undefined)}
        />
      </section>
    );
  }
  return (
    <section>
      {!kept ? <Worth label={last ? `Not for sale. Last paid ${ago(last.time, now)}` : "Not for sale. Never sold so far"} value={last?.price} /> : (
        <Asking terms={kept} label={!kept.buyer ? "Price" : kept.buyer === address ? "Set aside for you" : <>Set aside for <Who address={kept.buyer} size={16} /></>}>
          <About state={state} piece={piece} listing={kept} price={price} floor={floor} now={now} />
        </Asking>
      )}
      {listing && (
        <div className="acts">
          {balance !== undefined && balance < priceToSend(listing) ? <Poor /> : (
            <Button look="main" busy={busy} onClick={() => (address ? run(async () => { if (await buy([thing])) void flyHome(true); }) : panel.set("wallet"))}>
              {address ? "Buy now" : "Connect a wallet to buy"}
            </Button>
          )}
          <Button aria-label={inCart ? "Take out of the cart" : "Put in the cart"} data-tip={inCart ? "Take out of the cart" : "Put in the cart"} className={inCart ? "square in" : "square"} onClick={() => toggle(piece.key)}><Icon name={inCart ? "check" : "bag"} /></Button>
        </div>
      )}
      {kept && kept.start > second && (!kept.buyer || kept.buyer === address) && <TellMe pieceKey={piece.key} />}
      <Button look={listing ? "quiet" : "main"} onClick={() => (address ? onOffer(own ?? true) : panel.set("wallet"))}>{own ? "Change your offer" : "Make an offer"}</Button>
      {listing && falls(listing) && second < listing.fallsUntil && <p className="note">Your wallet shows a little more than the price, because it falls on the way. The rest comes back at once.</p>}
    </section>
  );
}

/** The one thing about a price that a buyer should not miss. */
function About({ state, piece, listing, price, floor, now }: { state: State; piece: Piece; listing: Listing; price?: bigint; floor?: bigint; now: number }) {
  const fresh = piece.edition && freshOf(piece.edition, now);
  if (price !== undefined && fresh !== undefined && fresh < price) return <Link to={itemPath(state, piece.edition!)} className="link">A new copy costs {coins(fresh)}</Link>;
  if (price !== undefined && floor && !listing.buyer && price > floor * 4n) return <>The cheapest one here costs {coins(floor)}</>;
  if (listing.start > now) return null;
  return <>{listing.expiry - now < 7 * DAY ? `For ${left(listing.expiry - now)} more` : `Listed ${ago(listing.since, now)}`}</>;
}

function AuctionBox({ thing, auction, mine }: Props & { auction: Auction; mine: boolean }) {
  const { address, balance } = useWallet();
  const now = useSecond();
  const [busy, run] = useBusy();
  const [amount, setAmount] = useState("");
  const phase = phaseOf(auction, now);
  const top = topBid(auction);
  const least = minimumBid(auction);
  const value = readCoins(amount || typed(least));
  // A rounded number may fall a hair short of what the contract wants.
  const paid = value !== undefined && value < least && least - value < 10n ** 15n ? least : value;
  const low = paid !== undefined && paid < least;
  const poor = balance !== undefined && balance < least;
  const [clock, time, more] = {
    coming: ["Opens in", <Countdown endsAt={auction.start} />, `${moment(auction.start, now)}, for ${span(auction.duration)}`],
    waiting: ["Runs for", span(auction.duration), "from the first bid"],
    running: ["Ends in", <Countdown endsAt={auction.endsAt!} />, auction.endsAt! - now < 600 ? "a bid now adds ten minutes" : ""],
    over: ["Ended", auction.endsAt && ago(auction.endsAt, now), ""],
  }[phase];

  return (
    <section className="auction">
      <div className="deal-row">
        <Worth label={phase === "over" ? "The highest bid was" : top ? "Highest bid" : "Bids start at"} value={top?.amount ?? auction.reserve}>
          {top && <>by <Who address={top.who} me={address} size={16} /></>}
        </Worth>
        <div className="deal clock"><span>{clock}</span><strong>{time}</strong><small>{more}</small></div>
      </div>
      {phase === "over" ? (
        <Button look="main" busy={busy} onClick={() => (address ? run(() => settleAuction(thing)) : panel.set("wallet"))}>{top?.who === address ? "You won. Take it home" : "Hand it over and pay the seller"}</Button>
      ) : mine ? (
        top ? <p className="note">When the time is up, anybody can close the auction, and you are paid at once.</p> : <Button busy={busy} onClick={() => run(() => cancelAuction(thing))}>Cancel the auction</Button>
      ) : phase === "coming" ? (
        <TellMe pieceKey={thing.piece.key} />
      ) : (
        <div className="form">
          <Amount label="Your bid" value={amount} onChange={setAmount} hints={[["Smallest", least], ["Bolder", (least * 6n) / 5n]]} />
          {poor ? <Poor /> : (
            <Button look="main" busy={busy} disabled={paid === undefined || low || (balance !== undefined && paid > balance)} onClick={() => (address ? run(async () => { if (await placeBid(thing, paid)) setAmount(""); }) : panel.set("wallet"))}>
              {!address ? "Connect a wallet to bid" : low ? `At least ${coins(least)} AGLS` : top?.who === address ? `Raise your bid to ${coins(paid ?? least)} AGLS` : `Bid ${coins(paid ?? least)} AGLS`}
            </Button>
          )}
          <p className="note">If somebody goes higher, your money comes back by itself.</p>
        </div>
      )}
      {auction.bids.length > 0 && (
        <ol className="bids">
          {[...auction.bids].reverse().slice(0, 4).map((b) => <li key={`${b.time}/${b.amount}`}><Price value={b.amount} /><Who address={b.who} me={address} /><time>{ago(b.time, now)}</time></li>)}
        </ol>
      )}
    </section>
  );
}

function Owner(props: Props & { mode?: "sell" | "send"; onMode: (mode?: "sell" | "send") => void }) {
  const { state, piece, thing, mode, onMode } = props;
  const now = useNow();
  const [busy, run] = useBusy();
  const listing = listingOf(state, piece, now);
  const last = piece.sales.at(-1);
  const close = () => onMode(undefined);

  if (mode) return <section>{mode === "sell" ? <SellForm {...props} listing={listing} onDone={close} /> : <SendForm thing={thing} onDone={close} />}</section>;
  return (
    <section>
      {listing ? (
        <Asking terms={listing} label={listing.buyer ? <>You set it aside for <Who address={listing.buyer} size={16} /></> : "You are selling it for"}>
          {listing.start <= now && `For ${left(listing.expiry - now)} more`}
        </Asking>
      ) : <Worth label={`Yours since ${ago(piece.moved, now)}${last ? ", for" : ""}`} value={last?.price} />}
      <div className="acts">
        <Button look="main" onClick={() => onMode("sell")}>{listing ? "Change it" : "Sell it"}</Button>
        {listing ? <Button busy={busy} onClick={() => run(() => unlist([thing]))}>Take it off sale</Button> : <Button onClick={() => onMode("send")}>Send it</Button>}
      </div>
    </section>
  );
}

const WAYS = [["price", "Fixed price"], ["falling", "Falling price"], ["auction", "Auction"]] as const;
const LENGTHS = [[3600, "1 hour"], [21_600, "6 hours"], [DAY, "1 day"], [3 * DAY, "3 days"], [7 * DAY, "7 days"]] as const;

function SellForm({ state, collection, piece, thing, listing, onDone }: Props & { listing?: Listing; onDone: () => void }) {
  const me = useWallet().address;
  const now = useNow();
  const [busy, run] = useBusy();
  const [way, setWay] = useState<(typeof WAYS)[number][0]>(listing && falls(listing) ? "falling" : "price");
  const [plan, setPlan] = useState<Plan>(() => (listing ? planOf(listing, now) : PLAN));
  const [duration, setDuration] = useState<number>(DAY);
  const [forOne, setForOne] = useState(listing?.buyer !== undefined);
  const [buyer, setBuyer] = useState<string>(listing?.buyer ?? "");
  const [sure, setSure] = useState(false);
  const share = useShare(state, collection, piece.id);
  const auction = way === "auction";
  const terms = termsOf(plan);
  const value = readCoins(plan.amount);
  const floor = floorFor(state, piece, now);
  const last = piece.sales.at(-1)?.price;
  const friend = forOne && !auction ? readPerson(buyer, me, piece.collection) : undefined;
  // Whoever sells to a friend has their reasons.
  const least = terms && !auction && !forOne ? terms.endPrice : undefined;
  const doubt = least && doubtAbout(state, piece, least, now);

  const hints: [string, bigint][] = [];
  if (floor) hints.push(["Floor", floor]);
  if (last) hints.push(["What it cost", last]);
  const change = (next: Plan) => {
    setSure(false);
    setPlan(next);
  };
  const choose = (next: typeof way) => {
    setWay(next);
    change({ ...plan, falling: next === "falling" });
  };
  const go = () => {
    if (doubt && !sure) return setSure(true);
    run(async () => {
      if (auction ? await startAuction(thing, value!, plan.opens ?? 0, duration) : await list([thing], [terms!], friend)) onDone();
    });
  };
  const ready = auction ? value !== undefined : terms !== undefined && (!forOne || friend !== undefined);

  return (
    <div className="form">
      <Choice label="How to sell" options={listing ? WAYS.slice(0, 2) : WAYS} value={way} onChange={choose} />
      {auction ? (
        <>
          <Amount label="Bids start at" value={plan.amount} onChange={(amount) => change({ ...plan, amount })} hints={hints} autoFocus />
          <Choice label="How long it runs" options={LENGTHS} value={duration} onChange={setDuration} />
          <Later opens={plan.opens} now={now} onChange={(opens) => change({ ...plan, opens })} />
        </>
      ) : (
        <PriceFields plan={plan} onChange={change} hints={hints} autoFocus>
          <div className="more-of-it">
            <Switch on={forOne} onChange={setForOne}>Only for one person</Switch>
            {forOne && (
              <Field label="Their address" note={buyer.trim() && !friend ? "This is not an address somebody else could buy with." : "Everybody can see it, but nobody else can buy it."}>
                <input className="address" value={buyer} onChange={(event) => setBuyer(event.target.value)} placeholder="0x…" spellCheck={false} />
              </Field>
            )}
          </div>
        </PriceFields>
      )}
      <Share value={value} share={share} lead={auction ? "You get at least" : plan.falling ? "You get at first" : "You get"} />
      {doubt && <p className="problem">{tooCheap(least!, doubt)}{doubt.why === "offer" && " You can accept that below."}</p>}
      <Button look="main" busy={busy} disabled={!ready} onClick={go}>{doubt && sure ? "Yes, list it anyway" : auction ? "Start the auction" : friend ? "Set it aside" : "List it"}</Button>
      <p className="note">
        {!auction ? "It stays in your wallet until somebody buys it."
          : plan.opens ? "The market takes it now and opens the auction on time. The clock starts with the first bid, and until then you can cancel."
          : "The clock starts with the first bid. Until then you can cancel."}
      </p>
    </div>
  );
}

/** An address one can sell or send to. */
export function readPerson(text: string, ...not: (string | undefined)[]): Address | undefined {
  const clean = text.trim();
  return isAddress(clean) && !/^0x0+$/.test(clean) && !not.includes(clean.toLowerCase()) ? (clean as Address) : undefined;
}

function SendForm({ thing, onDone }: { thing: Named; onDone: () => void }) {
  const me = useWallet().address;
  const [busy, run] = useBusy();
  const [to, setTo] = useState("");
  const friend = readPerson(to, me, thing.piece.collection);
  const wrong = to.trim() && !friend;
  return (
    <div className="form">
      <Field label="Send it to"><input className="address" value={to} onChange={(event) => setTo(event.target.value)} placeholder="0x…" spellCheck={false} autoFocus /></Field>
      <Button look="main" busy={busy} disabled={!friend} onClick={() => run(async () => { if (await give(thing, friend!)) onDone(); })}>Send it</Button>
      <p className={wrong ? "problem" : "note"}>{wrong ? "This is not an address one can send to." : "Check it twice. Nobody can bring it back."}</p>
    </div>
  );
}
