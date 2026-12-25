import { useCard } from "../market/cards.ts";
import { itemPath } from "../market/paths.ts";
import type { Item, State } from "../market/state.ts";
import { Art, wallOf } from "./bits.tsx";
import { Link } from "./router.tsx";

/** A row of small pictures, and in words how many more there are. */
export function Few({ state, items, most }: { state: State; items: Item[]; most: number }) {
  return (
    <ul className="few">
      {items.slice(0, most).map((item) => <li key={item.key}><One state={state} item={item} /></li>)}
      {items.length > most && <li className="few-more">and {items.length - most} more</li>}
    </ul>
  );
}

function One({ state, item }: { state: State; item: Item }) {
  const card = useCard(state, item);
  return <Link to={itemPath(state, item)} data-tip={card.name} aria-label={card.name} style={wallOf(card.wall)}><Art card={card} /></Link>;
}
