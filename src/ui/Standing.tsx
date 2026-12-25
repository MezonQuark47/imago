import { useWallet } from "../chain/wallet.ts";
import { askOf, DAY, freshOf, opensAt } from "../market/queries.ts";
import { type Edition, isEdition, isSoldOut, type Item, type State } from "../market/state.ts";
import { Countdown, Price } from "./bits.tsx";
import { many, moment } from "./words.ts";

/** What it costs, or why it cannot be bought right now. */
export function Standing({ state, item, now }: { state: State; item: Item; now: number }) {
  const me = useWallet().address;
  const price = askOf(state, item, now, me);
  if (price !== undefined) return <Price value={price} />;
  const opens = opensAt(state, item, now, me);
  if (opens !== undefined) return <i>Opens {moment(opens, now)}</i>;
  if (isEdition(item)) return <i>{isSoldOut(item) ? "All collected" : "No copy for sale"}</i>;
  return <i>{item.auction ? "In an auction" : "Not for sale"}</i>;
}

export const copies = (n: number) => many(n, "copy", "copies");

/** How many copies are left, or how long one can still get one. */
export function Left({ edition, now }: { edition: Edition; now: number }) {
  const { limit, closesAt, copies: { length } } = edition;
  if (isSoldOut(edition)) return <>All {limit} collected</>;
  if (freshOf(edition, now) === undefined) return <>{copies(length)}</>;
  if (closesAt !== undefined && (limit === undefined || closesAt - now < 2 * DAY)) return <>Open for <Countdown endsAt={closesAt} /></>;
  return <>{limit! - length} of {limit} left</>;
}
