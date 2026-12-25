import { useWallet } from "../chain/wallet.ts";
import { buy, collect } from "../market/actions.ts";
import { useCard } from "../market/cards.ts";
import { toggle, useCart } from "../market/cart.ts";
import { itemPath } from "../market/paths.ts";
import { askOf, dealOf, freshOf, opensAt } from "../market/queries.ts";
import { falls, isEdition, isOpen, type Item, liveListing, phaseOf, type State, topBid } from "../market/state.ts";
import { awake } from "./Alive.tsx";
import { Art, Countdown, Icon, Price, wallOf } from "./bits.tsx";
import { Flying, takeOff } from "./flight.tsx";
import { panel } from "./panels.ts";
import { Link, usePlace } from "./router.tsx";
import { Left } from "./Standing.tsx";
import { Save } from "./Tools.tsx";
import { coins, span } from "./words.ts";

interface Props {
  state: State;
  piece: Item;
  now: number;
  /** Tells apart the places on a page where the same piece may show up. */
  spot: string;
  eager?: boolean;
  hideSet?: boolean;
  picked?: boolean;
  onPick?: () => void;
}

export function PieceCard({ state, piece, now, spot, eager, hideSet, picked, onPick }: Props) {
  const card = useCard(state, piece);
  const path = itemPath(state, piece);
  const fly = () => takeOff(`${spot}|${piece.key}`);

  return (
    <article className={`card ${picked ? "picked" : ""} ${isEdition(piece) ? "several" : ""}`} style={wallOf(card.wall)}>
      <div className="card-top" {...awake(onPick ? undefined : card.portrait)}>
        <Link
          to={path} className="card-art" aria-label={card.name}
          onClick={(event) => {
            if (!onPick) return fly();
            event.preventDefault();
            onPick();
          }}
        >
          <Flying spot={spot} pieceKey={piece.key}>
            <div className="card-picture"><Art card={card} size="medium" eager={eager} /></div>
          </Flying>
        </Link>
        <Chip state={state} piece={piece} now={now} />
        {onPick ? <span className="tick">{picked && <Icon name="check" />}</span> : <Save pieceKey={piece.key} className="card-save" />}
        {!onPick && <Acts state={state} piece={piece} now={now} path={path} name={card.name} image={card.small} onLeave={fly} />}
      </div>
      <div className="card-text">
        <h3><Link to={path} onClick={fly}>{card.name}</Link></h3>
        <Worth state={state} piece={piece} now={now} />
        {!hideSet && <p>{state.collections.get(piece.collection)?.name || "Unnamed"}</p>}
      </div>
    </article>
  );
}

/** A few words on the picture about whatever makes it different from its neighbours. */
function Chip({ state, piece, now }: Pick<Props, "state" | "piece" | "now">) {
  const me = useWallet().address;
  const opens = opensAt(state, piece, now, me);
  if (opens !== undefined) return <span className="chip">Opens in <Countdown endsAt={opens} /></span>;
  if (isEdition(piece)) return <span className="chip"><Left edition={piece} now={now} /></span>;
  const { auction } = piece;
  if (auction && phaseOf(auction, now) !== "over") return <span className="chip">{auction.endsAt ? <Countdown endsAt={auction.endsAt} /> : `${span(auction.duration)} from the first bid`}</span>;
  return liveListing(state, piece, now, me)?.buyer ? <span className="chip">Set aside for you</span> : null;
}

/** What one can do without opening its page. */
function Acts({ state, piece, now, path, name, image, onLeave }: Pick<Props, "state" | "piece" | "now"> & { path: string; name: string; image?: string; onLeave: () => void }) {
  const me = useWallet().address;
  const { go } = usePlace();
  const inCart = useCart().includes(piece.key);
  const price = askOf(state, piece, now, me);
  const withWallet = (work: () => void) => () => (me ? work() : panel.set("wallet"));
  const open = () => {
    onLeave();
    go(path);
  };

  if (isEdition(piece)) {
    if (price === undefined || state.collections.get(piece.collection)?.artist === me) return null;
    // A copy that somebody sells again may cost less than a new one, and there may be several of those.
    return (
      <div className="card-acts">
        {freshOf(piece, now) === price ? <button type="button" onClick={withWallet(() => void collect({ edition: piece, name, image }, 1))}>Collect one</button> : <button type="button" onClick={open}>Choose a copy</button>}
      </div>
    );
  }
  if (piece.owner === me) return null;
  if (price !== undefined) {
    return (
      <div className="card-acts">
        <button type="button" onClick={withWallet(() => void buy([{ piece, name, image }]))}>Buy now</button>
        <button type="button" className={inCart ? "add in" : "add"} aria-label={inCart ? "Take out of the cart" : "Put in the cart"} onClick={() => toggle(piece.key)}><Icon name={inCart ? "check" : "bag"} /></button>
      </div>
    );
  }
  return isOpen(piece.auction, now) ? <div className="card-acts"><button type="button" onClick={open}>Place a bid</button></div> : null;
}

/** The one number that matters about a piece right now. */
function Worth({ state, piece, now }: Pick<Props, "state" | "piece" | "now">) {
  const me = useWallet().address;
  const auction = isEdition(piece) ? undefined : piece.auction;
  if (auction) {
    const top = topBid(auction);
    if (phaseOf(auction, now) === "over") return <span className="worth quiet">Auction over</span>;
    return <span className="worth"><small>{top ? "Bid" : "From"}</small> <Price value={top?.amount ?? auction.reserve} /></span>;
  }
  const deal = dealOf(state, piece, now, me);
  const price = askOf(state, piece, now, me) ?? (deal && "price" in deal ? deal.price : undefined);
  if (price !== undefined) {
    const falling = deal && "price" in deal && falls(deal) && deal.fallsUntil > now;
    return <span className="worth">{falling && <span className="falling" role="img" aria-label="Falling" data-tip={`Falls to ${coins(deal.endPrice)} AGLS`}><Icon name="falls" /></span>}<Price value={price} /></span>;
  }
  const last = piece.sales.at(-1);
  return last ? <span className="worth quiet"><small>Last</small> <Price value={last.price} /></span> : <span className="worth quiet">Not for sale</span>;
}
