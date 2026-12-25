import { type ReactNode, useState } from "react";
import { type Address, isAddress } from "viem";
import { flyHome } from "../butterfly/stage.ts";
import { FAUCET } from "../chain/config.ts";
import { useWallet } from "../chain/wallet.ts";
import { buy, cancelAuction, give, list, type Named, placeBid, settleAuction, startAuction, unlist } from "../market/actions.ts";
import { toggle, useCart } from "../market/cart.ts";
import { doubtAbout, offersFor, summarize } from "../market/queries.ts";
import { type Auction, type Collection, liveListing, minimumBid, type Offer, phaseOf, type Piece, type State, topBid } from "../market/state.ts";
import { Button, Countdown, Icon, Price, Roll, useBusy, useNow, useSecond, Who } from "./bits.tsx";
import { Amount, Choice, LASTS, until } from "./fields.tsx";
import { OfferForm, OfferList } from "./Offers.tsx";
import { panel } from "./panels.ts";
import { Share, useShare } from "./Share.tsx";
import { Tray } from "./Tray.tsx";
import { ago, coins, left, readCoins, span, tooCheap, typed } from "./words.ts";

interface Props {
  state: State;
  collection: Collection;
  piece: Piece;
  thing: Named;
}

/** Everything one can do with a piece, depending on who is looking and how it is offered. */
export function Trade(props: Props) {
  const { state, piece, collection } = props;
  const me = useWallet().address;
  const now = useNow();
  const mine = piece.owner === me;
  const offers = offersFor(state, piece.collection, piece.id, now);
  const [offering, setOffering] = useState<Offer | true>();
  const [mode, setMode] = useState<"sell" | "send">();
  const listed = liveListing(state, piece, now) !== undefined;

  return (
    <div className="trade">
      {piece.auction ? <AuctionBox {...props} auction={piece.auction} mine={mine} />
        : mine ? (
          <Tray step={mode ?? "look"} title={mode === "sell" ? (listed ? "Change the price" : "Sell it") : mode === "send" ? "Send it" : undefined} onBack={mode && (() => setMode(undefined))}>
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
          <OfferList offers={offers.slice(0, 5)} collection={collection} sell={mine && !piece.auction ? props.thing : undefined} onChange={setOffering} />
        </section>
      )}
    </div>
  );
}

/** What a price can be measured against. */
function Numbers({ state, collection, piece, best }: Props & { best?: Offer }) {
  const { floor } = summarize(state, collection, useNow());
  const numbers = [["Floor", floor], ["Last sale", piece.sales.at(-1)?.price], ["Best offer", best?.amount]] as const;
  const known = numbers.flatMap(([name, value]) => (value === undefined ? [] : [[name, value] as const]));
  if (known.length === 0) return null;
  return <dl className="numbers">{known.map(([name, value]) => <div key={name}><dt>{name}</dt><dd><Price value={value} /></dd></div>)}</dl>;
}

function Worth({ label, value, children }: { label: ReactNode; value?: bigint; children?: ReactNode }) {
  return (
    <div className="deal">
      <span>{label}</span>
      {value !== undefined && <strong><Roll text={coins(value)} /> <i>AGLS</i></strong>}
      {children && <small>{children}</small>}
    </div>
  );
}

const Poor = () => <a className="button main" href={FAUCET} target="_blank" rel="noreferrer">Not enough AGLS. Get some for free <Icon name="out" /></a>;

function Buyer({ state, collection, piece, thing, offers, offering, onOffer }: Props & { offers: Offer[]; offering?: Offer | true; onOffer: (offer?: Offer | true) => void }) {
  const { address, balance } = useWallet();
  const now = useNow();
  const [busy, run] = useBusy();
  const inCart = useCart().includes(piece.key);
  const listing = liveListing(state, piece, now);
  const { floor } = summarize(state, collection, now);
  const last = piece.sales.at(-1);
  const own = offers.find((o) => o.maker === address && !o.any);
  const best = offers.find((o) => !o.any)?.amount;
  const poor = listing && balance !== undefined && balance < listing.price;
  const steep = listing && floor && listing.price > floor * 4n;

  if (offering) {
    return (
      <section>
        <OfferForm key={offering === true ? "new" : offering.offerId} collection={collection} thing={thing} best={best} floor={listing?.price ?? floor} price={listing?.price} earlier={offering === true ? undefined : offering} onDone={() => onOffer(undefined)} />
      </section>
    );
  }
  return (
    <section>
      {listing ? (
        <>
          <Worth label="Price" value={listing.price}>
            {listing.expiry - now < 7 * 86_400 ? `For ${left(listing.expiry - now)} more` : steep ? `The cheapest one here costs ${coins(floor)}` : `Listed ${ago(listing.since, now)}`}
          </Worth>
          <div className="acts">
            {poor ? <Poor /> : (
              <Button look="main" busy={busy} onClick={() => (address ? run(async () => { if (await buy([thing])) void flyHome(true); }) : panel.set("wallet"))}>
                {address ? "Buy now" : "Connect a wallet to buy"}
              </Button>
            )}
            <Button aria-label={inCart ? "Take out of the cart" : "Put in the cart"} data-tip={inCart ? "Take out of the cart" : "Put in the cart"} className={inCart ? "square in" : "square"} onClick={() => toggle(piece.key)}><Icon name={inCart ? "check" : "bag"} /></Button>
          </div>
        </>
      ) : <Worth label={last ? `Not for sale. Last paid ${ago(last.time, now)}` : "Not for sale. Never sold so far"} value={last?.price} />}
      <Button look={listing ? "quiet" : "main"} onClick={() => (address ? onOffer(own ?? true) : panel.set("wallet"))}>{own ? "Change your offer" : "Make an offer"}</Button>
    </section>
  );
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

  return (
    <section className="auction">
      <div className="deal-row">
        <Worth label={phase === "over" ? "The highest bid was" : top ? "Highest bid" : "Bids start at"} value={top?.amount ?? auction.reserve}>
          {top && <>by <Who address={top.who} me={address} size={16} /></>}
        </Worth>
        <div className="deal clock">
          <span>{phase === "over" ? "Ended" : phase === "waiting" ? "Runs for" : "Ends in"}</span>
          <strong>{phase === "over" ? ago(auction.endsAt!, now) : phase === "waiting" ? span(auction.duration) : <Countdown endsAt={auction.endsAt!} />}</strong>
          <small>{phase === "waiting" ? "from the first bid" : phase === "running" && auction.endsAt! - now < 600 ? "a bid now adds ten minutes" : ""}</small>
        </div>
      </div>
      {phase === "over" ? (
        <Button look="main" busy={busy} onClick={() => (address ? run(() => settleAuction(thing)) : panel.set("wallet"))}>{top?.who === address ? "You won. Take it home" : "Hand it over and pay the seller"}</Button>
      ) : mine ? (
        top ? <p className="note">When the time is up, anybody can close the auction, and you are paid at once.</p> : <Button busy={busy} onClick={() => run(() => cancelAuction(thing))}>Cancel the auction</Button>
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

const LENGTHS = [[3600, "1 hour"], [21_600, "6 hours"], [86_400, "1 day"], [259_200, "3 days"], [604_800, "7 days"]] as const;

function Owner(props: Props & { mode?: "sell" | "send"; onMode: (mode?: "sell" | "send") => void }) {
  const { state, piece, thing, mode, onMode } = props;
  const now = useNow();
  const [busy, run] = useBusy();
  const listing = liveListing(state, piece, now);
  const last = piece.sales.at(-1);
  const close = () => onMode(undefined);

  if (mode) return <section>{mode === "sell" ? <SellForm {...props} listed={listing?.price} onDone={close} /> : <SendForm thing={thing} onDone={close} />}</section>;
  return (
    <section>
      {listing ? <Worth label="You are selling it for" value={listing.price}>{`For ${left(listing.expiry - now)} more`}</Worth>
        : <Worth label={`Yours since ${ago(piece.moved, now)}${last ? ", for" : ""}`} value={last?.price} />}
      <div className="acts">
        <Button look="main" onClick={() => onMode("sell")}>{listing ? "Change the price" : "Sell it"}</Button>
        {listing ? <Button busy={busy} onClick={() => run(() => unlist([thing]))}>Take it off sale</Button> : <Button onClick={() => onMode("send")}>Send it</Button>}
      </div>
    </section>
  );
}

function SellForm({ state, collection, piece, thing, listed, onDone }: Props & { listed?: bigint; onDone: () => void }) {
  const [busy, run] = useBusy();
  const [way, setWay] = useState<"price" | "auction">("price");
  const [amount, setAmount] = useState(listed ? typed(listed) : "");
  const [days, setDays] = useState<number>(30);
  const [duration, setDuration] = useState<number>(86_400);
  const [sure, setSure] = useState(false);
  const share = useShare(state, collection, piece.id);
  const value = readCoins(amount);
  const now = useNow();
  const { floor } = summarize(state, collection, now);
  const last = piece.sales.at(-1)?.price;
  const doubt = way === "price" && value ? doubtAbout(state, piece, value, now) : undefined;

  const hints: [string, bigint][] = [];
  if (floor) hints.push(["Floor", floor]);
  if (last) hints.push(["What it cost", last]);
  const change = (next: string) => {
    setSure(false);
    setAmount(next);
  };
  const go = () => {
    if (doubt && !sure) return setSure(true);
    run(async () => {
      if (way === "price" ? await list([thing], [value!], until(days)) : await startAuction(thing, value!, duration)) onDone();
    });
  };

  return (
    <div className="form">
      {!listed && <Choice label="How to sell" options={[["price", "Fixed price"], ["auction", "Auction"]] as const} value={way} onChange={setWay} />}
      <Amount label={way === "price" ? "Price" : "Bids start at"} value={amount} onChange={change} hints={hints} autoFocus />
      {way === "price" ? <Choice label="For how long" options={LASTS} value={days} onChange={setDays} /> : <Choice label="How long it runs" options={LENGTHS} value={duration} onChange={setDuration} />}
      <Share value={value} share={share} lead={way === "price" ? "You get" : "You get at least"} />
      {doubt && <p className="problem">{tooCheap(value!, doubt)}{doubt.why === "offer" && " You can accept that below."}</p>}
      <Button look="main" busy={busy} disabled={!value} onClick={go}>{doubt && sure ? "Yes, list it anyway" : way === "price" ? "List it" : "Start the auction"}</Button>
      <p className="note">{way === "price" ? "It stays in your wallet until somebody buys it." : "The clock starts with the first bid. Until then you can cancel."}</p>
    </div>
  );
}

function SendForm({ thing, onDone }: { thing: Named; onDone: () => void }) {
  const me = useWallet().address;
  const [busy, run] = useBusy();
  const [to, setTo] = useState("");
  const clean = to.trim();
  const good = isAddress(clean) && !/^0x0+$/.test(clean) && clean.toLowerCase() !== me && clean.toLowerCase() !== thing.piece.collection;
  return (
    <div className="form">
      <label className="field"><span>Send it to</span><input className="address" value={to} onChange={(event) => setTo(event.target.value)} placeholder="0x…" spellCheck={false} autoFocus /></label>
      <Button look="main" busy={busy} disabled={!good} onClick={() => run(async () => { if (await give(thing, clean as Address)) onDone(); })}>Send it</Button>
      <p className={clean && !good ? "problem" : "note"}>{clean && !good ? "This is not an address one can send to." : "Check it twice. Nobody can bring it back."}</p>
    </div>
  );
}
