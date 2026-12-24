/**
 * Many butterflies at once. The large one is modeled down to its scales in scene.ts. These are pictures folded along the
 * body, which is all one can see from this far, and any graphics card can keep a hundred of them in the air.
 */
import { FLAT, type GL, mesh, type Mesh, program, type Program, sheet, target, type Target, type Texture } from "./gl.ts";
import { turned } from "./scene.ts";
import { COLUMNS, SPAN } from "./sheet.ts";

/** Where a butterfly sits: its middle and the width of its cell, in pixels of the canvas. */
export interface Perch {
  x: number;
  y: number;
  size: number;
  heading: number;
}

interface Flight {
  from: [x: number, y: number, z: number, size: number];
  speed: [number, number];
  to: Perch;
  since: number;
  lasts: number;
  high: number;
  sway: number;
}

interface Moth {
  cell: number;
  x: number;
  y: number;
  z: number;
  size: number;
  heading: number;
  pitch: number;
  roll: number;
  open: number;
  drag: number;
  beat: number;
  glide: number;
  luck: number;
  speed: [number, number];
  perch?: Perch;
  flight?: Flight;
  /** 0 is not there, 1 is. */
  seen: number;
  wanted: number;
  near: number;
  scared: number;
}

const VERTEX = `
layout(location = 0) in vec3 point;
uniform vec2 page;
uniform vec4 place;
uniform mat3 turn;
uniform vec2 fold;
uniform vec4 cell;
uniform vec3 key;
uniform float body;
uniform float shadow;
out vec2 uv;
out float across;
out float high;
const float SPAN = ${SPAN.size.toFixed(2)};
void main() {
  across = body > 0.5 ? 0.0 : point.x * 2.0 - 1.0;
  vec2 p = body > 0.5 ? vec2((point.x - 0.5) * 0.9, mix(-0.42, 0.9, point.y)) : vec2(across, point.y * 2.0 - 1.0) * SPAN * 0.5;
  uv = cell.xy + (vec2(p.x, -p.y) / SPAN + 0.5) * cell.zw;
  float a = fold.x + fold.y * across * across;
  vec3 q = body > 0.5 ? vec3(p, 0.02) : vec3(p.x * cos(a), p.y, abs(p.x) * sin(a));
  vec3 w = vec3(place.x, page.y - place.y, place.z) + turn * q * place.w;
  high = max(w.z, 0.0);
  if (shadow > 0.5) w = vec3(w.xy - key.xy / key.z * w.z, 0.0);
  vec2 middle = page * 0.5;
  vec2 seen = middle + (w.xy - middle) * (1500.0 / (1500.0 - w.z));
  gl_Position = vec4(seen / page * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAGMENT = `
in vec2 uv;
in float across;
in float high;
out vec4 result;
uniform sampler2D paper;
uniform mat3 turn;
uniform vec2 fold;
uniform vec3 key;
uniform float shadow;
uniform float seen;
void main() {
  if (shadow > 0.5) {
    result = vec4(textureLod(paper, uv, 1.6 + min(high * 0.016, 2.4)).a * seen * (1.0 - min(high, 300.0) / 460.0));
    return;
  }
  vec4 ink = texture(paper, uv);
  float a = fold.x + fold.y * across * across;
  vec3 n = turn * vec3(-sign(across) * sin(a), 0.0, cos(a));
  float light = 0.52 + 0.55 * max(dot(n, key), 0.0);
  float gloss = pow(max(dot(n, normalize(key + vec3(0.0, 0.0, 1.0))), 0.0), 30.0) * 0.07;
  result = vec4(ink.rgb * light + ink.a * gloss, ink.a) * seen;
}`;

const SHADE = `
in vec2 uv;
out vec4 result;
uniform sampler2D shade;
uniform vec4 ink;
void main() {
  vec2 e = 1.6 / vec2(textureSize(shade, 0));
  float a = 0.0;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) a += texture(shade, uv + vec2(x, y) * e).r * (3.0 - abs(float(x))) * (3.0 - abs(float(y)));
  a *= ink.a / 81.0;
  result = vec4(ink.rgb * a, a);
}`;

const LAMP = (() => {
  const [x, y, z] = [-0.42, 0.52, 0.86];
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
})();

const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
const clamp = (v: number, low = 0, high = 1) => Math.min(high, Math.max(low, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const arc = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

export class Swarm {
  readonly canvas: HTMLCanvasElement;
  /** Color and depth of the shadows. */
  ink: [string, number] = ["#1d1420", 0.42];
  private readonly gl: GL;
  private readonly moth: Program;
  private readonly floor: Program;
  private readonly wings: Mesh;
  private readonly square: Mesh;
  private readonly paper: Texture;
  private readonly cells: [columns: number, rows: number];
  private readonly moths: Moth[];
  private shade?: Target;
  private hand = { x: -1e4, y: -1e4, speed: 0, time: 0 };
  private lived = 0;
  private last = 0;
  private slow = 0;
  private scale = 1;
  private running = 0;

  constructor(canvas: HTMLCanvasElement, picture: ImageBitmap, count: number) {
    this.canvas = canvas;
    const gl = canvas.getContext("webgl2", { alpha: true, antialias: true, premultipliedAlpha: true });
    if (!gl) throw new Error("WebGL2 is not available.");
    this.gl = gl;
    this.moth = program(gl, VERTEX, FRAGMENT);
    this.floor = program(gl, FLAT, SHADE);
    this.wings = sheet(gl, 16, 2);
    this.square = mesh(gl, [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], [0, 1, 2, 1, 3, 2]);
    this.cells = [COLUMNS, Math.ceil(count / COLUMNS) * 2];

    const id = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, id);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
    this.paper = { id, width: picture.width, height: picture.height };

    this.moths = Array.from({ length: count }, (_, cell) => ({
      cell, x: 0, y: 0, z: 0, size: 100, heading: 0, pitch: 0, roll: 0, open: 0.2, drag: 0,
      beat: cell * 1.7, glide: 0, luck: ((Math.sin(cell * 78.233) * 43758.5453) % 1 + 1) % 1, speed: [0, 0], seen: 0, wanted: 0, near: 0, scared: 0,
    }));
  }

  /** Sends one to a place, on its wings if it can be seen. Without a place it leaves the page. */
  send(cell: number, perch: Perch | undefined, wait = 0) {
    const moth = this.moths[cell]!;
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!perch) {
      if (moth.wanted === 0) return;
      moth.wanted = 0;
      moth.perch = undefined;
      const side = moth.x < w / 2 ? -1 : 1;
      this.fly(moth, { x: w / 2 + side * w * 0.72, y: moth.y - h * (0.2 + 0.5 * moth.luck), size: moth.size, heading: side * -1.2 }, wait);
      return;
    }
    const before = moth.perch;
    if (before && Math.hypot(before.x - perch.x, before.y - perch.y) < 0.5 && Math.abs(before.size - perch.size) < 0.5) return;
    moth.perch = perch;
    if (moth.wanted === 0) {
      moth.wanted = 1;
      if (moth.seen === 0) {
        const a = moth.luck * 6.28;
        [moth.x, moth.y] = [w / 2 + Math.cos(a) * w * 0.72, h / 2 + Math.sin(a) * h * 0.85];
        [moth.z, moth.size, moth.speed] = [160, perch.size, [0, 0]];
      }
    }
    if (calm.matches || !this.running) return this.settle(moth);
    this.fly(moth, perch, wait);
  }

  /** Puts everybody where they belong at once, after the layout has changed. */
  place(cell: number, perch: Perch) {
    const moth = this.moths[cell]!;
    moth.perch = perch;
    moth.wanted = 1;
    this.settle(moth);
  }

  /** Nobody is there any more, so the next ones come in from outside. */
  clear() {
    for (const moth of this.moths) Object.assign(moth, { seen: 0, wanted: 0, perch: undefined, flight: undefined });
  }

  /** Takes one off the page without a flight, because its large twin takes over. */
  swap(cell: number, there: boolean) {
    const moth = this.moths[cell]!;
    moth.wanted = moth.seen = there ? 1 : 0;
    if (there && moth.perch) this.settle(moth);
  }

  private settle(moth: Moth) {
    const { perch } = moth;
    moth.flight = undefined;
    if (perch) Object.assign(moth, { x: perch.x, y: perch.y, z: 0, size: perch.size, heading: perch.heading, pitch: 0, roll: 0, seen: moth.wanted, speed: [0, 0] });
    if (calm.matches || !this.running) this.draw();
  }

  private fly(moth: Moth, to: Perch, wait: number) {
    const far = Math.hypot(to.x - moth.x, to.y - moth.y);
    moth.flight = {
      from: [moth.x, moth.y, moth.z, moth.size], speed: moth.speed, to,
      since: performance.now() + wait, lasts: clamp(850 + far * 0.75, 950, 1900) * (0.9 + 0.3 * moth.luck),
      high: clamp(70 + far * 0.14, 90, 220), sway: (moth.luck - 0.5) * clamp(far * 0.22, 30, 130),
    };
  }

  /** The pointer, in pixels of the canvas. Whoever sits in the way of a fast one takes off and comes back. */
  follow(x: number, y: number) {
    const now = performance.now();
    const { hand } = this;
    const [dx, dy] = [x - hand.x, y - hand.y];
    const speed = Math.hypot(dx, dy) / Math.max(8, now - hand.time);
    this.hand = { x, y, speed: hand.speed * 0.6 + Math.min(speed, 6) * 0.4, time: now };
    if (this.hand.speed < 1.5 || calm.matches) return;
    for (const moth of this.moths) {
      const { perch } = moth;
      if (!perch || moth.flight || now < moth.scared || Math.hypot(moth.x - x, moth.y - y) > perch.size * 0.42) continue;
      moth.scared = now + 3200;
      const push = 700 + 500 * moth.luck;
      const way = Math.atan2(dy, dx) + (moth.luck - 0.5) * 1.6;
      moth.speed = [Math.cos(way) * push, Math.sin(way) * push - 260];
      this.fly(moth, perch, 0);
      moth.flight!.lasts = 1500 + 900 * moth.luck;
      moth.flight!.high = 150;
    }
  }

  start() {
    if (this.running) return;
    this.last = performance.now();
    const step = (now: number) => {
      this.running = requestAnimationFrame(step);
      this.live(now);
    };
    if (calm.matches) this.draw();
    else this.running = requestAnimationFrame(step);
  }

  stop() {
    cancelAnimationFrame(this.running);
    this.running = 0;
  }

  private live(now: number) {
    const ms = now - this.last;
    const dt = Math.min(0.05, ms / 1000);
    this.last = now;
    this.lived += dt;
    this.slow = this.slow * 0.95 + (ms > 26 ? 0.05 : 0);
    if (this.slow > 0.7 && this.scale > 0.5) [this.scale, this.slow] = [this.scale * 0.8, 0];
    for (const moth of this.moths) this.move(moth, now, dt);
    this.draw();
  }

  private move(moth: Moth, now: number, dt: number) {
    const { flight, luck } = moth;
    if (flight && now >= flight.since) return this.travel(moth, flight, now, dt);
    if (!moth.perch) return;

    const near = clamp(1 - Math.hypot(this.hand.x - moth.x, this.hand.y - moth.y) / (moth.perch.size * 0.75));
    moth.near += ((near > 0 ? 1 : 0) - moth.near) * (1 - Math.exp(-dt * 9));
    const t = this.lived + luck * 40;
    // Now and then the wings go up and down once, each at its own time.
    const beat = t % (6 + 5 * luck);
    const fan = beat < 1.5 ? Math.sin((beat / 1.5) * Math.PI) ** 2 : 0;
    const rest = 0.13 + 0.12 * luck + 0.04 * Math.sin(t * 1.2) + 0.55 * fan;
    const awake = 0.36 + 0.42 * Math.sin(t * 7.5);
    const soft = 1 - Math.exp(-dt * 10);
    moth.open += (mix(rest, awake, moth.near) - moth.open) * soft;
    moth.drag += (0 - moth.drag) * soft;
    moth.z += (moth.near * 16 - moth.z) * soft;
    moth.size += (moth.perch.size * (1 + 0.14 * moth.near) - moth.size) * soft;
    moth.heading += arc(moth.heading, moth.perch.heading + 0.03 * Math.sin(t * 0.5)) * soft * 0.4;
    moth.pitch *= 1 - soft;
    moth.roll *= 1 - soft;
  }

  private travel(moth: Moth, flight: Flight, now: number, dt: number) {
    const { from: [x, y, z, size], speed: [vx, vy], to, lasts, high, sway } = flight;
    const t = clamp((now - flight.since) / lasts);
    const s = lasts / 1000;
    // A curve that leaves with the speed it already has and arrives with none.
    const [a, b, c] = [2 * t ** 3 - 3 * t ** 2 + 1, t ** 3 - 2 * t ** 2 + t, -2 * t ** 3 + 3 * t ** 2];
    const swing = Math.sin(t * Math.PI) * (sway + 16 * Math.sin(this.lived * 6.3 + moth.luck * 20) + 9 * Math.sin(this.lived * 11.1 + moth.luck * 50));
    const far = Math.hypot(to.x - x, to.y - y) || 1;
    const nx = a * x + b * s * vx + c * to.x - ((to.y - y) / far) * swing;
    const ny = a * y + b * s * vy + c * to.y + ((to.x - x) / far) * swing;
    const pace = 1 - Math.exp(-dt * 12);
    moth.speed = [mix(moth.speed[0], (nx - moth.x) / Math.max(dt, 0.004), pace), mix(moth.speed[1], (ny - moth.y) / Math.max(dt, 0.004), pace)];
    [moth.x, moth.y] = [nx, ny];
    const lift = Math.sin(moth.beat);
    moth.z = Math.max(0, z * (1 - t) ** 2 + high * Math.sin(t * Math.PI) ** 0.75 - lift * 7 * Math.sin(t * Math.PI));
    moth.size = mix(size, to.size, t);
    moth.seen += (moth.wanted - moth.seen) * (1 - Math.exp(-dt * (moth.wanted ? 9 : 2.2)));

    const quick = Math.hypot(...moth.speed);
    const air = clamp(quick / 160) * clamp((1 - t) * 5);
    const go = Math.atan2(-moth.speed[1], moth.speed[0]) - Math.PI / 2;
    const landing = t > 0.8 || air < 0.15;
    moth.heading += arc(moth.heading, landing ? to.heading : go) * (1 - Math.exp(-dt * (landing ? 9 : 7)));
    moth.roll += (clamp(arc(moth.heading, go) * 0.7, -0.6, 0.6) * air - moth.roll) * pace;
    moth.pitch += (-0.16 * air - moth.pitch) * pace;

    // They beat a few times and then sail for a moment.
    moth.glide -= dt;
    if (moth.glide < -0.55 - moth.luck) moth.glide = 0.16 + 0.12 * moth.luck;
    moth.beat += dt * (moth.glide > 0 ? 6 : 27 + 7 * moth.luck);
    const aim = mix(0.16, moth.glide > 0 ? 0.12 : 0.4 + 0.95 * lift, clamp(air * 1.6));
    moth.open += (aim - moth.open) * (1 - Math.exp(-dt * 34));
    moth.drag = -0.4 * Math.cos(moth.beat) * air;

    if (t < 1) return;
    moth.flight = undefined;
    moth.speed = [0, 0];
    moth.seen = moth.wanted;
  }

  private draw() {
    const { gl, canvas, moth: on } = this;
    const { clientWidth: w, clientHeight: h } = canvas;
    const dots = Math.min(Math.max(window.devicePixelRatio || 1, 1.25), 2) * this.scale;
    const [width, height] = [Math.max(1, Math.round(w * dots)), Math.max(1, Math.round(h * dots))];
    if (canvas.width !== width || canvas.height !== height) [canvas.width, canvas.height] = [width, height];
    const [sw, sh] = [Math.ceil(w / 2), Math.ceil(h / 2)];
    if (this.shade?.width !== sw || this.shade.height !== sh) {
      if (this.shade) {
        gl.deleteFramebuffer(this.shade.buffer);
        gl.deleteTexture(this.shade.id);
      }
      this.shade = target(gl, sw, sh);
    }

    const order = this.moths.filter((m) => m.seen > 0.01).sort((a, b) => a.z - b.z);
    gl.enable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    on.use();
    on.set({ page: [w, h], paper: this.paper, key: LAMP });

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shade.buffer);
    gl.viewport(0, 0, sw, sh);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.blendEquation(gl.MAX);
    gl.blendFunc(gl.ONE, gl.ONE);
    for (const one of order) this.paint(one, 1);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.floor.use();
    const n = Number.parseInt(this.ink[0].slice(1), 16);
    this.floor.set({ shade: this.shade, ink: [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, this.ink[1]] });
    this.square.draw();
    on.use();
    on.set({ paper: this.paper });
    for (const one of order) this.paint(one, 0);
  }

  private paint({ cell, x, y, z, size, heading, pitch, roll, open, drag, seen }: Moth, shadow: number) {
    const { moth: on, cells: [columns, rows] } = this;
    const [u, v] = [(cell % columns) / columns, Math.floor(cell / columns) / rows];
    on.set({ place: [x, y, z + size * 0.045, size / SPAN.size], turn: turned({ heading, pitch, roll }), fold: [open, drag], shadow, seen, body: 0, cell: [u, v, 1 / columns, 1 / rows] });
    this.wings.draw();
    on.set({ body: 1, cell: [u, v + 0.5, 1 / columns, 1 / rows] });
    this.square.draw();
  }
}
