import type { Family } from "./shape.ts";

/** Colors are "#rrggbb". Distances run from 0 at the hinge to 1 at the outer edge of the wing. */
export interface Band {
  at: number;
  half: number;
  color: string;
  shine?: number;
  jag?: number;
  arch?: number;
  tilt?: number;
  from?: number;
  to?: number;
  soft?: number;
}

export interface Bar {
  from: number;
  to: number;
  top: number;
  bottom: number;
  color: string;
}

export interface Eye {
  /** Between which two veins, counted from the front edge. */
  cell: number;
  at: number;
  size: number;
  stretch?: number;
  ring: string;
  iris: string;
  shine?: number;
  pupil?: number;
}

export interface Spots {
  at: number;
  size: number;
  color: string;
  stretch?: number;
  moon?: number;
  shine?: number;
}

export interface Coat {
  ground: [string, string, string];
  middle?: number;
  spread?: number;
  dither?: number;
  veil?: { color: string; amount: number; reach: number };
  bands?: Band[];
  bars?: Bar[];
  eyes?: Eye[];
  spots?: Spots[];
  border?: { color: string; width: number; wave?: number; apex?: number; shine?: number };
  vein?: { color: string; dust?: number };
  fringe?: [string, string];
  glass?: number;
  /** Structural color in nanometres, near the hinge and at the edge. `ground` is how much of it the bare wing has. */
  shine?: { from: number; to: number; strength: number; ground?: number };
}

export interface Species {
  family: Family;
  seed: number;
  fore: Coat;
  hind: Coat;
  /** Tint of the shine and how much it leans to mother of pearl. */
  gleam?: { color?: string; pearl?: number };
  under?: { color: string; amount: number };
  body: { fur: string; tips: string; coat: string; ring: string };
}

export function rgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255].map((v) => (v / 255) ** 2.2) as [number, number, number];
}
