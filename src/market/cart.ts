import type { Address } from "viem";
import { edition } from "../chain/config.ts";
import { note, noted } from "../chain/notes.ts";
import { shared } from "../ui/shared.ts";
import { liveListing, type Piece, type State } from "./state.ts";

const KEY = `imago/cart/${edition}`;
/** More than this does not fit in one transaction. */
export const MOST = 40;

const cart = shared(noted<string[]>(KEY, []));

function change(keys: string[]) {
  note(KEY, keys);
  cart.set(keys);
}

export const useCart = cart.use;
export const drop = (keys: string[]) => change(cart.get().filter((k) => !keys.includes(k)));
export const put = (keys: string[]) => change([...new Set([...cart.get(), ...keys])].slice(0, MOST));
export const toggle = (key: string) => (cart.get().includes(key) ? drop([key]) : put([key]));

/** What is in the cart, split into what can still be bought and what someone else was faster with. */
export function sortCart(state: State, keys: string[], now: number, me?: Address) {
  const good: Piece[] = [];
  const gone: Piece[] = [];
  for (const key of keys) {
    const [collection, id] = key.split("/") as [string, string];
    const piece = state.piece(collection, id);
    if (piece) (liveListing(state, piece, now, me) && piece.owner !== me ? good : gone).push(piece);
  }
  return { good, gone };
}
