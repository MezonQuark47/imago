import { type ReactNode, useEffect, useMemo, useState } from "react";
import type { Address } from "viem";
import { seconds } from "../chain/clock.ts";
import { note, noted } from "../chain/notes.ts";
import { useWallet } from "../chain/wallet.ts";
import { cancelOffer, settleAuction } from "../market/actions.ts";
import { namePiece, quickCard, useCard } from "../market/cards.ts";
import { type News, type NewsKind, newsFor, waits } from "../market/news.ts";
import { itemPath, pathOf } from "../market/paths.ts";
import { DAY } from "../market/queries.ts";
import { useSaved } from "../market/saved.ts";
import type { Item, State } from "../market/state.ts";
import { useMarket } from "../market/store.ts";
import { wordsFor } from "../market/targets.ts";
import { Art, Button, Icon, Mark, Price, useBusy, useNow } from "./bits.tsx";
import { panel } from "./panels.ts";
import { Link } from "./router.tsx";
import { Sheet } from "./Sheet.tsx";
import { shared } from "./shared.ts";
import { ago } from "./words.ts";

const SEEN = "imago/seen";
const MOST = 60;
const seen = shared(noted<Record<string, number>>(SEEN, {}));

function look(me: Address) {
  const next = { ...seen.get(), [me]: seconds() };
  note(SEEN, next);
  seen.set(next);
}

export function useNews() {
  const { state, version } = useMarket();
  const me = useWallet().address;
  const now = useNow();
  const saved = useSaved();
  const looked = seen.use()[me ?? ""];
  return useMemo(() => {
    const news = me ? newsFor(state, me, now, saved).slice(0, MOST) : [];
    // Nobody is greeted with everything that ever happened.
    const since = looked ?? now - DAY;
    return { state, news, since, fresh: news.filter((n) => n.time > since).length };
  }, [state, version, me, now, saved, looked]);
}

export function Bell() {
  const { fresh } = useNews();
  return (
    <button type="button" className="icon-button bag" aria-label={fresh ? `News, ${fresh} unread` : "News"} data-tip="News" onClick={() => panel.set("news")}>
      <Icon name="bell" />{fresh > 0 && <span key={fresh}>{fresh}</span>}
    </button>
  );
}

export const NewsSheet = () => <Sheet name="news" title="News"><Everything /></Sheet>;

function Everything() {
  const { state, news, since } = useNews();
  const me = useWallet().address;
  // What was unread when the panel opened stays marked until it is closed.
  const [before] = useState(since);
  useEffect(() => {
    if (me) look(me);
  }, [me]);
  const open = news.filter(waits);
  const rest = news.filter((n) => !waits(n));
  if (news.length === 0) {
    return (
      <div className="sheet-empty">
        <p>Nothing yet. Sales, offers and bids that concern you show up here.</p>
        <Link to="/explore" className="button main">See what is for sale</Link>
      </div>
    );
  }
  return (
    <>
      {open.length > 0 && <><h3 className="news-part">Waiting for you</h3><NewsList state={state} news={open} since={before} /></>}
      {rest.length > 0 && <>{open.length > 0 && <h3 className="news-part">Lately</h3>}<NewsList state={state} news={rest} since={before} /></>}
    </>
  );
}

export const NewsList = ({ state, news, since }: { state: State; news: News[]; since: number }) => (
  <ul className="news">{news.map((one) => <Row key={one.key} state={state} news={one} fresh={one.time > since} />)}</ul>
);

const SAYS: Record<NewsKind, (name: ReactNode, price: ReactNode, news: News) => ReactNode> = {
  won: (name, price) => <>You won {name} for {price}.</>,
  ended: (name, price) => <>The auction of {name} is over. The highest bid is {price}.</>,
  expired: (name, price) => <>Nobody took your offer for {name} in time. {price} can come back to you.</>,
  outbid: (name, price) => <>Somebody went over your bid for {name}, to {price}.</>,
  offered: (name, price) => <>Somebody offers {price} for {name}.</>,
  taken: (name, price) => <>Your offer of {price} was accepted. {name} is yours.</>,
  got: (name, price) => <>{name} is yours. You won it for {price}.</>,
  sold: (name, price) => <>{name} was sold for {price}.</>,
  collected: (name, price, { count }) => <>{count === 1 ? "A copy" : `${count} copies`} of {name} {count === 1 ? "was" : "were"} collected for {price}.</>,
  lapsed: (name) => <>{name} is no longer for sale. The time for it ran out.</>,
  aside: (name, price) => <>Somebody set {name} aside for you. It costs {price}.</>,
  opened: (name, price, { piece }) => (piece?.auction ? <>The auction of {name} is open. It starts at {price}.</> : <>You can buy {name} now, for {price}.</>),
};

function Row({ state, news, fresh }: { state: State; news: News; fresh: boolean }) {
  const { kind, piece, edition, offer, amount, time } = news;
  const collection = state.collections.get(news.collection)!;
  const now = useNow();
  const [busy, run] = useBusy();
  const item = piece ?? edition;
  const name = item ? quickCard(state, item).name : wordsFor(state, offer!);
  const thing = piece && namePiece(state, piece);
  return (
    <li className={fresh ? "fresh" : ""}>
      <Link to={item ? itemPath(state, item) : `${pathOf(collection)}?tab=offers`}>
        {item ? <Picture state={state} piece={item} /> : <Mark address={collection.address} size={56} />}
        <span><span>{SAYS[kind](<b>{name}</b>, <Price value={amount} />, news)}</span><small>{ago(time, now)}</small></span>
      </Link>
      {kind === "won" && <Button look="main" className="small" busy={busy} onClick={() => run(() => settleAuction(thing!))}>Take it home</Button>}
      {kind === "ended" && <Button look="main" className="small" busy={busy} onClick={() => run(() => settleAuction(thing!))}>Close it and be paid</Button>}
      {kind === "expired" && <Button look="main" className="small" busy={busy} onClick={() => run(() => cancelOffer(offer!))}>Take it back</Button>}
    </li>
  );
}

const Picture = ({ state, piece }: { state: State; piece: Item }) => <Art card={useCard(state, piece)} />;
