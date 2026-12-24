import { mixed } from "../butterfly/portrait.ts";

/** What people look for, and the color that stands for it in the filter. */
export const COLORS: Record<string, string> = {
  Red: "#cf2e22", Orange: "#ef8417", Yellow: "#f2cb2e", Green: "#3fae5a", Teal: "#10a7a4", Blue: "#3059d8", Violet: "#6a35c9", Pink: "#ec86a6", Brown: "#7d4c2c", Black: "#1b1922", White: "#f1f0f4",
  Rainbow: "linear-gradient(90deg, #cf2e22, #ef8417, #f2cb2e, #3fae5a, #10a7a4, #3059d8, #6a35c9)",
};

/** Finer words for the same things, and what they look like themselves. */
const KIN: Record<string, [kin: string, hex: string]> = {
  Lime: ["Green", "#a6cc2e"], Copper: ["Orange", "#c0622d"], Pearl: ["White", "#efe7db"], Clear: ["White", "#d9e7ef"], Gray: ["White", "#94919d"], Grey: ["White", "#94919d"],
};

export const dyeOf = (word: string) => COLORS[word] ?? KIN[word]?.[1];

type Lab = [number, number, number];

function lab(hex: string): Lab {
  const [x, y, z] = [1, 3, 5].map((i) => (Number.parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2) as Lab;
  const l = Math.cbrt(0.4122 * x + 0.5363 * y + 0.0514 * z);
  const m = Math.cbrt(0.2119 * x + 0.6807 * y + 0.1074 * z);
  const s = Math.cbrt(0.0883 * x + 0.2817 * y + 0.63 * z);
  return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s];
}

const known = Object.entries(COLORS).filter(([, dye]) => dye.startsWith("#")).map(([name, hex]) => [name, lab(hex)] as const);

/** Which of them a picture belongs to: by the word its maker chose, or else by its strongest color. */
export function colorName(word: string | undefined, tint: string | undefined): string | undefined {
  const kin = word && (KIN[word]?.[0] ?? word);
  if (kin && kin in COLORS) return kin;
  if (!tint) return undefined;
  const [l, a, b] = lab(tint);
  let best: string | undefined;
  let least = Number.POSITIVE_INFINITY;
  for (const [name, [x, y, z]] of known) {
    const far = (l - x) ** 2 * 0.4 + (a - y) ** 2 + (b - z) ** 2;
    if (far < least) [best, least] = [name, far];
  }
  return best;
}

/** A wall that goes with a picture: its own color, with a lot of white in it. */
export const wallFor = (tint: string): [string, string] => [mixed(tint, "#ffffff", 0.74), mixed(tint, "#ffffff", 0.5)];
export const PLAIN_WALL: [string, string] = ["#f0eff3", "#dad8e0"];
const PALE_WALL: [string, string] = ["#f7f6f9", "#e9e7ee"];

/** The wall behind everything that has one of these colors. */
export const wallNamed = (color: string | undefined) => (color && COLORS[color]?.startsWith("#") ? wallFor(COLORS[color]) : PALE_WALL);
