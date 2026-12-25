import { useWallet } from "../chain/wallet.ts";
import { buy } from "../market/actions.ts";
import { useCard } from "../market/cards.ts";
import { toggle, useCart } from "../market/cart.ts";
import { piecePath } from "../market/paths.ts";
import { liveListing, phaseOf, type Piece, type State, topBid } from "../market/state.ts";
import { awake } from "./Alive.tsx";
import { Art, Countdown, Icon, Price, wallOf } from "./bits.tsx";
import { Flying, takeOff } from "./flight.tsx";
import { panel } from "./panels.ts";
import { Link, usePlace } from "./router.tsx";
import { Save } from "./Tools.tsx";
import { span } from "./words.ts";

interface Props {
  state: State;
  piece: Piece;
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
  const me = useWallet().address;
  const { go } = usePlace();
  const inCart = useCart().includes(piece.key);
  const listing = liveListing(state, piece, now);
  const auction = piece.auction && phaseOf(piece.auction, now) !== "over" ? piece.auction : undefined;
  const path = piecePath(state, piece);
  const fly = () => takeOff(`${spot}|${piece.key}`);

  const buyNow = () => {
    if (me) void buy([{ piece, name: card.name, image: card.small }]);
    else panel.set("wallet");
  };

  return (
    <article className={`card ${picked ? "picked" : ""}`} style={wallOf(card.wall)}>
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
        {auction && <span className="chip">{auction.endsAt ? <Countdown endsAt={auction.endsAt} /> : `${span(auction.duration)} from the first bid`}</span>}
        {onPick ? <span className="tick">{picked && <Icon name="check" />}</span> : <Save pieceKey={piece.key} className="card-save" />}
        {!onPick && piece.owner !== me && (listing || auction) && (
          <div className="card-acts">
            {listing ? (
              <>
                <button type="button" onClick={buyNow}>Buy now</button>
                <button type="button" className={inCart ? "add in" : "add"} aria-label={inCart ? "Take out of the cart" : "Put in the cart"} onClick={() => toggle(piece.key)}><Icon name={inCart ? "check" : "bag"} /></button>
              </>
            ) : <button type="button" onClick={() => { fly(); go(path); }}>Place a bid</button>}
          </div>
        )}
      </div>
      <div className="card-text">
        <h3><Link to={path} onClick={fly}>{card.name}</Link></h3>
        <Worth piece={piece} price={listing?.price} now={now} />
        {!hideSet && <p>{state.collections.get(piece.collection)?.name || "Unnamed"}</p>}
      </div>
    </article>
  );
}

/** The one number that matters about a piece right now. */
function Worth({ piece, price, now }: { piece: Piece; price?: bigint; now: number }) {
  const { auction } = piece;
  if (auction) {
    const top = topBid(auction);
    if (phaseOf(auction, now) === "over") return <span className="worth quiet">Auction over</span>;
    return <span className="worth"><small>{top ? "Bid" : "From"}</small> <Price value={top?.amount ?? auction.reserve} /></span>;
  }
  if (price !== undefined) return <span className="worth"><Price value={price} /></span>;
  const last = piece.sales.at(-1);
  return last ? <span className="worth quiet"><small>Last</small> <Price value={last.price} /></span> : <span className="worth quiet">Not for sale</span>;
}
