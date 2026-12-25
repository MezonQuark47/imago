import { useWallet } from "../chain/wallet.ts";
import { useCard } from "../market/cards.ts";
import { itemPath } from "../market/paths.ts";
import { dealOf, opensAt } from "../market/queries.ts";
import { isEdition, type Item, type State } from "../market/state.ts";
import { Art, Countdown, Price, wallOf } from "../ui/bits.tsx";
import { Flying, takeOff } from "../ui/flight.tsx";
import { Link } from "../ui/router.tsx";
import { copies } from "../ui/Standing.tsx";
import { TellMe } from "../ui/Tools.tsx";
import { moment, span } from "../ui/words.ts";

/** Something one can buy or bid on later, with the time until then. */
export function Soon({ state, item, now }: { state: State; item: Item; now: number }) {
  const card = useCard(state, item);
  const me = useWallet().address;
  const deal = dealOf(state, item, now, me);
  const opens = opensAt(state, item, now, me);
  if (!deal || opens === undefined) return null;
  const kind = isEdition(item) ? (item.limit ? copies(item.limit) : `As many copies as are wanted, for ${span(item.closesAt! - opens)}`) : "reserve" in deal ? "An auction" : "There is only one";
  return (
    <article className="soon" style={wallOf(card.wall)}>
      <Link to={itemPath(state, item)} className="soon-picture" aria-label={card.name} onClick={() => takeOff(`soon|${item.key}`)}>
        <Flying spot="soon" pieceKey={item.key}><div className={card.portrait && !card.portrait.near ? "soon-art open" : "soon-art"}><Art card={card} size="medium" /></div></Flying>
      </Link>
      <div>
        <h3><Link to={itemPath(state, item)}>{card.name}</Link></h3>
        <p>{kind}, from <Price value={"reserve" in deal ? deal.reserve : deal.price} /></p>
        <strong className="soon-clock"><Countdown endsAt={opens} /></strong>
        <p>Opens {moment(opens, now)}</p>
        <TellMe pieceKey={item.key} className="small" />
      </div>
    </article>
  );
}
