/** Where the pictures are made. art/render.mjs opens this page and asks for one after the other. */
import { CLOSEUPS } from "../src/butterfly/closeups.ts";
import { KALEIDOSCOPE } from "../src/butterfly/kaleidoscope.ts";
import { MANY } from "../src/butterfly/many.ts";
import { closeup, portrait } from "../src/butterfly/portrait.ts";
import { type Camera, DAYLIGHT, REST, Scene } from "../src/butterfly/scene.ts";
import { CELL, COLUMNS, SPAN } from "../src/butterfly/sheet.ts";

const SETS = { kaleidoscope: KALEIDOSCOPE.map(portrait), "under-glass": CLOSEUPS.map(closeup), "many-of-a-kind": MANY.map(portrait) };

const canvas = document.createElement("canvas");
canvas.width = canvas.height = 2400;
const scene = new Scene(canvas, { skin: 4096, relief: 4096, shade: 1024 }, KALEIDOSCOPE[0]!);
let worn = "";

async function take(set: keyof typeof SETS, id: number, size: number, quality: number): Promise<string> {
  const { key, one, near, pose, camera, light, wall } = SETS[set][id - 1]!;
  if (worn !== key) scene.wear(one, near);
  worn = key;
  scene.draw(pose, camera, light, { wall });
  let from: HTMLCanvasElement = canvas;
  // Halving step by step keeps the scales from turning into noise.
  for (let side = canvas.width; side > size; ) {
    side = Math.max(size, side / 2);
    const smaller = document.createElement("canvas");
    smaller.width = smaller.height = side;
    const paper = smaller.getContext("2d")!;
    paper.imageSmoothingQuality = "high";
    paper.drawImage(from, 0, 0, side, side);
    from = smaller;
  }
  document.body.replaceChildren(from);
  return from.toDataURL("image/webp", quality).split(",")[1]!;
}

const FAR = 14;
const ABOVE: Camera = { eye: [0, SPAN.middle, FAR], look: [0, SPAN.middle, 0.2], lens: (Math.atan(SPAN.size / 2 / (FAR - 0.2)) * 360) / Math.PI, shift: [0, 0] };

/** One of them without its wall but with its shadow, to be put down many times over. */
async function cutout(set: keyof typeof SETS, id: number, quality: number): Promise<string> {
  const { key, one } = SETS[set][id - 1]!;
  if (worn !== key) scene.wear(one);
  worn = key;
  scene.draw({ ...REST, open: [0.2, 0.16], time: one.seed }, ABOVE, DAYLIGHT);
  const paper = document.createElement("canvas");
  paper.width = paper.height = CELL;
  const pen = paper.getContext("2d")!;
  pen.imageSmoothingQuality = "high";
  pen.drawImage(canvas, 0, 0, CELL, CELL);
  document.body.replaceChildren(paper);
  return paper.toDataURL("image/webp", quality).split(",")[1]!;
}

/** All of them from straight above on one sheet, the wings in the upper half and the bodies below, for the swarm on the site. */
async function sheet(quality: number): Promise<string> {
  const all = SETS.kaleidoscope;
  const rows = Math.ceil(all.length / COLUMNS);
  const paper = document.createElement("canvas");
  paper.width = COLUMNS * CELL;
  paper.height = rows * CELL * 2;
  const pen = paper.getContext("2d")!;
  pen.imageSmoothingQuality = "high";
  const light = { ...DAYLIGHT, key: [-0.25, 0.3, 0.95] as [number, number, number], depth: 0 };
  all.forEach(({ one }, i) => {
    scene.wear(one);
    (["wings", "body"] as const).forEach((only, half) => {
      scene.draw({ ...REST, open: [0.03, 0.02], legs: 0, time: one.seed }, ABOVE, light, { only });
      pen.drawImage(canvas, (i % COLUMNS) * CELL, (Math.floor(i / COLUMNS) + half * rows) * CELL, CELL, CELL);
    });
  });
  worn = "";
  document.body.replaceChildren(paper);
  return paper.toDataURL("image/webp", quality).split(",")[1]!;
}

Object.assign(window, { take, cutout, sheet, counts: Object.fromEntries(Object.entries(SETS).map(([name, all]) => [name, all.length])) });
document.title = "ready";
