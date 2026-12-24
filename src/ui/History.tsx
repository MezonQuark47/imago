import type { ReactNode } from "react";
import { explorer } from "../chain/config.ts";
import { useWallet } from "../chain/wallet.ts";
import { useCard } from "../market/cards.ts";
import { pathOf, piecePath } from "../market/paths.ts";
import type { Happening, HappeningKind, State } from "../market/state.ts";
import { Art, Mark, Price, useNow, Who, wallOf } from "./bits.tsx";
import { Link } from "./router.tsx";
import { ago, when } from "./words.ts";

const KINDS: Record<HappeningKind, string> = {
  create: "Opened",
  mint: "Minted",
  list: "Listed",
  unlist: "Taken off sale",
  sale: "Sold",
  transfer: "Sent",
  offer: "Offer",
  withdraw: "Offer taken back",
  auction: "Auction",
  cancel: "Auction cancelled",
  bid: "Bid",
};

function title(h: Happening): string {
  if (h.kind === "sale" && h.how === "offer") return "Offer accepted";
  if (h.kind === "sale" && h.how === "auction") return "Won at auction";
  if (h.kind === "offer" && !h.id) return "Collection offer";
  return KINDS[h.kind];
}

export function History({ state, happenings, withPiece }: { state: State; happenings: Happening[]; withPiece?: boolean }) {
  return (
    <ol className={withPiece ? "history with-piece" : "history"}>
      {happenings.map((h) => <Row key={`${h.key}/${h.kind}/${h.id}`} state={state} h={h} withPiece={withPiece} />)}
    </ol>
  );
}

function Row({ state, h, withPiece }: { state: State; h: Happening; withPiece?: boolean }) {
  const now = useNow();
  const me = useWallet().address;
  let people: ReactNode = <Who address={h.who} me={me} />;
  if (h.kind === "sale") people = <><Who address={h.other!} me={me} /> <span className="to">to</span> <Who address={h.who} me={me} /></>;
  if (h.kind === "transfer") people = <><Who address={h.who} me={me} /> <span className="to">to</span> <Who address={h.other!} me={me} /></>;
  return (
    <li className={h.kind}>
      {withPiece && <Thing state={state} h={h} />}
      <strong className="kind">{title(h)}</strong>
      <span className="sum">{h.amount !== undefined && <Price value={h.amount} />}</span>
      <span className="people">{people}</span>
      <a className="time" href={explorer("tx", h.tx)} target="_blank" rel="noreferrer" title={when(h.time)}>{ago(h.time, now)}</a>
    </li>
  );
}

function Thing({ state, h }: { state: State; h: Happening }) {
  const collection = state.collections.get(h.collection)!;
  const piece = h.id === undefined ? undefined : collection.pieces.get(h.id);
  if (piece) return <PieceThing state={state} h={h} />;
  return (
    <Link to={pathOf(collection)} className="thing">
      <Mark address={collection.address} size={56} />
      <span><b>{collection.name || "Collection"}</b><small>{h.kind === "create" ? "New collection" : "Any piece"}</small></span>
    </Link>
  );
}

function PieceThing({ state, h }: { state: State; h: Happening }) {
  const collection = state.collections.get(h.collection)!;
  const piece = collection.pieces.get(h.id!)!;
  const card = useCard(state, piece);
  return (
    <Link to={piecePath(state, piece)} className="thing" style={wallOf(card.wall)}>
      <Art card={card} />
      <span><b>{card.name}</b><small>{collection.name}</small></span>
    </Link>
  );
}
