import { useState } from "react";
import { useWallet } from "../chain/wallet.ts";
import { useCard } from "../market/cards.ts";
import { pathOf, piecePath } from "../market/paths.ts";
import type { Running } from "../market/queries.ts";
import { phaseOf, type State, topBid } from "../market/state.ts";
import { awake } from "../ui/Alive.tsx";
import { Art, Countdown, Price, Roll, useSecond, Who, wallOf } from "../ui/bits.tsx";
import { Flying, takeOff } from "../ui/flight.tsx";
import { Link } from "../ui/router.tsx";
import { ago, coins, many, span } from "../ui/words.ts";

/** Where the auctions are held. The lights are out, except for the one above the piece. */
export function Room({ state, auctions }: { state: State; auctions: Running[] }) {
  const [chosen, setChosen] = useState<string>();
  const lot = auctions.find((a) => a.piece.key === chosen) ?? auctions[0]!;
  return (
    <section className="room">
      <Lot key={lot.piece.key} state={state} lot={lot} />
      {auctions.length > 1 && (
        <ul className="lots">
          {auctions.map((one) => <li key={one.piece.key}><Ticket state={state} lot={one} on={one === lot} onChoose={() => setChosen(one.piece.key)} /></li>)}
        </ul>
      )}
      <Link to="/explore?show=auctions" className="text-button">All auctions</Link>
    </section>
  );
}

function Lot({ state, lot: { piece, auction } }: { state: State; lot: Running }) {
  const card = useCard(state, piece);
  const me = useWallet().address;
  const now = useSecond();
  const collection = state.collections.get(piece.collection)!;
  const path = piecePath(state, piece);
  const top = topBid(auction);
  const leave = () => takeOff(`room|${piece.key}`);
  return (
    <div className="lot" style={wallOf(card.wall)}>
      <div className="lot-light" aria-hidden />
      <div className="lot-picture" {...awake(card.portrait)}>
        <Link to={path} aria-label={card.name} onClick={leave}><Flying spot="room" pieceKey={piece.key}><div><Art card={card} size="large" /></div></Flying></Link>
      </div>
      <div className="lot-words">
        <p><Link to={pathOf(collection)}>{collection.name}</Link>, no. {piece.id}</p>
        <h2><Link to={path} onClick={leave}>{card.name}</Link></h2>
        <Clock left={auction.endsAt === undefined ? undefined : auction.endsAt - now} runs={auction.duration} over={phaseOf(auction, now) === "over"} />
        <div className="lot-bid">
          <div>
            <span>{top ? "Highest bid" : "Bids start at"}</span>
            <strong><Roll text={coins(top?.amount ?? auction.reserve)} /> <i>AGLS</i></strong>
          </div>
          <Link to={path} className="button light" onClick={leave}>{top?.who === me && me ? "You are ahead" : "Place a bid"}</Link>
        </div>
        {auction.bids.length > 0 && (
          <ol>{[...auction.bids].reverse().slice(0, 3).map((b) => <li key={`${b.time}/${b.amount}`}><Who address={b.who} me={me} /><Price value={b.amount} /><time>{ago(b.time, now)}</time></li>)}</ol>
        )}
      </div>
    </div>
  );
}

const two = (n: number) => String(n).padStart(2, "0");

/** The time that is left, or the time there will be as soon as somebody bids. */
function Clock({ left, runs, over }: { left?: number; runs: number; over: boolean }) {
  if (over) return <p className="clock-idle">The hammer has fallen.</p>;
  const rest = Math.max(0, left ?? runs);
  const parts: [number, string][] = [[Math.floor(rest / 86_400), "days"], [Math.floor(rest / 3600) % 24, "hours"], [Math.floor(rest / 60) % 60, "minutes"], [rest % 60, "seconds"]];
  const from = parts[0]![0] > 0 ? 0 : 1;
  return (
    <>
      <div className={`clock-face ${left === undefined ? "idle" : ""} ${left !== undefined && left < 600 ? "soon" : ""}`} role="timer">
        {parts.slice(from).map(([n, name]) => <div key={name}><strong><Roll text={two(n)} /></strong><span>{n === 1 ? name.slice(0, -1) : name}</span></div>)}
      </div>
      {left === undefined && <p className="clock-idle">The clock waits for the first bid and then runs for {span(runs)}.</p>}
    </>
  );
}

function Ticket({ state, lot: { piece, auction }, on, onChoose }: { state: State; lot: Running; on: boolean; onChoose: () => void }) {
  const card = useCard(state, piece);
  const top = topBid(auction);
  return (
    <button type="button" aria-pressed={on} onClick={onChoose} style={wallOf(card.wall)}>
      <Art card={card} />
      <span><b>{card.name}</b><small>{auction.endsAt ? <Countdown endsAt={auction.endsAt} /> : span(auction.duration)}{", "}{top ? many(auction.bids.length, "bid") : "no bid yet"}</small></span>
    </button>
  );
}
