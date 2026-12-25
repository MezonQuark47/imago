import { useMemo, useState } from "react";
import { useWallet } from "../chain/wallet.ts";
import { useCard } from "../market/cards.ts";
import { piecePath } from "../market/paths.ts";
import { holdersOf } from "../market/queries.ts";
import type { Collection, Piece, State } from "../market/state.ts";
import { useMarket } from "../market/store.ts";
import { Art, Button, Who, wallOf } from "./bits.tsx";
import { Link } from "./router.tsx";
import { many, percent } from "./words.ts";

const ROW = 14;
const STEP = 40;

/** Everybody who has something from a collection. How much is not a bar but the pieces themselves. */
export function Owners({ state, collection }: { state: State; collection: Collection }) {
  const { version } = useMarket();
  const me = useWallet().address;
  const [shown, setShown] = useState(STEP);
  const holders = useMemo(() => holdersOf(collection), [collection, version]);
  const all = collection.pieces.size;
  const most = holders[0]?.pieces.length ?? 0;
  return (
    <>
      <p className="lead owners-lead">{many(all, "piece")} in {many(holders.length, "wallet")}. {holders.length > 1 && `The fullest one holds ${most} of them, ${percent(most / all)}.`}</p>
      <ol className="holders">
        {holders.slice(0, shown).map(({ who, pieces }) => (
          <li key={who}>
            <Who address={who} me={me} size={40} />
            <ul>
              {pieces.slice(0, ROW).map((piece) => <li key={piece.key}><Held state={state} piece={piece} /></li>)}
              {pieces.length > ROW && <li className="holders-more">and {pieces.length - ROW} more</li>}
            </ul>
            <strong>{many(pieces.length, "piece")}</strong>
            <span>{percent(pieces.length / all)}</span>
          </li>
        ))}
      </ol>
      {holders.length > shown && <Button onClick={() => setShown(shown + STEP * 2)}>Show more</Button>}
    </>
  );
}

function Held({ state, piece }: { state: State; piece: Piece }) {
  const card = useCard(state, piece);
  return <Link to={piecePath(state, piece)} data-tip={card.name} aria-label={card.name} style={wallOf(card.wall)}><Art card={card} /></Link>;
}
