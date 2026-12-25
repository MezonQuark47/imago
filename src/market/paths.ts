import { deployment, lower } from "../chain/config.ts";
import { HOME } from "../site.ts";
import type { Collection, Item, State } from "./state.ts";

const ART = `${HOME}art/`;

/** Our own collections have a short address on the site, all others are known by their contract. */
export function slugOf(collection: Collection): string {
  if (deployment.house.includes(collection.address) && collection.folder.startsWith(ART)) return collection.folder.slice(ART.length, -1);
  return collection.address;
}

export const pathOf = (collection: Collection) => `/c/${slugOf(collection)}`;

export function itemPath(state: State, item: Pick<Item, "collection" | "id">) {
  const collection = state.collections.get(item.collection);
  return `/c/${collection ? slugOf(collection) : item.collection}/${item.id}`;
}

export function findCollection(state: State, slug: string): Collection | undefined {
  return state.collections.get(lower(slug)) ?? [...state.collections.values()].find((c) => slugOf(c) === slug);
}
