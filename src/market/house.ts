/** Our own collections. The site knows them by heart, and scripts/metadata.ts writes the same words into the files the chain points to. */
import { CLOSEUPS } from "../butterfly/closeups.ts";
import { KALEIDOSCOPE, type Specimen } from "../butterfly/kaleidoscope.ts";
import { MANY } from "../butterfly/many.ts";
import { closeup, type Portrait, portrait } from "../butterfly/portrait.ts";
import type { Family } from "../butterfly/shape.ts";
import { HOME } from "../site.ts";

export interface Trait {
  name: string;
  value: string;
}

export interface HousePiece {
  name: string;
  about: string;
  traits: Trait[];
  portrait: Portrait;
}

export interface House {
  folder: string;
  name: string;
  symbol: string;
  about: string;
  royaltyBps: number;
  /** The piece that stands for the whole collection. */
  cover: string;
  pieces: HousePiece[];
  /** Works with several copies. */
  editions?: HousePiece[];
}

const WINGS: Record<Family, string> = {
  vanessa: "Brushfoot", morpho: "Morpho", papilio: "Swallowtail", ornithoptera: "Birdwing", greta: "Glasswing", urania: "Sunset moth",
};

const alive = (one: Specimen): HousePiece => ({
  name: one.name,
  about: one.about,
  traits: [{ name: "Color", value: one.color }, { name: "Pattern", value: one.pattern }, { name: "Wings", value: WINGS[one.family] }],
  portrait: portrait(one),
});

export const HOUSE: House[] = [
  {
    folder: "kaleidoscope",
    name: "Kaleidoscope",
    symbol: "KLDS",
    about: "Twenty-four butterflies, painted scale by scale. They are alive: hold the pointer over one and it opens its wings.",
    royaltyBps: 500,
    cover: "1",
    pieces: KALEIDOSCOPE.map(alive),
  },
  {
    folder: "under-glass",
    name: "Under Glass",
    symbol: "GLASS",
    about: "Twelve places on the wings of Kaleidoscope, from so near that every scale can be counted. Move the light and the colors move with it.",
    royaltyBps: 500,
    cover: "8",
    pieces: CLOSEUPS.map((view) => ({
      name: view.name,
      about: view.about,
      traits: [{ name: "Color", value: view.color }, { name: "Subject", value: view.subject }, { name: "Taken from", value: KALEIDOSCOPE[view.of - 1]!.name }],
      portrait: closeup(view),
    })),
  },
  {
    folder: "many-of-a-kind",
    name: "Many of a Kind",
    symbol: "MANY",
    about: "Butterflies that never come alone. All copies of one look the same, and each has a number of its own.",
    royaltyBps: 500,
    cover: "edition-1",
    pieces: [],
    editions: MANY.map(alive),
  },
];

/** What the chain is told about a work whose picture stays with this site. */
export const workOf = ({ folder }: House, { name, about, traits }: HousePiece, id: string) => ({ name, description: about, image: `${HOME}art/${folder}/${id}-l.webp`, traits });
