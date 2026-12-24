export type Family = "vanessa" | "morpho" | "papilio" | "ornithoptera" | "greta" | "urania";

type Point = readonly [x: number, y: number];

interface Plan {
  fore: readonly Point[];
  hind: readonly Point[];
  scallop: readonly [fore: number, hind: number];
  tail?: { at: number; length: number; width: number; curl: number };
}

/** A wing is a fan of rays from the hinge. `s` runs around the outline from the front edge to the back edge, `t` along a ray. */
export interface Wing {
  samples: Float32Array;
  box: [x: number, y: number, width: number, height: number];
  veins: number[];
  point(s: number, t: number): Point;
}

export const SAMPLES = 257;

const FORE_S = [0, 0.05, 0.12, 0.2, 0.28, 0.34, 0.38, 0.42, 0.5, 0.58, 0.66, 0.74, 0.8, 0.86, 0.92, 0.97, 1];
const HIND_S = [0, 0.06, 0.14, 0.22, 0.3, 0.38, 0.46, 0.54, 0.62, 0.7, 0.78, 0.85, 0.92, 1];

export const FORE_VEINS = [0.36, 0.43, 0.505, 0.58, 0.655, 0.73, 0.8];
export const HIND_VEINS = [0.22, 0.3, 0.38, 0.46, 0.54, 0.62, 0.7, 0.78];

const PLANS: Record<Family, Plan> = {
  vanessa: {
    fore: [[0, 0.03], [0.14, 0.125], [0.33, 0.275], [0.56, 0.435], [0.76, 0.555], [0.88, 0.607], [0.948, 0.6], [0.955, 0.54], [0.888, 0.405], [0.85, 0.265], [0.835, 0.12], [0.8, -0.03], [0.74, -0.115], [0.57, -0.13], [0.35, -0.115], [0.13, -0.07], [0, -0.03]],
    hind: [[0, 0.03], [0.13, 0.095], [0.34, 0.135], [0.54, 0.105], [0.665, 0.005], [0.715, -0.135], [0.7, -0.285], [0.655, -0.43], [0.53, -0.52], [0.39, -0.585], [0.245, -0.625], [0.14, -0.53], [0.07, -0.32], [0, -0.04]],
    scallop: [0.011, 0.016],
    tail: { at: 0.54, length: 0.055, width: 0.03, curl: 0 },
  },
  morpho: {
    fore: [[0, 0.03], [0.15, 0.14], [0.35, 0.3], [0.585, 0.465], [0.79, 0.585], [0.91, 0.632], [0.968, 0.615], [0.965, 0.545], [0.9, 0.405], [0.865, 0.26], [0.855, 0.11], [0.83, -0.04], [0.76, -0.135], [0.58, -0.155], [0.35, -0.135], [0.13, -0.08], [0, -0.03]],
    hind: [[0, 0.03], [0.14, 0.11], [0.37, 0.16], [0.6, 0.125], [0.745, 0.005], [0.795, -0.155], [0.775, -0.32], [0.7, -0.47], [0.585, -0.59], [0.44, -0.675], [0.28, -0.705], [0.155, -0.59], [0.075, -0.35], [0, -0.04]],
    scallop: [0.006, 0.012],
  },
  papilio: {
    fore: [[0, 0.03], [0.15, 0.13], [0.36, 0.29], [0.6, 0.455], [0.81, 0.58], [0.935, 0.638], [1, 0.625], [1.005, 0.555], [0.955, 0.41], [0.905, 0.265], [0.855, 0.12], [0.8, -0.02], [0.73, -0.11], [0.55, -0.13], [0.33, -0.115], [0.13, -0.07], [0, -0.03]],
    hind: [[0, 0.03], [0.13, 0.09], [0.33, 0.12], [0.515, 0.075], [0.615, -0.045], [0.635, -0.2], [0.6, -0.35], [0.535, -0.485], [0.43, -0.575], [0.31, -0.635], [0.195, -0.65], [0.12, -0.53], [0.06, -0.31], [0, -0.04]],
    scallop: [0.004, 0.022],
    tail: { at: 0.54, length: 0.25, width: 0.034, curl: 0.35 },
  },
  ornithoptera: {
    fore: [[0, 0.03], [0.17, 0.12], [0.4, 0.265], [0.68, 0.41], [0.92, 0.515], [1.07, 0.555], [1.135, 0.53], [1.12, 0.455], [1.02, 0.31], [0.925, 0.18], [0.835, 0.06], [0.74, -0.045], [0.65, -0.11], [0.5, -0.125], [0.3, -0.105], [0.12, -0.065], [0, -0.03]],
    hind: [[0, 0.03], [0.11, 0.08], [0.28, 0.11], [0.44, 0.08], [0.535, -0.02], [0.56, -0.15], [0.535, -0.285], [0.47, -0.41], [0.385, -0.5], [0.28, -0.56], [0.18, -0.565], [0.1, -0.45], [0.05, -0.26], [0, -0.04]],
    scallop: [0.004, 0.014],
  },
  greta: {
    fore: [[0, 0.03], [0.16, 0.1], [0.38, 0.225], [0.64, 0.35], [0.87, 0.44], [1, 0.465], [1.065, 0.43], [1.065, 0.35], [0.98, 0.22], [0.885, 0.105], [0.79, 0], [0.69, -0.085], [0.59, -0.13], [0.45, -0.13], [0.27, -0.105], [0.11, -0.065], [0, -0.03]],
    hind: [[0, 0.03], [0.12, 0.085], [0.32, 0.12], [0.51, 0.075], [0.61, -0.045], [0.62, -0.18], [0.57, -0.31], [0.485, -0.41], [0.38, -0.48], [0.27, -0.51], [0.165, -0.49], [0.095, -0.39], [0.045, -0.23], [0, -0.04]],
    scallop: [0.002, 0.004],
  },
  urania: {
    fore: [[0, 0.03], [0.15, 0.13], [0.36, 0.29], [0.6, 0.45], [0.81, 0.57], [0.93, 0.625], [0.985, 0.605], [0.975, 0.53], [0.91, 0.39], [0.85, 0.25], [0.8, 0.11], [0.745, -0.025], [0.68, -0.105], [0.52, -0.125], [0.32, -0.11], [0.13, -0.07], [0, -0.03]],
    hind: [[0, 0.03], [0.12, 0.085], [0.31, 0.115], [0.49, 0.07], [0.59, -0.045], [0.615, -0.195], [0.585, -0.345], [0.52, -0.48], [0.425, -0.59], [0.315, -0.66], [0.2, -0.66], [0.12, -0.53], [0.06, -0.31], [0, -0.04]],
    scallop: [0.003, 0.03],
    tail: { at: 0.62, length: 0.46, width: 0.036, curl: -0.5 },
  },
};

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function through(knots: readonly number[], points: readonly Point[], s: number): Point {
  let i = 1;
  while (i < knots.length - 1 && knots[i]! < s) i++;
  const at = (k: number, axis: 0 | 1) => points[Math.min(points.length - 1, Math.max(0, k))]![axis];
  const knot = (k: number) => knots[Math.min(knots.length - 1, Math.max(0, k))]!;
  const [a, b] = [knot(i - 1), knot(i)];
  const width = b - a;
  const u = (s - a) / width;
  const one = (axis: 0 | 1) => {
    const slope = (k: number) => (at(k + 1, axis) - at(k - 1, axis)) / Math.max(1e-6, knot(k + 1) - knot(k - 1));
    const [p, q] = [at(i - 1, axis), at(i, axis)];
    const [m, n] = [slope(i - 1) * width, slope(i) * width];
    return p + u * (m + u * (3 * (q - p) - 2 * m - n + u * (2 * (p - q) + m + n)));
  };
  return [one(0), one(1)];
}

function build(knots: readonly number[], points: readonly Point[], veins: number[], bow: (s: number) => number, reach: readonly [number, number], scallop: number, tail?: Plan["tail"]): Wing {
  const outline = (s: number): Point => {
    let [x, y] = through(knots, points, s);
    const cell = veins.findIndex((v, i) => i > 0 && s < v && s >= veins[i - 1]!);
    const length = Math.hypot(x, y) || 1;
    if (cell > 0) {
      const across = (s - veins[cell - 1]!) / (veins[cell]! - veins[cell - 1]!);
      const dip = scallop * Math.sin(Math.PI * across) ** 1.4;
      x -= (x / length) * dip;
      y -= (y / length) * dip;
    }
    if (tail) {
      const away = (s - tail.at) / tail.width;
      const [tx, ty] = through(knots, points, tail.at);
      const far = Math.hypot(tx, ty);
      const out = tail.length * Math.exp(-(Math.abs(away) ** 3.2));
      const spoon = away * tail.width * 0.55 * smooth(0.6, 1, out / tail.length);
      x += (tx / far) * out - (ty / far) * -spoon;
      y += (ty / far) * out + (tx / far) * -spoon;
    }
    return [x, y];
  };
  const curl = (p: Point): Point => {
    if (!tail) return p;
    const [tx, ty] = through(knots, points, tail.at);
    const far = Math.hypot(tx, ty);
    const past = Math.max(0, (p[0] * tx + p[1] * ty) / far - far * 0.97);
    const bend = tail.curl * past * past;
    return [p[0] + (ty / far) * bend, p[1] - (tx / far) * bend];
  };
  const root = (s: number) => 0.03 - 0.065 * s;
  const point = (s: number, t: number): Point => {
    const [mx, my] = outline(s);
    const from = root(s);
    const [dx, dy] = [mx, my - from];
    const side = bow(s) * t * (1 - t);
    return curl([dx * t - dy * side, from + dy * t + dx * side]);
  };

  const places = Array.from({ length: SAMPLES }, (_, i) => i / (SAMPLES - 1));
  if (tail) {
    // A third of the rays go into the tail, which would be six rays wide otherwise.
    const dense = (s: number) => 1 + 4 * Math.exp(-(((s - tail.at) / (tail.width * 1.6)) ** 4));
    const sums = [0];
    for (let i = 1; i <= 4000; i++) sums.push(sums[i - 1]! + dense(i / 4000));
    let k = 0;
    for (let i = 0; i < SAMPLES; i++) {
      const want = (i / (SAMPLES - 1)) * sums[4000]!;
      while (k < 4000 && sums[k]! < want) k++;
      places[i] = k / 4000;
    }
  }

  const samples = new Float32Array(SAMPLES * 2 * 4);
  const [first, last] = [through(knots, points, reach[0]), through(knots, points, reach[1])];
  let [left, right, low, high] = [0, 0, 0, 0];
  places.forEach((s, i) => {
    const [mx, my] = outline(s);
    const own = through(knots, points, s);
    const radius = s < reach[0] ? Math.hypot(...first) : s > reach[1] ? Math.hypot(...last) : Math.hypot(...own);
    samples.set([mx, my, s, Math.hypot(...own) / radius], i * 4);
    samples.set([root(s), bow(s), 0, 0], (SAMPLES + i) * 4);
    for (let t = 0; t <= 1.09; t += 0.109) {
      const [x, y] = point(s, t);
      [left, right, low, high] = [Math.min(left, x), Math.max(right, x), Math.min(low, y), Math.max(high, y)];
    }
  });
  const edge = 0.012;
  return { samples, box: [left - edge, low - edge, right - left + 2 * edge, high - low + 2 * edge], veins, point };
}

export interface Shape {
  fore: Wing;
  hind: Wing;
  tail: [x: number, y: number, far: number, curl: number];
}

export function shape(family: Family): Shape {
  const plan = PLANS[family];
  const fore = build(FORE_S, plan.fore, FORE_VEINS, (s) => 0.07 - 0.17 * smooth(0.34, 0.8, s) + 0.08 * smooth(0.84, 1, s), [0.36, 0.78], plan.scallop[0]);
  const hind = build(HIND_S, plan.hind, HIND_VEINS, (s) => 0.05 - 0.11 * smooth(0.4, 0.78, s) + 0.06 * smooth(0.82, 1, s), [0.27, 0.78], plan.scallop[1], plan.tail);
  const [tx, ty] = plan.tail ? through(HIND_S, plan.hind, plan.tail.at) : [1, 0];
  const far = Math.hypot(tx, ty);
  return { fore, hind, tail: [tx / far, ty / far, plan.tail ? far * 0.97 : 99, plan.tail?.curl ?? 0] };
}
