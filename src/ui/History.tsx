import { type ReactNode, useState } from "react";
import { explorer } from "../chain/config.ts";
import { useWallet } from "../chain/wallet.ts";
import { useCard } from "../market/cards.ts";
import { itemPath, pathOf } from "../market/paths.ts";
import type { Edition, Happening, HappeningKind, Item, State } from "../market/state.ts";
import { wordsFor } from "../market/targets.ts";
import { Art, Button, Mark, Price, useNow, Who, wallOf } from "./bits.tsx";
import { Link } from "./router.tsx";
import { ago, coins, when } from "./words.ts";

const KINDS: Record<HappeningKind, string> = {
  create: "Opened",
  mint: "Minted",
  publish: "Published",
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

/** Copies that were collected together are one line. */
interface Line {
  h: Happening;
  count: number;
  edition?: Edition;
}

function gather(state: State, happenings: Happening[]): Line[] {
  const lines: Line[] = [];
  for (const h of happenings) {
    const edition = h.how === "edition" || h.kind === "mint" ? state.piece(h.collection, h.id!)?.edition : undefined;
    const last = lines.at(-1);
    if (edition && last?.edition === edition && last.h.tx === h.tx) last.count++;
    else lines.push({ h, count: 1, edition });
  }
  return lines;
}

function title({ h, count }: Line): string {
  const copies = count > 1 ? ` ${count} copies` : "";
  if (h.how === "edition") return `Collected${copies}`;
  if (h.how === "offer") return "Offer accepted";
  if (h.how === "auction") return "Won at auction";
  if (h.kind === "list" && h.other) return "Set aside";
  return KINDS[h.kind] + (h.kind === "mint" ? copies : "");
}

interface Props {
  state: State;
  happenings: Happening[];
  withPiece?: boolean;
  /** Set where all of it is about copies of the same work, which only their numbers tell apart. */
  numbered?: boolean;
  /** How many lines there are at first. */
  most?: number;
  /** Set to offer the rest behind a button. */
  older?: boolean;
}

export function History({ state, happenings, withPiece, numbered, most = Number.POSITIVE_INFINITY, older }: Props) {
  const [shown, setShown] = useState(most);
  const lines = gather(state, happenings);
  return (
    <>
      <ol className={withPiece ? "history with-piece" : "history"}>
        {lines.slice(0, shown).map((line) => <Row key={`${line.h.key}/${line.h.kind}/${line.h.id}`} state={state} line={line} withPiece={withPiece} numbered={numbered} />)}
      </ol>
      {older && lines.length > shown && <Button onClick={() => setShown(shown + 50)}>Show older</Button>}
    </>
  );
}

function Row({ state, line, withPiece, numbered }: { state: State; line: Line } & Pick<Props, "withPiece" | "numbered">) {
  const now = useNow();
  const me = useWallet().address;
  const { h, count } = line;
  const copy = numbered && count === 1 && h.id ? state.piece(h.collection, h.id)?.number : undefined;
  const between = (from: string, word: string, to: string) => <><Who address={from} me={me} /> <span className="to">{word}</span> <Who address={to} me={me} /></>;
  let people: ReactNode = <Who address={h.who} me={me} />;
  if (h.kind === "sale" && h.how !== "edition") people = between(h.other!, "to", h.who);
  if (h.kind === "transfer") people = between(h.who, "to", h.other!);
  if (h.kind === "list" && h.other) people = between(h.who, "for", h.other);
  return (
    <li className={h.kind === "sale" ? "sale" : undefined}>
      {withPiece && <Thing state={state} line={line} />}
      <strong className="kind">{title(line)}{copy !== undefined && <Link to={itemPath(state, { collection: h.collection, id: h.id! })}>#{copy}</Link>}</strong>
      <span className="sum">{h.amount !== undefined && <>{h.low !== undefined && `${coins(h.amount)} down to `}<Price value={h.low ?? h.amount * BigInt(count)} /></>}</span>
      <span className="people">{people}</span>
      <a className="time" href={explorer("tx", h.tx)} target="_blank" rel="noreferrer" title={when(h.time)}>{ago(h.time, now)}</a>
    </li>
  );
}

const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

function Thing({ state, line: { h, count, edition } }: { state: State; line: Line }) {
  const collection = state.collections.get(h.collection)!;
  const item = count > 1 ? edition : h.id === undefined ? undefined : state.item(h.collection, h.id);
  if (item) return <ItemThing state={state} item={item} />;
  return (
    <Link to={h.offer ? `${pathOf(collection)}?tab=offers` : pathOf(collection)} className="thing">
      <Mark address={collection.address} size={56} />
      <span>{h.offer && h.offer.scope !== "any" ? <><b>{capital(wordsFor(state, h.offer))}</b><small>{collection.name}</small></> : <><b>{collection.name || "Collection"}</b><small>{h.kind === "create" ? "New collection" : "Any piece"}</small></>}</span>
    </Link>
  );
}

function ItemThing({ state, item }: { state: State; item: Item }) {
  const card = useCard(state, item);
  return (
    <Link to={itemPath(state, item)} className="thing" style={wallOf(card.wall)}>
      <Art card={card} />
      <span><b>{card.name}</b><small>{state.collections.get(item.collection)!.name}</small></span>
    </Link>
  );
}
