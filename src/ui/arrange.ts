/** Where every butterfly of the swarm sits, for each way to put them in order. All lengths are pixels. */
import type { Perch } from "../butterfly/swarm.ts";

export type Order = "number" | "price" | "color" | "wings";
export const ORDERS: readonly (readonly [Order, string])[] = [["number", "Number"], ["price", "Price"], ["color", "Color"], ["wings", "Wings"]];

/** Each order hangs on a wall of its own. The first one takes the wall that is already there. */
export const WALLS: Record<Order, [string, string] | undefined> = {
  number: undefined,
  price: ["#fbe9df", "#eec4ad"],
  color: ["#fbfafd", "#e1dfe9"],
  wings: ["#e6f0e8", "#b5d2be"],
};

export interface Seat {
  key: string;
  price?: number;
  color?: string;
  wings?: string;
  /** Between -1 and 1, always the same for the same butterfly. */
  luck: number;
}

export interface Room {
  width: number;
  height: number;
  top: number;
  bottom: number;
  side: number;
}

export interface Mark {
  text: string;
  count?: number;
  x: number;
  y: number;
  kind: "tick" | "group" | "rest";
}

export interface Plan {
  perches: Map<string, Perch>;
  marks: Mark[];
  /** The line under a price axis. */
  axis?: { y: number; from: number; to: number };
}

/** Of a cell on the sheet, the wings fill about this much. */
const WIDE = 0.84;
const HIGH = 0.68;

const HUES = ["Red", "Orange", "Yellow", "Green", "Teal", "Blue", "Violet", "Pink"];

export function arrange(order: Order, seats: Seat[], room: Room): Plan {
  if (seats.length === 0 || room.width < 10) return { perches: new Map(), marks: [] };
  return { number: byNumber, price: byPrice, color: byColor, wings: byWings }[order](seats, room);
}

/** The number of columns that leaves the most room for each of them. */
function columnsFor(count: number, width: number, height: number, label: number) {
  let best = { columns: 1, size: 0 };
  for (let columns = 1; columns <= count; columns++) {
    const size = Math.min(width / columns / WIDE, (height / Math.ceil(count / columns) - label) / HIGH);
    if (size > best.size) best = { columns, size };
  }
  return best;
}

function byNumber(seats: Seat[], { width, height, top, bottom, side }: Room): Plan {
  const [w, h] = [width - side * 2, height - top - bottom];
  const { columns, size } = columnsFor(seats.length, w, h, 58);
  const rows = Math.ceil(seats.length / columns);
  const perches = new Map(seats.map(({ key, luck }, i): [string, Perch] => {
    const row = Math.floor(i / columns);
    const inRow = Math.min(columns, seats.length - row * columns);
    return [key, {
      x: side + ((i % columns) + 0.5 + (row > 0 && inRow < columns ? 0 : (columns - inRow) / 2)) * (w / columns),
      y: top + (row + 0.5) * (h / rows) - 22,
      size: Math.min(size * 0.97, 300),
      heading: luck * 0.13,
    }];
  }));
  return { perches, marks: [] };
}

/** Round steps of 1, 2 or 5 that divide a stretch into about `parts` pieces. */
export function roundStep(length: number, parts: number): number {
  const rough = Math.max(length, 1e-9) / parts;
  const power = 10 ** Math.floor(Math.log10(rough));
  return [1, 2, 5, 10].map((n) => n * power).find((n) => n >= rough)!;
}

function byPrice(seats: Seat[], room: Room): Plan {
  const { width, height, top, bottom, side } = room;
  const priced = seats.filter((s) => s.price !== undefined).sort((a, b) => a.price! - b.price!);
  const rest = seats.filter((s) => s.price === undefined);
  const line = height - bottom - 34;
  const perches = new Map<string, Perch>();
  const marks: Mark[] = [];

  const aside = rest.length > 0 && priced.length > 0 ? Math.min(250, width * 0.16) : 0;
  if (rest.length > 0) {
    const part = { width: aside || width - side * 2, height: line - top - 40 };
    const { columns, size } = columnsFor(rest.length, part.width, part.height, 8);
    const rows = Math.ceil(rest.length / columns);
    rest.forEach(({ key, luck }, i) => perches.set(key, {
      x: width - side - part.width + ((i % columns) + 0.5) * (part.width / columns), y: top + (Math.floor(i / columns) + 0.5) * (part.height / rows), size: Math.min(size, 150), heading: luck * 0.3,
    }));
    marks.push({ text: "Not for sale", count: rest.length, x: width - side - part.width / 2, y: line + 14, kind: "rest" });
  }
  if (priced.length === 0) return { perches, marks };

  const [from, to] = [side, width - side - aside - (aside ? 40 : 0)];
  const [low, high] = [priced[0]!.price!, priced.at(-1)!.price!];
  const step = roundStep(high - low || high, Math.max(3, Math.round((to - from) / 210)));
  const [first, last] = [Math.floor(low / step + 1e-6) * step, Math.max(Math.ceil(high / step - 1e-6) * step, low + step)];
  const at = (price: number) => from + 70 + ((price - first) / (last - first)) * (to - from - 140);
  for (let i = 0; first + i * step <= last + 1e-6; i++) {
    const price = +(first + i * step).toPrecision(6);
    marks.push({ text: i === 0 ? `${price} AGLS` : String(price), x: at(price), y: line + 14, kind: "tick" });
  }

  let size = Math.min(210, Math.sqrt(((width - side * 2 - aside) * (line - top)) / priced.length));
  let rows = pile(priced.map((s) => at(s.price!)), size, (line - 24 - top) / 2);
  while (rows.crowded && size > 84) rows = pile(priced.map((s) => at(s.price!)), size -= 8, (line - 24 - top) / 2);
  priced.forEach(({ key, price, luck }, i) => perches.set(key, { x: at(price!), y: (top + line - 24) / 2 + rows.off[i]!, size, heading: luck * 0.36 }));
  return { perches, marks, axis: { y: line, from, to } };
}

/** Each goes as near to the middle line as the ones before it allow. */
function pile(xs: number[], size: number, half: number) {
  const off: number[] = [];
  let crowded = false;
  for (const [i, x] of xs.entries()) {
    let [best, most] = [0, -1];
    for (let k = 0; k <= 120 && most < 1; k++) {
      const y = Math.ceil(k / 2) * (k % 2 === i % 2 ? 1 : -1) * 6;
      if (Math.abs(y) > half - size * HIGH * 0.5) continue;
      const free = Math.min(1, ...off.map((other, n) => Math.hypot((xs[n]! - x) / (size * WIDE * 0.96), (other - y) / (size * HIGH * 0.98))));
      if (free > most) [best, most] = [y, free];
    }
    crowded ||= most < 0.94;
    off.push(best);
  }
  return { off, crowded };
}

/** Points at equal distances along an ellipse, starting at the top. */
function around(count: number, a: number, b: number): [x: number, y: number, normal: number][] {
  const steps = 720;
  const path = Array.from({ length: steps + 1 }, (_, i) => (i / steps) * Math.PI * 2).map((t) => [a * Math.sin(t), -b * Math.cos(t), t] as const);
  const lengths = [0];
  for (let i = 1; i <= steps; i++) lengths.push(lengths[i - 1]! + Math.hypot(path[i]![0] - path[i - 1]![0], path[i]![1] - path[i - 1]![1]));
  return Array.from({ length: count }, (_, i) => {
    const [x, y, t] = path[lengths.findIndex((l) => l >= (i / count) * lengths[steps]!)]!;
    return [x, y, Math.atan2(-Math.sin(t) * b, Math.cos(t) * a)];
  });
}

/** Strong colors in the order of the rainbow around the outside, the quiet ones within. */
function byColor(seats: Seat[], { width, height, top, bottom, side }: Room): Plan {
  const hue = (s: Seat) => HUES.indexOf(s.color ?? "");
  const outer = seats.filter((s) => hue(s) >= 0).sort((a, b) => hue(a) - hue(b));
  const inner = seats.filter((s) => hue(s) < 0).sort((a, b) => (a.color ?? "").localeCompare(b.color ?? ""));
  const [cx, cy] = [width / 2, (top + height - bottom) / 2];
  const high = (height - top - bottom) / 2;
  const wide = Math.min(width / 2 - side, high * 2);
  const round = (a: number, b: number) => Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
  let size = 260;
  for (; size > 40; size -= 4) {
    const [a, b] = [wide - size * 0.4, high - size * 0.36];
    const [c, d] = [a - size * 0.78, b - size * 0.74];
    if (b > size * 0.5 && round(a, b) >= outer.length * size * 0.86 && (inner.length < 2 || (d > size * 0.2 && round(c, d) >= inner.length * size * 0.86))) break;
  }
  const [a, b] = [wide - size * 0.4, high - size * 0.36];
  const perches = new Map<string, Perch>();
  const seat = (list: Seat[], rx: number, ry: number) => around(list.length, rx, ry).forEach(([x, y, normal], i) => perches.set(list[i]!.key, { x: cx + x, y: cy + y, size, heading: normal }));
  seat(outer, a, b);
  if (inner.length === 1) perches.set(inner[0]!.key, { x: cx, y: cy, size, heading: 0 });
  else seat(inner, a - size * 0.78, b - size * 0.74);
  return { perches, marks: [] };
}

function byWings(seats: Seat[], { width, height, top, bottom, side }: Room): Plan {
  const kinds = new Map<string, Seat[]>();
  for (const seat of seats) kinds.set(seat.wings ?? "Other", [...(kinds.get(seat.wings ?? "Other") ?? []), seat]);
  const groups = [...kinds].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  const columns = Math.min(groups.length, width > 900 ? 3 : 2);
  const across = Math.min(3, Math.max(...groups.map(([, list]) => list.length)));
  const rows = Array.from({ length: Math.ceil(groups.length / columns) }, (_, r) => groups.slice(r * columns, (r + 1) * columns));
  const lines = rows.map((row) => Math.max(...row.map(([, list]) => Math.ceil(list.length / across))));
  const all = lines.reduce((sum, n) => sum + n, 0);
  const [w, h] = [(width - side * 2) / columns, height - top - bottom];
  const [title, near] = [46, 0.8];
  const size = Math.min((w - 24) / (across + 0.16) / near, (h - rows.length * title - (rows.length - 1) * 30) / all / HIGH, 270);
  const gap = Math.min(90, (h - rows.length * title - all * size * HIGH) / rows.length);
  const perches = new Map<string, Perch>();
  const marks: Mark[] = [];
  let high = top + gap / 2;
  rows.forEach((row, r) => {
    row.forEach(([kind, list], c) => {
      const left = side + c * w;
      marks.push({ text: kind, count: list.length, x: left, y: high, kind: "group" });
      list.forEach(({ key, luck }, i) => {
        const line = Math.floor(i / across);
        perches.set(key, { x: left + ((i % across) + 0.5 + (line % 2) * 0.16) * size * near, y: high + title + (line + 0.5) * size * HIGH, size, heading: luck * 0.2 });
      });
    });
    high += title + lines[r]! * size * HIGH + gap;
  });
  return { perches, marks };
}
