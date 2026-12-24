import type { Portrait, View } from "./portrait.ts";
import { type Camera, type Light, type Near, type Pose, Scene } from "./scene.ts";

/** Where the square of the portrait lies in the canvas, in pixels of the page. */
export interface Spot {
  x: number;
  y: number;
  size: number;
}

export interface Detail {
  skin: number;
  relief: number;
  shade: number;
}

const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
const SHUT = 1.42;

const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, low = 0, high = 1) => Math.min(high, Math.max(low, v));
const mix3 = (a: readonly number[], b: readonly number[], t: number) => [0, 1, 2].map((i) => mix(a[i]!, b[i]!, t)) as [number, number, number];

/** On the way from one view to another the picture grows evenly, and its middle moves in a straight line. */
function between(a: Camera, b: Camera, t: number): Camera {
  const away = (c: Camera) => [0, 1, 2].map((i) => c.eye[i]! - c.look[i]!);
  const [da, db] = [away(a), away(b)];
  const [fa, fb] = [Math.hypot(...da), Math.hypot(...db)];
  const far = Math.exp(mix(Math.log(fa), Math.log(fb), t));
  const look = mix3(a.look, b.look, Math.abs(fa - fb) < 1e-3 ? t : (fa - far) / (fa - fb));
  const way = mix3(da.map((v) => v / fa), db.map((v) => v / fb), t);
  const long = Math.hypot(...way);
  return { eye: [0, 1, 2].map((i) => look[i]! + (way[i]! / long) * far) as Camera["eye"], look, lens: mix(a.lens, b.lens, t), shift: [0, 0] };
}

interface Flight {
  from: Spot;
  to: Spot;
  /** How far the path bends away from the straight line, in parts of its length. */
  bend: number;
  since: number;
  lasts: number;
  over: () => void;
  gone: boolean;
}

/** Keeps one butterfly alive on one canvas: it breathes, looks at the pointer, changes its wings and flies away. */
export class Life {
  readonly canvas: HTMLCanvasElement;
  /** Measured by the page whenever the layout changes. */
  spot: Spot = { x: 0, y: 0, size: 1 };
  /** Paints the wall itself, for a canvas that has to match a finished picture. */
  walled = false;
  onFrame?: () => void;
  /** Another view of the same butterfly, and how far the eye has come on its way there. */
  goal?: View;
  part = 0;
  /** Beats its wings on the spot, while the page carries it along. */
  air = 0;
  /** How it was drawn last, and from where. */
  seen?: { pose: Pose; camera: Camera };
  /** Asked before every frame where the square is now. */
  guide?: (home: Spot) => Spot;

  private readonly scene: Scene;
  private portrait: Portrait;
  private worn = "";
  private next?: { portrait: Portrait; done: () => void };
  private flight?: Flight;
  private beat = 0;
  private shut = 0;
  private closing = false;
  private awake = 0;
  private aloft = 0;
  private lean = [0, 0];
  private aim = [0, 0];
  private turned = [0, 0];
  private held = [0, 0];
  private holding = false;
  private last = 0;
  private lived = 0;
  private slow = 0;
  private scale = 1;
  private running = 0;
  private hidden = false;
  private started = false;

  constructor(canvas: HTMLCanvasElement, detail: Detail, portrait: Portrait) {
    this.canvas = canvas;
    this.portrait = portrait;
    this.scene = new Scene(canvas, detail, portrait.one);
    this.wear(portrait);
  }

  private wear(portrait: Portrait) {
    this.portrait = portrait;
    if (this.worn === portrait.key) return;
    this.worn = portrait.key;
    this.scene.wear(portrait.one, portrait.near);
  }

  /** Gets a place on the wing ready to be looked at from very near. */
  magnify(near: Near) {
    this.scene.magnify(near);
  }

  /** Shows somebody at once, or the same one again after it has flown away. */
  show(portrait = this.portrait) {
    this.next = undefined;
    this.flight = undefined;
    this.closing = false;
    this.hidden = false;
    this.shut = this.awake = this.lived = 0;
    this.held = [0, 0];
    this.turned = [0, 0];
    this.wear(portrait);
    this.refresh();
  }

  /** Closes the wings, and opens other ones. */
  change(portrait: Portrait): Promise<void> {
    if (calm.matches || this.hidden) {
      this.show(portrait);
      return Promise.resolve();
    }
    this.next?.done();
    return new Promise((done) => {
      this.next = { portrait, done };
      this.closing = true;
    });
  }

  /** The wings start closed and open slowly. */
  unfold() {
    if (!calm.matches) this.shut = 1;
  }

  /** The pointer, from -1 to 1 on both axes with the butterfly in the middle. */
  follow(x: number, y: number) {
    this.aim = [clamp(x, -1, 1), clamp(y, -1, 1)];
  }

  hold(on: boolean) {
    this.holding = on;
    if (on || !calm.matches) return;
    this.held = [0, 0];
    this.refresh();
  }

  turn(dx: number, dy: number) {
    this.held = [this.held[0]! + dx, clamp(this.held[1]! + dy, -1.1, 0.9)];
    this.refresh();
  }

  arrive(from: Spot, lasts = 1900): Promise<void> {
    return this.fly(from, this.spot, 0.24, lasts, false);
  }

  leave(to: Spot, lasts = 1100): Promise<void> {
    return this.fly(this.spot, to, -0.2, lasts, true);
  }

  private fly(from: Spot, to: Spot, bend: number, lasts: number, gone: boolean): Promise<void> {
    if (calm.matches) {
      this.hidden = gone;
      this.refresh();
      return Promise.resolve();
    }
    this.hidden = false;
    this.flight?.over();
    return new Promise((over) => {
      this.flight = { from: { ...from }, to: { ...to }, bend, since: performance.now(), lasts, over, gone };
    });
  }

  start() {
    this.started = true;
    if (this.running) return;
    this.last = performance.now();
    const step = (now: number) => {
      this.running = requestAnimationFrame(step);
      this.frame(now);
    };
    if (calm.matches) this.still();
    else this.running = requestAnimationFrame(step);
  }

  stop() {
    this.started = false;
    cancelAnimationFrame(this.running);
    this.running = 0;
  }

  /** Whoever wants a calm page gets one picture without any movement, and a new one only when something has changed. */
  refresh() {
    if (this.started && calm.matches) this.still();
  }

  /** One picture without any movement. */
  still() {
    this.fit();
    const { light, near, wall } = this.portrait;
    const pose = { ...this.portrait.pose };
    pose.heading += this.held[0]! * (near ? 0.2 : 1);
    if (!near) pose.pitch += this.held[1]! * 0.8;
    const spot = this.guide?.(this.spot) ?? this.spot;
    const camera = this.travel(pose, this.portrait.camera);
    this.seen = { pose, camera };
    this.scene.draw(pose, this.lens(camera, spot), light, { wall: this.walled ? wall : undefined, hush: this.hidden ? 0 : 1 });
    this.onFrame?.();
  }

  private fit() {
    const { clientWidth, clientHeight } = this.canvas;
    // Feelers are thinner than a dot on an ordinary screen, so there it draws more dots than the screen has.
    const dots = Math.min(Math.max(window.devicePixelRatio || 1, 1.5), 2) * this.scale;
    const [width, height] = [Math.max(1, Math.round(clientWidth * dots)), Math.max(1, Math.round(clientHeight * dots))];
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
  }

  /** Brings the pose nearer to the one at the goal, and says from where it is seen. */
  private travel(pose: Pose, camera: Camera): Camera {
    const { goal, part } = this;
    this.scene.closer = goal?.near ? ease(clamp((part - 0.28) / 0.34)) : 0;
    if (!goal || part <= 0) return camera;
    const to = goal.pose;
    pose.at = mix3(pose.at, to.at, part);
    pose.heading += Math.atan2(Math.sin(to.heading - pose.heading), Math.cos(to.heading - pose.heading)) * part;
    for (const key of ["pitch", "roll", "drag", "legs"] as const) pose[key] = mix(pose[key], to[key], part);
    pose.open = [mix(pose.open[0], to.open[0], part), mix(pose.open[1], to.open[1], part)];
    return between(camera, goal.camera, part);
  }

  private lens(camera: Camera, { x, y, size }: Spot): Camera {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    const half = (Math.tan((camera.lens * Math.PI) / 360) * h) / Math.max(size, 1);
    return { ...camera, lens: (Math.atan(half) * 360) / Math.PI, shift: [((x + size / 2) / w) * 2 - 1, 1 - ((y + size / 2) / h) * 2] };
  }

  private frame(now: number) {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.pace(now - this.last);
    this.last = now;
    this.lived += dt;
    this.fit();

    const { pose: base, light, near, wall } = this.portrait;
    let { camera } = this.portrait;
    this.awake = clamp(this.awake + dt * 0.9);
    const awake = ease(this.awake);
    const soft = 1 - Math.exp(-dt * 5);
    for (const i of [0, 1]) {
      this.lean[i]! += (this.aim[i]! - this.lean[i]!) * soft;
      if (!this.holding) this.held[i]! *= Math.exp(-dt * 0.9);
      this.turned[i]! += (this.held[i]! - this.turned[i]!) * (1 - Math.exp(-dt * 11));
    }
    const [lx, ly] = [this.lean[0]! * awake, this.lean[1]! * awake];
    const t = this.lived;

    const pose: Pose = { ...base, time: base.time + t };
    const lit: Light = { ...light, key: [light.key[0] + lx * 0.75, light.key[1] - ly * 0.5, light.key[2]] };
    let spot = this.guide?.(this.spot) ?? this.spot;
    let depth = light.depth;

    if (near) {
      // Nothing moves on a pinned wing but the lamp above it.
      lit.key = [light.key[0] + lx * 1.5 + awake * 0.35 * Math.sin(t * 0.7), light.key[1] - ly * 1.1 + awake * 0.25 * Math.sin(t * 0.53), light.key[2]];
      pose.heading += this.turned[0]! * 0.2;
      this.swap();
    } else {
      if (this.next && this.shut >= 1) this.swap();
      const pace = this.closing ? 3.4 : 1.25;
      this.shut = clamp(this.shut + dt * pace * (this.closing ? 1 : -1));
      // Every few seconds the wings go up and down once, the way a butterfly does in the sun.
      const beat = t % 8.3;
      const fan = beat > 5.4 && beat < 7.2 ? Math.sin(((beat - 5.4) / 1.8) * Math.PI) ** 2 : 0;
      const breath = 0.045 * Math.sin(t * 1.15) + 0.42 * fan;
      const wide = base.open[0] + awake * breath;
      const shut = this.closing ? ease(this.shut) : ease(this.shut) ** 0.8;
      pose.open = [mix(wide, SHUT, shut), mix(wide * 0.86 + 0.02, SHUT - 0.05, shut)];
      pose.drag = awake * -0.05 * Math.cos(t * 1.15);
      pose.heading += awake * 0.045 * Math.sin(t * 0.43) + lx * -0.13 + this.turned[0]!;
      pose.pitch += ly * -0.07 + this.turned[1]! * 0.8;
      pose.roll += lx * 0.09;
      pose.at = [pose.at[0], pose.at[1], pose.at[2] + Math.abs(pose.pitch) * 0.45];
      pose.legs = clamp(1 - Math.abs(pose.pitch) * 3);
      pose.feelers = [0.35 * Math.sin(t * 0.9) + 0.2 * Math.sin(t * 2.3), 0.35 * Math.sin(t * 0.8 + 2) + 0.2 * Math.sin(t * 2.6 + 1)];
    }

    camera = this.travel(pose, camera);
    this.aloft += (this.air - this.aloft) * (1 - Math.exp(-dt * 7));
    if (this.aloft > 0.01) {
      this.beat += dt * mix(10, 25, this.aloft);
      const lift = Math.sin(this.beat);
      pose.open = [mix(pose.open[0], 0.5 + 0.74 * lift, this.aloft), mix(pose.open[1], 0.46 + 0.66 * Math.sin(this.beat - 0.5), this.aloft)];
      pose.drag = mix(pose.drag, -0.36 * Math.cos(this.beat), this.aloft);
      pose.at = [pose.at[0], pose.at[1] - 0.02 * lift * this.aloft, pose.at[2] + 0.5 * this.aloft];
      pose.legs *= 1 - this.aloft;
    }

    const { flight } = this;
    if (flight) {
      const part = clamp((now - flight.since) / flight.lasts);
      if (!flight.gone) flight.to = spot;
      const e = flight.gone ? part ** 1.7 : 1 - (1 - part) ** 2.6;
      spot = this.along(flight, e);
      const ahead = this.along(flight, Math.min(1, e + 0.02));
      const go = Math.atan2(-(ahead.y + ahead.size / 2 - spot.y - spot.size / 2), ahead.x + ahead.size / 2 - spot.x - spot.size / 2) - Math.PI / 2;
      // In the air it points where it goes; on the last stretch it turns to where it belongs.
      const air = flight.gone ? clamp(part * 5) : clamp((1 - part) * 2.6);
      const away = Math.atan2(Math.sin(go - pose.heading), Math.cos(go - pose.heading));
      pose.heading += clamp(away, -1.25, 1.25) * air;
      this.beat += dt * mix(9, 27, air);
      const lift = Math.sin(this.beat);
      pose.open = [mix(pose.open[0], 0.42 + 0.92 * lift, air), mix(pose.open[1], 0.4 + 0.8 * Math.sin(this.beat - 0.5), air)];
      pose.drag = mix(pose.drag, -0.42 * Math.cos(this.beat), air);
      pose.sweep = 0.12 * air;
      pose.legs *= 1 - clamp(air * 2);
      pose.at = [pose.at[0], pose.at[1] - 0.03 * lift * air, pose.at[2] + 0.8 * air];
      pose.roll += 0.12 * Math.sin(part * 9) * air;
      depth *= flight.gone ? clamp(1 - part * 1.6) : clamp((part - 0.1) * 1.4);
      if (part >= 1) {
        this.flight = undefined;
        this.hidden = flight.gone;
        flight.over();
      }
    }

    this.seen = { pose, camera };
    if (this.hidden) {
      this.scene.gl.bindFramebuffer(this.scene.gl.FRAMEBUFFER, null);
      this.scene.gl.clear(this.scene.gl.COLOR_BUFFER_BIT);
    } else this.scene.draw(pose, this.lens(camera, spot), { ...lit, depth }, { wall: this.walled ? wall : undefined });
    this.onFrame?.();
  }

  private swap() {
    if (!this.next) return;
    const { portrait, done } = this.next;
    this.next = undefined;
    this.closing = false;
    this.wear(portrait);
    done();
  }

  private along({ from, to, bend }: Flight, e: number): Spot {
    const size = mix(from.size, to.size, e);
    const [ax, ay] = [from.x + from.size / 2, from.y + from.size / 2];
    const [bx, by] = [to.x + to.size / 2, to.y + to.size / 2];
    const side = Math.sin(e * Math.PI) * bend + Math.sin(e * Math.PI * 3) * bend * 0.16;
    return { x: mix(ax, bx, e) + (by - ay) * side - size / 2, y: mix(ay, by, e) - (bx - ax) * side - size / 2, size };
  }

  /** On a slow computer fewer dots are better than fewer frames. */
  private pace(ms: number) {
    this.slow = this.slow * 0.95 + (ms > 26 ? 1 : 0) * 0.05;
    if (this.slow > 0.7 && this.scale > 0.5) {
      this.scale *= 0.8;
      this.slow = 0;
    }
  }
}
