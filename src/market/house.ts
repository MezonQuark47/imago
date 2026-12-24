/** Our own two collections. The site knows them by heart, and scripts/metadata.ts writes the same words into the files the chain points to. */
import { CLOSEUPS } from "../butterfly/closeups.ts";
import { KALEIDOSCOPE } from "../butterfly/kaleidoscope.ts";
import { closeup, type Portrait, portrait } from "../butterfly/portrait.ts";
import type { Family } from "../butterfly/shape.ts";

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
  /** Number of the piece that stands for the whole collection. */
  cover: number;
  pieces: HousePiece[];
}

const WINGS: Record<Family, string> = {
  vanessa: "Brushfoot", morpho: "Morpho", papilio: "Swallowtail", ornithoptera: "Birdwing", greta: "Glasswing", urania: "Sunset moth",
};

export const HOUSE: House[] = [
  {
    folder: "kaleidoscope",
    name: "Kaleidoscope",
    symbol: "KLDS",
    about: "Twenty-four butterflies, painted scale by scale. They are alive: hold the pointer over one and it opens its wings.",
    royaltyBps: 500,
    cover: 1,
    pieces: KALEIDOSCOPE.map((one) => ({
      name: one.name,
      about: one.about,
      traits: [{ name: "Color", value: one.color }, { name: "Pattern", value: one.pattern }, { name: "Wings", value: WINGS[one.family] }],
      portrait: portrait(one),
    })),
  },
  {
    folder: "under-glass",
    name: "Under Glass",
    symbol: "GLASS",
    about: "Twelve places on the wings of Kaleidoscope, from so near that every scale can be counted. Move the light and the colors move with it.",
    royaltyBps: 500,
    cover: 8,
    pieces: CLOSEUPS.map((view) => ({
      name: view.name,
      about: view.about,
      traits: [{ name: "Color", value: view.color }, { name: "Subject", value: view.subject }, { name: "Taken from", value: KALEIDOSCOPE[view.of - 1]!.name }],
      portrait: closeup(view),
    })),
  },
];
