/** What a piece looks like and says about itself. Ours are known when the site is built, the rest is read from the chain. */
import { useEffect, useSyncExternalStore } from "react";
import { type Hex, hexToBytes } from "viem";
import type { Portrait } from "../butterfly/portrait.ts";
import { collectionAbi } from "../chain/abi.ts";
import { recall, remember } from "../chain/cache.ts";
import { client, deployment, edition, isLocal } from "../chain/config.ts";
import { HOME } from "../site.ts";
import { shared } from "../ui/shared.ts";
import { colorName, PLAIN_WALL, wallFor } from "./colors.ts";
import { isHidden } from "./hidden.ts";
import { HOUSE, type Trait } from "./house.ts";
import type { Collection, Piece, State } from "./state.ts";
import { tintOf } from "./tint.ts";

export interface Card {
  name: string;
  about: string;
  traits: Trait[];
  /** Pictures from small to large. The same one three times when there is only one. */
  small?: string;
  medium?: string;
  large?: string;
  /** The colors it hangs in front of, in the light and out of it. */
  wall: [string, string];
  /** One of the colors people can search by. */
  color?: string;
  /** Set for butterflies that can come alive. */
  portrait?: Portrait;
  /** Set when the text or the picture could not be found, or is not shown on purpose. */
  broken?: boolean;
  hidden?: boolean;
}

interface Stored {
  name: string;
  about: string;
  traits: Trait[];
  link?: string;
  file?: Blob;
  small?: Blob;
  tint?: string;
}

const loaded = new Map<string, Card>();
const known = new Map<string, Card>();
const listeners = new Map<string, Set<() => void>>();
const base = import.meta.env.BASE_URL;

/** Anybody can open a collection that points to our pictures, so the address counts too. */
export const houseOf = (collection: Collection | undefined) =>
  collection && deployment.house.includes(collection.address) ? HOUSE.find((h) => `${HOME}art/${h.folder}/` === collection.folder) : undefined;

const own = (link: string) => (link.startsWith(HOME) ? base + link.slice(HOME.length) : link);
const traitColor = (traits: Trait[]) => traits.find((t) => /^colou?r$/i.test(t.name))?.value;

/** Everything that can be said without asking the chain. */
export function quickCard(state: State, piece: Piece): Card {
  if (isHidden(piece)) return { name: `#${piece.id}`, about: "", traits: [], wall: PLAIN_WALL, broken: true, hidden: true };
  const done = loaded.get(piece.key) ?? known.get(piece.key);
  if (done) return done;
  const collection = state.collections.get(piece.collection);
  const house = houseOf(collection);
  const entry = house?.pieces[Number(piece.id) - 1];
  if (house && entry) {
    const path = `${base}art/${house.folder}/${piece.id}`;
    const { name, about, traits, portrait } = entry;
    const card: Card = {
      name, about, traits, portrait, wall: portrait.wall.colors, color: colorName(traitColor(traits), undefined),
      small: `${path}-s.webp`, medium: `${path}-m.webp`, large: `${path}-l.webp`,
    };
    known.set(piece.key, card);
    return card;
  }
  if (piece.work) {
    const { name, about, image, traits, file } = piece.work;
    const link = file.length === 0 ? safeLink(image) : undefined;
    return { name: name || `#${piece.id}`, about, traits, small: link, medium: link, large: link, wall: PLAIN_WALL, color: colorName(traitColor(traits), undefined) };
  }
  return { name: `${collection?.name || "Piece"} #${piece.id}`, about: "", traits: [], wall: PLAIN_WALL };
}

export function useCard(state: State, piece: Piece): Card {
  const key = piece.key;
  useSyncExternalStore((listener) => {
    const set = listeners.get(key) ?? new Set();
    listeners.set(key, set.add(listener));
    return () => set.delete(listener);
  }, () => loaded.get(key));
  const card = quickCard(state, piece);
  const missing = !card.portrait && !card.hidden && !loaded.has(key);
  useEffect(() => {
    if (missing) void load(piece);
  }, [missing, key]);
  return card;
}

const asked = new Set<string>();

async function load(piece: Piece) {
  if (asked.has(piece.key)) return;
  asked.add(piece.key);
  const shelf = `card/${edition}/${piece.key}`;
  // The local chain starts over with other pieces under the same numbers.
  const stored = isLocal ? undefined : await recall<Stored>(shelf);
  if (stored) return show(piece, stored);
  try {
    const card = piece.work ? await fromWork(piece) : await fromUri(piece);
    show(piece, card);
    void remember(shelf, card);
  } catch (error) {
    if (/fetch|network|timeout|HTTP/i.test(String(error))) asked.delete(piece.key);
    settle(piece.key, { name: piece.work?.name || `#${piece.id}`, about: piece.work?.about ?? "", traits: piece.work?.traits ?? [], wall: PLAIN_WALL, broken: true });
  }
}

function show(piece: Piece, { name, about, traits, link, file, small, tint }: Stored) {
  const large = file ? URL.createObjectURL(file) : link;
  settle(piece.key, {
    name, about, traits, small: small ? URL.createObjectURL(small) : large, medium: large, large,
    wall: tint ? wallFor(tint) : PLAIN_WALL, color: colorName(traitColor(traits), tint), broken: !large,
  });
}

const arrivals = shared(0);
let told = false;

/** Grows when pictures have come in and may have brought a color with them, a few times a second at most. */
export const useArrivals = arrivals.use;

function settle(key: string, card: Card) {
  loaded.set(key, card);
  for (const listener of listeners.get(key) ?? []) listener();
  if (told) return;
  told = true;
  setTimeout(() => {
    told = false;
    arrivals.set(arrivals.get() + 1);
  }, 250);
}

async function fromWork(piece: Piece): Promise<Stored> {
  const { name, about, image, traits, file } = piece.work!;
  const words = { name, about, traits };
  if (file.length === 0) return { ...words, link: safeLink(image) };
  const parts = await Promise.all(file.map((address) => client.getCode({ address })));
  // The first byte of a stored part stops it from ever being run as a program.
  const blob = new Blob(parts.map((code) => hexToBytes(code as Hex).slice(1)), { type: /^image\/[\w.+-]+$/.test(image) ? image : "image/webp" });
  return { ...words, file: blob, tint: await tintOf(blob) };
}

async function fromUri(piece: Piece): Promise<Stored> {
  const uri = await client.readContract({ address: piece.collection, abi: collectionAbi, functionName: "tokenURI", args: [BigInt(piece.id)] });
  const answer = await fetch(uri.startsWith("data:") ? uri : safeLink(uri)!);
  const json = await answer.json();
  const traits = Array.isArray(json.attributes)
    ? json.attributes.filter((t: { value?: unknown }) => t?.value !== undefined).map((t: { trait_type?: string; value: unknown }) => ({ name: String(t.trait_type ?? "Trait"), value: String(t.value) }))
    : [];
  const words = { name: String(json.name || `#${piece.id}`), about: String(json.description ?? ""), traits };
  const image = String(json.image ?? json.image_url ?? "");
  if (!image.startsWith("data:image/")) return { ...words, link: safeLink(image) };
  const file = await (await fetch(image)).blob();
  return { ...words, file, tint: await tintOf(file) };
}

/** Only links a picture can safely come from. */
function safeLink(link: string): string | undefined {
  if (link.startsWith("ipfs://")) return `https://ipfs.io/ipfs/${link.slice(7).replace(/^ipfs\//, "")}`;
  if (/^data:image\//.test(link) || /^https?:\/\//.test(link)) return own(link);
  return undefined;
}

/** The piece whose picture and color stand for the whole collection. */
export function faceOf(collection: Collection): Piece | undefined {
  const house = houseOf(collection);
  return (house && collection.pieces.get(String(house.cover))) ?? collection.pieces.values().next().value;
}
