import { floats, depthMap, FLAT, type GL, mesh, type Mesh, program, type Program, sheet, target, type Target, type Texture } from "./gl.ts";
import { PAINT_FRAGMENT, PAINT_VERTEX } from "./pattern.ts";
import { BACKDROP_FRAGMENT, BODY_FRAGMENT, BODY_VERTEX, FUR_FRAGMENT, FUR_VERTEX, GROUND_FRAGMENT, GROUND_VERTEX, PLAIN_FRAGMENT, SHADE_FRAGMENT, TUBE_FRAGMENT, TUBE_VERTEX, WING_FRAGMENT, WING_VERTEX } from "./shaders.ts";
import { SAMPLES, shape, type Shape, type Wing } from "./shape.ts";
import { type Coat, rgb, type Species } from "./species.ts";

export type V3 = [number, number, number];

/** Where the butterfly is and what it does with its limbs. Lengths are in wings, angles in radians. */
export interface Pose {
  at: V3;
  heading: number;
  pitch: number;
  roll: number;
  /** 0 is flat, a quarter turn is closed. */
  open: [fore: number, hind: number];
  /** How far the tips trail behind the hinge. */
  drag: number;
  sweep: number;
  feelers: [left: number, right: number];
  /** 1 stands on its legs, 0 has them tucked away. */
  legs: number;
  time: number;
}

export interface Camera {
  eye: V3;
  look: V3;
  /** Vertical field of view, in degrees. */
  lens: number;
  /** Shifts the picture inside the canvas, in halves of its size. */
  shift: [number, number];
}

export interface Light {
  key: V3;
  strength: number;
  sky: string;
  /** Color of the surface under the butterfly, thrown back at it from below. */
  floor: string;
  shadow: string;
  depth: number;
  /** Size of the lamp: a larger one makes softer shadows. */
  spread: number;
}

export const REST: Pose = { at: [0, 0, 0.17], heading: 0, pitch: 0, roll: 0, open: [0.3, 0.26], drag: 0, sweep: 0, feelers: [0, 0], legs: 1, time: 0 };
export const DAYLIGHT: Light = { key: [-0.42, 0.52, 0.86], strength: 1.62, sky: "#f4f6ff", floor: "#d9dfe6", shadow: "#0b1424", depth: 0.5, spread: 0.2 };

export const HINGES = { fore: [0.043, 0.055, 0.034] as V3, hind: [0.04, -0.035, 0.022] as V3 };

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function times(a: number[], b: number[]): number[] {
  const out = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r]! += a[k * 4 + r]! * b[c * 4 + k]!;
  return out;
}

function lookFrom(eye: V3, at: V3, up: V3 = [0, 1, 0]): number[] {
  const z = unit(sub(eye, at));
  const x = unit(cross(up, z));
  const y = cross(z, x);
  return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1];
}

/** Turns the body: heading about the vertical, then pitch, then roll. Column by column. */
export function turned({ heading, pitch, roll }: Pick<Pose, "heading" | "pitch" | "roll">): number[] {
  const [ch, sh, cp, sp, cr, sr] = [Math.cos(heading), Math.sin(heading), Math.cos(pitch), Math.sin(pitch), Math.cos(roll), Math.sin(roll)];
  const x: V3 = [ch * cr - sh * sp * sr, sh * cr + ch * sp * sr, -cp * sr];
  const y: V3 = [-sh * cp, ch * cp, sp];
  return [...x, ...y, ...cross(x, y)];
}

const color4 = (hex: string, w: number) => [...rgb(hex), w];
const fill = (rows: number[][], count: number) => Array.from({ length: count }, (_, i) => rows[i] ?? [0, 0, 0, 0]).flat();

/** Each vein leaves a trunk and heads for its own place on the edge: trunk, place, where it leaves, where it is first seen. */
const FORE_LINES = [[0.17, 0.15, 0, 0], [0.36, 0.23, 0.36, 0.34], [0.36, 0.285, 0.5, 0.5], [0.36, 0.33, 0.62, 0.62], [0.36, 0.36, 0, 0], [0.375, 0.43, 0.5, 0.5], [0.505, 0.505, 0, 0.505], [0.615, 0.58, 0.5, 0.42], [0.615, 0.655, 0.42, 0], [0.615, 0.73, 0.24, 0.24], [0.8, 0.8, 0, 0]];
const HIND_LINES = [[0.22, 0.22, 0, 0], [0.35, 0.3, 0.25, 0], [0.35, 0.38, 0.42, 0.25], [0.46, 0.46, 0, 0.436], [0.6, 0.54, 0.44, 0.38], [0.6, 0.62, 0.4, 0], [0.6, 0.7, 0.22, 0.22], [0.78, 0.78, 0, 0], [0.87, 0.87, 0, 0]];

function ink(coat: Coat, wing: Wing, seed: number, fore: boolean): Record<string, number | number[]> {
  const { veins } = wing;
  const lines = fore ? FORE_LINES : HIND_LINES;
  return {
    seed,
    along: fore ? [0.86, 0.51] : [0.74, -0.67],
    rows: 320,
    cells: [...veins, ...new Array<number>(9 - veins.length).fill(9)],
    cellCount: veins.length,
    lines: fill(lines, 11),
    lineCount: lines.length,
    closing: fore ? [0.375, 0.615, 0.55, 0.045] : [0.35, 0.6, 0.47, 0.035],
    ground: coat.ground.flatMap(rgb),
    groundAt: [coat.middle ?? 0.5, coat.spread ?? 0.4, coat.dither ?? 0.5, coat.veil?.reach ?? 0],
    veil: coat.veil ? color4(coat.veil.color, coat.veil.amount) : [0, 0, 0, 0],
    bandA: fill((coat.bands ?? []).map((b) => [b.at, b.half, b.jag ?? 0.02, b.arch ?? 0]), 3),
    bandB: fill((coat.bands ?? []).map((b) => color4(b.color, b.shine ?? 0)), 3),
    bandC: fill((coat.bands ?? []).map((b) => [b.from ?? -1, b.to ?? 2, b.soft ?? 0.2, b.tilt ?? 0]), 3),
    barA: fill((coat.bars ?? []).map((b) => [b.from, b.to, b.top, b.bottom]), 3),
    barB: fill((coat.bars ?? []).map((b) => color4(b.color, 1)), 3),
    eyeA: fill((coat.eyes ?? []).map((e) => {
      const middle = (veins[e.cell]! + veins[e.cell + 1]!) / 2;
      return [...wing.point(middle, e.at), e.size, e.stretch ?? 1];
    }), 4),
    eyeB: fill((coat.eyes ?? []).map((e) => color4(e.ring, e.pupil ?? 0.13)), 4),
    eyeC: fill((coat.eyes ?? []).map((e) => color4(e.iris, e.shine ?? 0.4)), 4),
    spotA: fill((coat.spots ?? []).map((s) => [s.at, s.size, s.stretch ?? 1, s.moon ?? 0]), 3),
    spotB: fill((coat.spots ?? []).map((s) => color4(s.color, s.shine ?? 0)), 3),
    border: coat.border ? color4(coat.border.color, coat.border.width) : [0, 0, 0, -1],
    borderB: [coat.border?.wave ?? 0.3, coat.border?.apex ?? 0.8, coat.border?.shine ?? 0.05, 1],
    shine: [coat.shine?.from ?? 500, coat.shine?.to ?? 500, coat.shine?.strength ?? 0, coat.shine?.ground ?? 1],
    vein: color4(coat.vein?.color ?? "#140d0a", coat.vein?.dust ?? 0),
    fringe: [...color4(coat.fringe?.[0] ?? "#cfc5b2", 0), ...color4(coat.fringe?.[1] ?? "#17110e", 0)],
    glass: coat.glass ?? 0,
  };
}

/** A part of one wing: x, y, width and height. */
export interface Near {
  part: "fore" | "hind";
  box: [number, number, number, number];
}

export interface DrawOptions {
  hush?: number;
  wall?: { colors: [string, string]; pool: [number, number, number] };
  /** The parts of a butterfly are painted apart when they have to move apart later. */
  only?: "wings" | "body";
}

interface Skin {
  wing: Wing;
  box: number[];
  ray: Texture;
  skin: Target;
  relief: Target;
}

export class Scene {
  readonly gl: GL;
  readonly canvas: HTMLCanvasElement | OffscreenCanvas;
  private readonly shadeSize: number;
  private readonly fan: Mesh;
  private readonly coarse: Mesh;
  private readonly round: Mesh;
  private readonly hair: Mesh;
  private readonly strip: Mesh;
  private readonly square: Mesh;
  private readonly paint: Program;
  private readonly wing: Program;
  private readonly wingShade: Program;
  private readonly body: Program;
  private readonly bodyShade: Program;
  private readonly furry: Program;
  private readonly tube: Program;
  private readonly tubeShade: Program;
  private readonly ground: Program;
  private readonly backdrop: Program;
  private readonly lampView: Target;
  private readonly shade: Target;
  private readonly skins: { fore: Skin; hind: Skin };
  private readonly deep: boolean;
  /** How much of the second, finer coat of paint can be seen, from 0 to 1. */
  closer = 0;
  private fine?: { near?: Near; skin: Target; relief: Target };
  private shape: Shape;
  private species: Species;

  constructor(canvas: HTMLCanvasElement | OffscreenCanvas, detail: { skin: number; relief: number; shade: number }, species: Species) {
    this.canvas = canvas;
    this.shadeSize = detail.shade;
    const gl = canvas.getContext("webgl2", { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: "high-performance" }) as GL | null;
    if (!gl) throw new Error("WebGL2 is not available.");
    this.gl = gl;
    const deep = Boolean(gl.getExtension("EXT_color_buffer_float") ?? gl.getExtension("EXT_color_buffer_half_float"));
    this.deep = deep;
    this.fan = sheet(gl, 256, 40);
    this.coarse = sheet(gl, 64, 10);
    this.round = sheet(gl, 40, 56);
    this.hair = sheet(gl, 1, 5);
    this.strip = sheet(gl, 2, 60);
    this.square = mesh(gl, [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], [0, 1, 2, 1, 3, 2]);
    this.paint = program(gl, PAINT_VERTEX, PAINT_FRAGMENT);
    this.wing = program(gl, WING_VERTEX, WING_FRAGMENT);
    this.wingShade = program(gl, WING_VERTEX, SHADE_FRAGMENT);
    this.body = program(gl, BODY_VERTEX, BODY_FRAGMENT);
    this.bodyShade = program(gl, BODY_VERTEX, PLAIN_FRAGMENT);
    this.furry = program(gl, FUR_VERTEX, FUR_FRAGMENT);
    this.tube = program(gl, TUBE_VERTEX, TUBE_FRAGMENT);
    this.tubeShade = program(gl, TUBE_VERTEX, PLAIN_FRAGMENT);
    this.ground = program(gl, GROUND_VERTEX, GROUND_FRAGMENT);
    this.backdrop = program(gl, FLAT, BACKDROP_FRAGMENT);
    this.lampView = depthMap(gl, 1536);
    this.shade = target(gl, detail.shade, detail.shade, { fine: deep, mips: true, depth: true });
    const skin = (): Skin => ({
      wing: undefined as unknown as Wing,
      box: [],
      ray: undefined as unknown as Texture,
      skin: target(gl, detail.skin, detail.skin, { mips: true }),
      relief: target(gl, detail.relief, detail.relief, { fine: deep, mips: true }),
    });
    this.skins = { fore: skin(), hind: skin() };
    this.shape = shape(species.family);
    this.species = species;
    this.wear(species);
  }

  /**
   * Gives the butterfly other wings. Painting them takes a moment on a weak graphics card, so do it while they are closed.
   * For a picture taken from very near, all the paint goes to the part of the wing that can be seen.
   */
  wear(species: Species, near?: Near) {
    const { gl } = this;
    this.species = species;
    this.shape = shape(species.family);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    for (const part of ["fore", "hind"] as const) {
      const own = this.skins[part];
      own.wing = this.shape[part];
      own.box = [...(near?.part === part ? near.box : own.wing.box)];
      if (own.ray) gl.deleteTexture(own.ray.id);
      own.ray = floats(gl, SAMPLES, 2, own.wing.samples);
      this.coat(part, own.box, own.skin, own.relief);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (this.fine) this.fine.near = undefined;
    this.closer = 0;
  }

  /** Paints one place on a wing a second time, so finely that it can be seen from very near. */
  magnify(near: Near) {
    const { gl } = this;
    this.fine ??= { skin: target(gl, 2048, 2048, { mips: true }), relief: target(gl, 2048, 2048, { fine: this.deep, mips: true }) };
    this.fine.near = near;
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    this.coat(near.part, near.box, this.fine.skin, this.fine.relief);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private coat(part: "fore" | "hind", box: number[], skin: Target, bumps: Target) {
    const { gl, species } = this;
    const { wing, ray } = this.skins[part];
    this.paint.use();
    this.paint.set({ ...ink(species[part], wing, species.seed + (part === "fore" ? 0 : 40), part === "fore"), box, tail: this.tail(part) });
    for (const [to, relief] of [[skin, 0], [bumps, 1]] as const) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, to.buffer);
      gl.viewport(0, 0, to.width, to.height);
      gl.clearColor(...(relief ? ([0, 0, 0.5, 0] as const) : ([...(rgb(species[part].fringe?.[1] ?? "#17110e").map((v) => v ** 0.45) as V3), 0] as const)));
      gl.clear(gl.COLOR_BUFFER_BIT);
      this.paint.set({ ray, relief, size: [to.width, to.height] });
      this.fan.draw();
      gl.bindTexture(gl.TEXTURE_2D, to.id);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
  }

  private tail(part: "fore" | "hind") {
    return part === "hind" ? [...this.shape.tail] : [1, 0, 99, 0];
  }

  draw(pose: Pose, camera: Camera, light: Light, { hush = 1, wall, only }: DrawOptions = {}) {
    const { gl } = this;
    const { width, height } = this.canvas;
    const turn = turned(pose);
    const key = unit(light.key);
    const near = 0.1;
    const far = 40;
    const f = 1 / Math.tan((camera.lens * Math.PI) / 360);
    const ratio = width / height;
    const lens = [f / ratio, 0, 0, 0, 0, f, 0, 0, -camera.shift[0], -camera.shift[1], (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0];
    const view = times(lens, lookFrom(camera.eye, camera.look));
    const pixel = 2 / (f * height);

    const lampEye: V3 = [pose.at[0] + key[0] * 4, pose.at[1] + key[1] * 4, pose.at[2] + key[2] * 4];
    const lamp = times([1 / 1.5, 0, 0, 0, 0, 1 / 1.5, 0, 0, 0, 0, -2 / 8, 0, 0, 0, -1, 1], lookFrom(lampEye, pose.at));

    const shared = {
      turn,
      place: pose.at,
      eye: camera.eye,
      key,
      keyColor: [light.strength * 1.04, light.strength, light.strength * 0.94],
      sky: rgb(light.sky).map((v) => v * 0.66),
      floorColor: rgb(light.floor),
      lamp,
      pixel,
      hush,
    };

    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.lampView.buffer);
    gl.viewport(0, 0, this.lampView.width, this.lampView.height);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.depthFunc(gl.LEQUAL);
    this.silhouette(pose, lamp, shared, 1, this.fan);

    const reach = 1.5 + pose.at[2] * 1.2;
    const slide: V3 = [pose.at[0] - (key[0] / key[2]) * pose.at[2], pose.at[1] - (key[1] / key[2]) * pose.at[2], 0];
    const field = [slide[0], slide[1], reach, reach];
    if (light.depth > 0) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shade.buffer);
      gl.viewport(0, 0, this.shade.width, this.shade.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.depthFunc(gl.LESS);
      const rays = this.shadeSize > 700 ? 64 : 28;
      for (let i = 0; i < rays; i++) {
        const a = i * 2.39996;
        const r = Math.sqrt((i + 0.5) / rays) * light.spread;
        const from = unit([key[0] + Math.cos(a) * r, key[1] + Math.sin(a) * r, key[2]]);
        // Everything drawn for one ray lies at one depth, so overlapping wings darken the ground once.
        const flat = 1 - (2 * (i + 1)) / (rays + 1);
        const fall = [1 / reach, 0, 0, 0, 0, 1 / reach, 0, 0, -from[0] / from[2] / reach, -from[1] / from[2] / reach, 0, 0, -slide[0] / reach, -slide[1] / reach, flat, 1];
        this.silhouette(pose, fall, shared, 1 / rays, this.coarse);
      }
      gl.bindTexture(gl.TEXTURE_2D, this.shade.id);
      gl.generateMipmap(gl.TEXTURE_2D);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    gl.depthMask(false);
    if (wall) {
      gl.disable(gl.DEPTH_TEST);
      this.backdrop.use();
      this.backdrop.set({ wall: wall.colors.flatMap((c) => rgb(c).map((v) => v ** (1 / 2.2))), pool: [...wall.pool, 0], ratio });
      this.square.draw();
    }
    if (light.depth > 0) {
      gl.disable(gl.DEPTH_TEST);
      this.ground.use();
      this.ground.set({ view, field, shade: this.shade, ink: [...rgb(light.shadow).map((v) => v ** (1 / 2.2)), light.depth], hush });
      this.square.draw();
      gl.enable(gl.DEPTH_TEST);
    }
    gl.depthMask(true);

    if (only !== "wings") {
      this.limbs(pose, turn, this.tube, { ...shared, view, dark: this.lampView, weight: 1 });
      this.lumps(this.body, { ...shared, view, dark: this.lampView }, true);
    }
    if (only !== "body") this.wings(pose, this.wing, { ...shared, view, dark: this.lampView }, this.fan, camera.eye, turn);
    if (only !== "wings") {
      gl.depthMask(false);
      this.fur({ ...shared, view, dark: this.lampView });
      gl.depthMask(true);
    }
  }

  private silhouette(pose: Pose, view: number[], shared: Record<string, number | number[]>, weight: number, fan: Mesh) {
    const all = { ...shared, view, weight };
    this.wings(pose, this.wingShade, all, fan, undefined, undefined);
    this.lumps(this.bodyShade, all, false);
    this.limbs(pose, shared.turn as number[], this.tubeShade, all);
  }

  private wings(pose: Pose, on: Program, shared: Record<string, number | number[] | Texture>, fan: Mesh, eye: V3 | undefined, turn: number[] | undefined) {
    on.use();
    on.set({ ...shared, shineInk: [...rgb(this.species.gleam?.color ?? "#ffffff"), this.species.gleam?.pearl ?? 0], underside: color4(this.species.under?.color ?? "#7a5a3c", this.species.under?.amount ?? 0.7) });
    // The far side first, and the hind wings before the front ones that lie on them.
    const right: V3 = turn ? [turn[0]!, turn[1]!, turn[2]!] : [1, 0, 0];
    const first = eye && dot(right, sub(eye, pose.at)) > 0 ? -1 : 1;
    for (const side of [first, -first]) {
      for (const part of ["hind", "fore"] as const) {
        const own = this.skins[part];
        const lead = part === "fore" ? pose.open[0] : pose.open[1];
        const fine = this.fine?.near?.part === part && this.closer > 0 ? this.fine : undefined;
        const [bx, by, bw, bh] = own.box as [number, number, number, number];
        const box = fine?.near?.box;
        on.set({
          nearSkin: fine?.skin ?? own.skin,
          nearRelief: fine?.relief ?? own.relief,
          inset: box ? [(box[0] - bx) / bw, (box[1] - by) / bh, box[2] / bw, box[3] / bh] : [0, 0, 1, 1],
          closer: fine ? this.closer : 0,
          ray: own.ray,
          box: own.box,
          tail: this.tail(part),
          skin: own.skin,
          relief: own.relief,
          side,
          hinge: HINGES[part],
          wing: [lead, part === "fore" ? pose.sweep : -pose.sweep * 0.55, pose.drag, part === "fore" ? 0.05 : -0.07],
          give: [part === "fore" ? 0.075 : 0.05, 0.004 * Math.sin(pose.time * 1.7 + side)],
        });
        fan.draw();
      }
    }
  }

  private lumps(on: Program, shared: Record<string, number | number[] | Texture>, eyes: boolean) {
    const { body } = this.species;
    const coat = rgb(body.coat);
    const stripe = rgb(body.ring);
    on.use();
    on.set({ ...shared, bend: [0, 0, 0, 0], rings: 0, wet: 0.05, coat, stripe });
    on.set({ middle: [0, 0.015, 0.002], radii: [0.062, 0.115, 0.058] });
    this.round.draw();
    on.set({ middle: [0, 0.152, -0.002], radii: [0.04, 0.036, 0.034] });
    this.round.draw();
    on.set({ middle: [0, -0.262, -0.004], radii: [0.047, 0.215, 0.044], bend: [1, 0.05, 0, 0], rings: 8, wet: 0.02 });
    this.round.draw();
    if (!eyes) return;
    on.set({ bend: [0, 0, 0, 0], rings: 0, wet: 1, coat: rgb("#1c120d") });
    for (const side of [-1, 1]) {
      on.set({ middle: [side * 0.034, 0.163, 0.004], radii: [0.025, 0.029, 0.027] });
      this.round.draw();
    }
  }

  private fur(shared: Record<string, number | number[] | Texture>) {
    const { body } = this.species;
    const on = this.furry;
    on.use();
    on.set({ ...shared, coat: rgb(body.fur), tips: rgb(body.tips), bend: [0, 0, 0, 0], rings: 0 });
    on.set({ middle: [0, -0.262, -0.004], radii: [0.047, 0.215, 0.044], bend: [1, 0.05, 0, 0], rings: 8, fur: [0.034, 1.25, 0.02, 0.96], salt: 3 });
    this.hair.draw(3600);
    on.set({ middle: [0, 0.015, 0.002], radii: [0.062, 0.115, 0.058], bend: [0, 0, 0, 0], fur: [0.088, 0.85, 0.02, 0.98], salt: 1 });
    this.hair.draw(5200);
    on.set({ middle: [0, 0.152, -0.002], radii: [0.04, 0.036, 0.034], fur: [0.026, 0.1, 0.04, 0.9], salt: 2 });
    this.hair.draw(800);
  }

  private limbs(pose: Pose, turn: number[], on: Program, shared: Record<string, number | number[] | Texture>) {
    const world = (p: V3): V3 => [0, 1, 2].map((r) => pose.at[r]! + turn[r]! * p[0] + turn[3 + r]! * p[1] + turn[6 + r]! * p[2]) as V3;
    const { body } = this.species;
    on.use();
    on.set({ ...shared, coat: rgb("#1a120e"), stripe: rgb(body.ring), corner: 0, girth: [0.0036, 0.0085, 120, 0.35] });
    [-1, 1].forEach((side, i) => {
      const lean = pose.feelers[i]!;
      const path = ([[0.013, 0.18, 0.018], [0.05, 0.29, 0.075 + lean * 0.05], [0.13 + lean * 0.05, 0.4, 0.09 + lean * 0.09], [0.2 + lean * 0.08, 0.53, 0.06 + lean * 0.16]] as V3[]).map(([x, y, z]) => world([x * side, y, z]));
      on.set({ path: path.flat() });
      this.strip.draw();
    });
    const { legs } = pose;
    on.set({ corner: 1, girth: [0.0072, 0.0026, 1, 0], stripe: [0, 0, 0] });
    for (const side of [-1, 1]) {
      for (const [y, spread, ahead] of [[0.075, 0.2, 0.17], [0.01, 0.25, -0.02], [-0.045, 0.21, -0.21]] as const) {
        const hip = world([side * 0.026, y, -0.035]);
        const flatWorld = (p: V3): V3 => [pose.at[0] + turn[0]! * p[0] + turn[3]! * p[1], pose.at[1] + turn[1]! * p[0] + turn[4]! * p[1], p[2]];
        const foot = flatWorld([side * spread, y + ahead * 0.85, 0.004]);
        const toe = flatWorld([side * (spread + 0.035), y + ahead * 1.05, 0.004]);
        const knee = flatWorld([side * spread * 0.62, y + ahead * 0.42, pose.at[2] * 0.92]);
        const tucked = [hip, world([side * 0.05, y - 0.05, -0.06]), world([side * 0.035, y - 0.14, -0.055]), world([side * 0.03, y - 0.17, -0.05])];
        const path = [hip, knee, foot, toe].map((p, k) => p.map((v, axis) => tucked[k]![axis]! * (1 - legs) + v * legs));
        on.set({ path: path.flat() });
        this.strip.draw();
      }
    }
  }
}
