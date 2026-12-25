/** What an offer is for. The chain only keeps a list of numbers, so the words for it are worked out here. */
import type { Target } from "./actions.ts";
import { quickCard } from "./cards.ts";
import { covers, itemsIn } from "./queries.ts";
import type { Collection, Edition, Item, Offer, Piece, State } from "./state.ts";

/** Traits somebody looks for: any of the values of each name. */
export type Chosen = (readonly [name: string, values: string[]])[];

const have = (state: State, piece: Piece, chosen: Chosen) => {
  const { traits } = quickCard(state, piece);
  return chosen.every(([name, values]) => traits.some((t) => t.name === name && values.includes(t.value)));
};

const piecesFor = (state: State, collection: Collection, chosen: Chosen) => [...collection.pieces.values()].filter((piece) => have(state, piece, chosen));

export const piecesWith = (state: State, collection: Collection, name: string, value: string): Piece[] => piecesFor(state, collection, [[name, [value]]]);

/** Every trait of a collection with whatever has it, the frequent ones first. */
export function traitsOf(state: State, collection: Collection): { name: string; values: { value: string; items: Item[] }[] }[] {
  const names = new Map<string, Map<string, Item[]>>();
  for (const item of itemsIn(collection)) {
    for (const { name, value } of quickCard(state, item).traits) {
      const values = names.get(name) ?? new Map<string, Item[]>();
      names.set(name, values.set(value, [...(values.get(value) ?? []), item]));
    }
  }
  return [...names].map(([name, values]) => ({
    name, values: [...values].map(([value, items]) => ({ value, items })).sort((a, b) => b.items.length - a.items.length || a.value.localeCompare(b.value)),
  }));
}

export function wordsFor(state: State, offer: Offer): string {
  const collection = state.collections.get(offer.collection)!;
  if (offer.scope === "any") return `any ${collection.name || "piece"}`;
  if (offer.scope === "piece") {
    const piece = collection.pieces.get(offer.id!);
    return piece ? quickCard(state, piece).name : `#${offer.id}`;
  }
  // Whatever was minted later could not be meant.
  const there = [...collection.pieces.values()].filter((piece) => piece.minted <= offer.since);
  const meant = there.filter((piece) => covers(offer, piece.id));
  const [one] = meant;
  if (!one) return "nothing that exists";
  if (meant.length === 1) return quickCard(state, one).name;
  const all = (fits: (piece: Piece) => boolean) => meant.every(fits) && there.filter(fits).length === meant.length;
  if (one.edition && all((piece) => piece.edition === one.edition)) return `any copy of ${quickCard(state, one.edition).name}`;
  const trait = quickCard(state, one).traits.find(({ name, value }) => all((piece) => quickCard(state, piece).traits.some((t) => t.name === name && t.value === value)));
  return trait ? `any with ${trait.name}: ${trait.value}` : `any of ${meant.length} pieces`;
}

/** The same thing again, for somebody who wants to change their offer for it. */
export function targetOf(state: State, offer: Offer): Target {
  const pieces = offer.scope === "any" ? [] : [...state.collections.get(offer.collection)!.pieces.values()].filter((piece) => covers(offer, piece.id));
  return { collection: offer.collection, scope: offer.scope, pieces, words: wordsFor(state, offer), image: pieces[0] && quickCard(state, pieces[0]).small };
}

export const anyOf = (collection: Collection): Target => ({ collection: collection.address, scope: "any", words: `any ${collection.name || "piece"}` });

export function anyWith(state: State, collection: Collection, chosen: Chosen): Target {
  const pieces = piecesFor(state, collection, chosen);
  const [first] = chosen;
  const words = first && chosen.length === 1 && first[1].length === 1 ? `any with ${first[0]}: ${first[1][0]}` : `any of these ${pieces.length}`;
  return { collection: collection.address, scope: "some", pieces, words, image: pieces[0] && quickCard(state, pieces[0]).small };
}

export const anyCopyOf = (state: State, edition: Edition): Target =>
  ({ collection: edition.collection, scope: "some", pieces: edition.copies, words: `any copy of ${quickCard(state, edition).name}`, image: quickCard(state, edition).small });
