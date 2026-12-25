/** Two small collections by other people, for the local market only. Their pictures are drawings of a few kilobytes that fit on the chain whole. */
import type { Dice } from "./chain.ts";

export interface Neighbour {
  name: string;
  symbol: string;
  about: string;
  royaltyBps: number;
  works: Drawing[];
  edition: Drawing;
}

interface Drawing {
  name: string;
  about: string;
  traits: { name: string; value: string }[];
  svg: string;
}

const n = (value: number) => +value.toFixed(1);

const TILES: [name: string, colors: [string, string, string, string]][] = [
  ["Canal", ["#0f4c5c", "#e36414", "#fb8b24", "#f6e7cb"]],
  ["Kiosk", ["#d62839", "#f7ede2", "#1d3557", "#f6bd60"]],
  ["Ring Road", ["#1b1b1e", "#f2efe9", "#ff5a36", "#8d99ae"]],
  ["Swimming Hall", ["#a8dadc", "#1d3557", "#ffffff", "#ff6b6b"]],
  ["Greenhouse", ["#1f5c3f", "#f4d35e", "#eaf4d3", "#ee964b"]],
  ["Night Bus", ["#2b1b4d", "#ff8fa3", "#ffd6a5", "#5e60ce"]],
  ["Corner Shop", ["#f2cc8f", "#3d405b", "#e07a5f", "#81b29a"]],
  ["Depot", ["#e9e4d8", "#bc4b32", "#22333b", "#c9a26b"]],
  ["Last Stop", ["#ffcad4", "#9d0208", "#fff1e6", "#370617"]],
];

/** Quarter circles on a grid, laid like tiles until they run into each other. */
function tiles({ roll, chance }: Dice, [ground, first, second, third]: [string, string, string, string]): string {
  const [size, count] = [150, 6];
  let out = `<rect width="900" height="900" fill="${ground}"/>`;
  for (let i = 0; i < count * count; i++) {
    const [x, y] = [(i % count) * size, Math.floor(i / count) * size];
    const [a, b] = chance(0.5) ? [[x, y], [x + size, y + size]] : [[x + size, y], [x, y + size]];
    const arcs = [a!, b!].map(([cx, cy]) =>
      ([[105, first], [75, second], [45, third], [15, first]] as const).map(([r, color]) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}"/>`).join(""));
    out += `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="${x} ${y} ${size} ${size}">${roll() < 0.5 ? arcs.join("") : arcs.reverse().join("")}</svg>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 900">${out}</svg>`;
}

const SKIES: [name: string, colors: [string, string, string, string]][] = [
  ["Before Rain", ["#8ea6b4", "#dfe7e4", "#4d6a7c", "#f2c9a1"]],
  ["Heat", ["#ff7a45", "#ffd18c", "#e0356b", "#ffe9c9"]],
  ["Fog, Burning Off", ["#e9dfd2", "#c9d6df", "#ffcf9e", "#9fb4c7"]],
  ["Four in the Morning", ["#14213d", "#30518c", "#86a3c3", "#0b1020"]],
  ["Pollen", ["#f3e58a", "#b7d57a", "#fff7cf", "#e9b949"]],
  ["Storm Glass", ["#2f6f73", "#a7dbc8", "#123c45", "#e8f3df"]],
  ["Fever", ["#c81d5b", "#ff9a8b", "#6a1452", "#ffd1c1"]],
  ["First Snow", ["#dfe8f2", "#ffffff", "#aebfd6", "#f6d9d5"]],
];

/** Weather without a landscape: a few clouds of color, out of focus, under a little grain. */
function weather({ between }: Dice, [ground, ...rest]: [string, string, string, string]): string {
  const clouds = Array.from({ length: 7 }, (_, i) =>
    `<ellipse cx="${n(between(0, 900))}" cy="${n(between(0, 900))}" rx="${n(between(160, 420))}" ry="${n(between(90, 300))}" fill="${rest[i % 3]}" transform="rotate(${n(between(-40, 40))} 450 450)"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 900"><filter id="a" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="85"/></filter>` +
    `<filter id="b"><feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="2"/><feColorMatrix values="0 0 0 0 .5 0 0 0 0 .5 0 0 0 0 .5 0 0 0 1.4 -.45"/></filter>` +
    `<rect width="900" height="900" fill="${ground}"/><g filter="url(#a)">${clouds}</g><rect width="900" height="900" filter="url(#b)" opacity=".34" style="mix-blend-mode:soft-light"/></svg>`;
}

export const neighbours = (dice: Dice): Neighbour[] => [
  {
    name: "Tram Lines", symbol: "TRAM", about: "Nine floors from nine tram stops, laid from memory.", royaltyBps: 700,
    works: TILES.map(([name, colors]) => ({ name, about: "Thirty-six tiles, two ways to turn each of them.", traits: [{ name: "Tiles", value: "36" }], svg: tiles(dice, colors) })),
    edition: { name: "Timetable", about: "The floor of the depot, one tile for each tram that comes home.", traits: [{ name: "Tiles", value: "36" }], svg: tiles(dice, ["#f6e7cb", "#1b1b1e", "#d62839", "#0f4c5c"]) },
  },
  {
    name: "Soft Weather", symbol: "SOFT", about: "Skies I did not photograph in time.", royaltyBps: 500,
    works: SKIES.map(([name, colors]) => ({ name, about: "Seven clouds and a little grain.", traits: [{ name: "Clouds", value: "7" }], svg: weather(dice, colors) })),
    edition: { name: "Same Sky", about: "Everybody under it gets one.", traits: [{ name: "Clouds", value: "7" }], svg: weather(dice, ["#ffd9e8", "#8ec5ff", "#fff3b8", "#b79cff"]) },
  },
];
