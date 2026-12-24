import type { Closeup } from "./closeups.ts";
import { KALEIDOSCOPE, type Specimen } from "./kaleidoscope.ts";
import { type Camera, cross, DAYLIGHT, dot, HINGES, type Light, type Near, type Pose, REST, turned, unit, type V3 } from "./scene.ts";
import { shape } from "./shape.ts";
import { SPAN } from "./sheet.ts";

/**
 * How a butterfly is painted: who, in which pose, from where and in what light. The pictures in the collections are made
 * from these, and so are their living twins on the site, which is why a picture can wake up without a jump.
 */
export interface Portrait {
  key: string;
  one: Specimen;
  pose: Pose;
  camera: Camera;
  light: Light;
  wall: { colors: [string, string]; pool: [x: number, y: number, radius: number] };
  /** Set for close-ups, in which nothing moves but the light. */
  near?: Near;
}

/** Somewhere else to see a butterfly from. */
export interface View {
  pose: Pose;
  camera: Camera;
  near?: Near;
}

export function mixed(a: string, b: string, amount: number): string {
  const at = (hex: string, i: number) => Number.parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  return "#" + [0, 1, 2].map((i) => Math.round(at(a, i) * (1 - amount) + at(b, i) * amount).toString(16).padStart(2, "0")).join("");
}

const shadowOn = (wall: [string, string]) => mixed(wall[1], "#05030a", 0.72);
const half = (lens: number) => Math.tan((lens * Math.PI) / 360);

/** How far away the eye has to be to see all of a butterfly, and where its middle is. */
function frame(family: Specimen["family"], heading: number, open: number, tilt: number, lens: number) {
  const { fore, hind } = shape(family);
  const flat = Math.cos(open);
  const corners: [number, number][] = [];
  for (const [wing, y] of [[fore, HINGES.fore[1]], [hind, HINGES.hind[1]]] as const) {
    for (let i = 0; i <= 20; i++) {
      const [a, b] = wing.point(0.1 + (i / 20) * 0.75, 1);
      for (const side of [-1, 1]) corners.push([side * (0.04 + a * flat), b + y]);
    }
  }
  const [c, s] = [Math.cos(heading), Math.sin(heading)];
  const xs = corners.map(([x, y]) => x * c - y * s);
  const ys = corners.map(([x, y]) => (x * s + y * c) * Math.cos(tilt));
  const [left, right, low, high] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return { middle: [(left + right) / 2, (low + high) / 2 / Math.cos(tilt)] as const, far: Math.max(high - low, right - left) / 1.6 / half(lens) };
}

export function portrait(one: Specimen): Portrait {
  const luck = (n: number) => ((Math.sin(one.seed * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1;
  const lens = 24;
  const heading = (luck(1) - 0.5) * 0.62;
  const open = 0.2 + luck(2) * 0.24;
  const tilt = 0.32 + luck(3) * 0.16;
  const { middle, far } = frame(one.family, heading, open, tilt, lens);
  const look: Camera["look"] = [middle[0] + 0.03, middle[1] - 0.04, 0.1];
  return {
    key: one.name,
    one,
    pose: { ...REST, heading, open: [open, open * 0.86], time: one.seed },
    camera: { eye: [look[0], look[1] - Math.sin(tilt) * far, look[2] + Math.cos(tilt) * far], look, lens, shift: [0, 0] },
    light: { ...DAYLIGHT, floor: one.wall[0], shadow: shadowOn(one.wall) },
    wall: { colors: one.wall, pool: [0.38, 0.7, 1.12] },
  };
}

/** Straight from above, which is how the swarm shows them. The square then has the size of a cell on its sheet. */
export function above(heading: number): View {
  const far = 14;
  const look: Camera["look"] = [-SPAN.middle * Math.sin(heading), SPAN.middle * Math.cos(heading), 0.2];
  return {
    pose: { ...REST, heading, open: [0.16, 0.15], legs: 0 },
    camera: { eye: [look[0], look[1], far], look, lens: (Math.atan(SPAN.size / 2 / (far - 0.2)) * 360) / Math.PI, shift: [0, 0] },
  };
}

/** A place on one of the wings, in lengths from its hinge. The left wings are the right ones in a mirror. */
export interface Place {
  part: "fore" | "hind";
  side: 1 | -1;
  at: [x: number, y: number];
}

/** How far away the eye is, how much it leans, and how the butterfly lies meanwhile. */
export interface Stand {
  far: number;
  tilt: number;
  turn: number;
  open: number;
}

const LENS = 30;

/** The eye right above a place, with the wing held still. */
export function standAt({ part, side, at: [x, y] }: Place, { far, tilt, turn, open }: Stand): Required<View> {
  const [hx, hy, hz] = HINGES[part];
  const [px, py, pz] = [side * (hx + x * Math.cos(open)), hy + y, REST.at[2] + hz + x * Math.sin(open)];
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const look: Camera["look"] = [px * c - py * s, px * s + py * c, pz];
  const wide = 2 * far * half(LENS) * 1.75;
  return {
    near: { part, box: [x - wide / 2, y - wide / 2, wide, wide] },
    pose: { ...REST, heading: turn, open: [open, open] },
    camera: { eye: [look[0], look[1] - far * Math.sin(tilt), look[2] + far * Math.cos(tilt)], look, lens: LENS, shift: [0, 0] },
  };
}

const onWing = ({ part, at: [x, y] }: Place, family: Specimen["family"]) => {
  const wing = shape(family)[part];
  const edge: [number, number][] = [[0, 0], ...Array.from({ length: 61 }, (_, i) => wing.point(i / 60, 1) as [number, number])];
  let inside = false;
  edge.forEach(([ax, ay], i) => {
    const [bx, by] = edge[(i + 1) % edge.length]!;
    if (ay > y !== by > y && x < ax + ((y - ay) / (by - ay)) * (bx - ax)) inside = !inside;
  });
  return inside;
};

/** The directions of the picture: to the right, up, and back to the eye. */
function axes({ eye, look }: Camera): [V3, V3, V3] {
  const back = unit([eye[0] - look[0], eye[1] - look[1], eye[2] - look[2]]);
  const right = unit(cross([0, 1, 0], back));
  return [right, cross(back, right), back];
}

function turner(pose: Pose) {
  const m = turned(pose);
  return ([x, y, z]: V3) => [0, 1, 2].map((r) => m[r]! * x + m[3 + r]! * y + m[6 + r]! * z) as V3;
}

/** Which place on the wings lies under a point of the picture. The point runs from -1 to 1, to the right and up. */
export function placeUnder({ pose, camera }: Pick<View, "pose" | "camera">, family: Specimen["family"], sx: number, sy: number): Place | undefined {
  const [right, up, back] = axes(camera);
  const wide = half(camera.lens);
  const ray = [0, 1, 2].map((i) => right[i]! * sx * wide + up[i]! * sy * wide - back[i]!) as V3;
  const turn = turner(pose);
  for (const part of ["fore", "hind"] as const) {
    const open = pose.open[part === "fore" ? 0 : 1];
    for (const side of [1, -1] as const) {
      const [hx, hy, hz] = HINGES[part];
      const hinge = turn([side * hx, hy, hz]);
      const from = [0, 1, 2].map((i) => camera.eye[i]! - hinge[i]! - pose.at[i]!) as V3;
      const [along, down] = [turn([side * Math.cos(open), 0, Math.sin(open)]), turn([0, 1, 0])];
      const normal = cross(along, down);
      const far = -dot(from, normal) / dot(ray, normal);
      const hit = [0, 1, 2].map((i) => from[i]! + ray[i]! * far) as V3;
      const place: Place = { part, side, at: [dot(hit, along), dot(hit, down)] };
      if (place.at[0] > 0 && onWing(place, family)) return place;
    }
  }
  return undefined;
}

/** Where a place on the wings is seen in the picture, from -1 to 1, to the right and up. */
export function pointOf({ pose, camera }: Pick<View, "pose" | "camera">, { part, side, at: [x, y] }: Place): [number, number] {
  const open = pose.open[part === "fore" ? 0 : 1];
  const [hx, hy, hz] = HINGES[part];
  const point = turner(pose)([side * (hx + x * Math.cos(open)), hy + y, hz + x * Math.sin(open)]);
  const [right, up, back] = axes(camera);
  const from = [0, 1, 2].map((i) => point[i]! + pose.at[i]! - camera.eye[i]!) as V3;
  const deep = -dot(from, back) * half(camera.lens);
  return [dot(from, right) / deep, dot(from, up) / deep];
}

/** How much of the wall fits into the square, seen through this camera. */
export const reach = ({ eye, look, lens }: Camera) => Math.hypot(eye[0] - look[0], eye[1] - look[1], eye[2] - look[2]) * half(lens);

/** From so near that every scale can be counted. */
export function closeup(view: Closeup): Portrait {
  const one = KALEIDOSCOPE[view.of - 1]!;
  return {
    ...standAt({ part: view.part, side: 1, at: view.look }, view),
    key: view.name,
    one,
    light: { ...DAYLIGHT, floor: one.wall[0], shadow: shadowOn(one.wall) },
    wall: { colors: one.wall, pool: [0.4, 0.66, 1.05] },
  };
}
