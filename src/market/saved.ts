import { edition } from "../chain/config.ts";
import { note, noted } from "../chain/notes.ts";
import { shared } from "../ui/shared.ts";

const KEY = `imago/saved/${edition}`;
const saved = shared(noted<string[]>(KEY, []));

export const useSaved = saved.use;

/** Kept in this browser and nowhere else, newest first. */
export function toggleSaved(key: string) {
  const keys = saved.get();
  const next = keys.includes(key) ? keys.filter((k) => k !== key) : [key, ...keys];
  note(KEY, next);
  saved.set(next);
}
