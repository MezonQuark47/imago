/**
 * The two places where butterflies live. The stage is the large one, on the first page and on the page of a piece. The twin
 * slips into whatever card the pointer is over. Each keeps one canvas for the whole visit, because setting one up takes a moment.
 */
import { shared } from "../ui/shared.ts";
import { Life, type Spot } from "./life.ts";
import type { Portrait } from "./portrait.ts";
import { Swarm } from "./swarm.ts";

const built = shared(0);

/** Grows when the graphics card has dropped everything, as it does when its driver starts anew. The page is then set up again. */
export const useBuilt = built.use;

function canvasOf(className: string) {
  const canvas = document.createElement("canvas");
  const time = built.get();
  canvas.className = className;
  canvas.setAttribute("aria-hidden", "true");
  canvas.addEventListener("webglcontextlost", () => {
    if (time !== built.get()) return;
    star?.stop();
    twin?.stop();
    void flock?.then((swarm) => swarm?.stop());
    star = twin = house = card = flock = able = undefined;
    built.set(time + 1);
  });
  return canvas;
}

let failed = false;
let able: boolean | undefined;

/** Without WebGL2 the finished pictures are shown, which are the same butterflies holding still. */
export const canLive = () => !failed && (able ??= document.createElement("canvas").getContext("webgl2") !== null);

function bring(detail: ConstructorParameters<typeof Life>[1], className: string, portrait: Portrait): Life | undefined {
  if (!canLive()) return undefined;
  try {
    return new Life(canvasOf(className), detail, portrait);
  } catch {
    failed = true;
    return undefined;
  }
}

let star: Life | undefined;
let house: HTMLElement | undefined;

export function enter(host: HTMLElement, portrait: Portrait): Life | undefined {
  star ??= bring({ skin: 2048, relief: 2048, shade: 768 }, "stage-canvas", portrait);
  if (!star) return undefined;
  house = host;
  host.append(star.canvas);
  return star;
}

export function exit(host: HTMLElement) {
  if (house !== host) return;
  star?.stop();
  star?.canvas.remove();
  house = undefined;
}

let flock: Promise<Swarm | undefined> | undefined;

/** All of a collection at once, from the one sheet they are painted on. */
export const gather = (sheet: string, count: number) => (flock ??= (async () => {
  if (!canLive()) return undefined;
  try {
    const picture = await createImageBitmap(await (await fetch(sheet)).blob(), { premultiplyAlpha: "premultiply" });
    return new Swarm(canvasOf("flock"), picture, count);
  } catch {
    return undefined;
  }
})());

/** After a purchase the butterfly flies to its new owner's wallet, if there is one on the page. It may be asked to come back. */
export async function flyHome(back = false): Promise<void> {
  const to = document.querySelector("[data-home]")?.getBoundingClientRect();
  if (!star || !house || !to || star.walled) return;
  const box = star.canvas.getBoundingClientRect();
  if (box.bottom < 120) return;
  const size = 34;
  const spot: Spot = { x: to.x + to.width / 2 - box.x - size / 2, y: to.y + to.height / 2 - box.y - size / 2, size };
  // Over everything else on the page for as long as it is in the air.
  const from = house;
  from.classList.add("aloft");
  await star.leave(spot);
  from.classList.remove("aloft");
  document.querySelector("[data-home]")?.animate([{ transform: "scale(1)" }, { transform: "scale(1.14)" }, { transform: "scale(1)" }], { duration: 420, easing: "ease-out" });
  if (!back) return;
  star.show();
  star.unfold();
}

let twin: Life | undefined;
let card: HTMLElement | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;

export function wake(host: HTMLElement, portrait: Portrait) {
  clearTimeout(timer);
  timer = setTimeout(() => {
    twin ??= bring({ skin: 2048, relief: 1024, shade: 512 }, "twin", portrait);
    if (!twin) return;
    const { canvas } = twin;
    const life = twin;
    card = host;
    life.stop();
    canvas.classList.remove("on");
    host.append(canvas);
    life.walled = true;
    life.spot = { x: 0, y: 0, size: host.clientWidth };
    life.follow(0, 0);
    life.show(portrait);
    life.onFrame = () => {
      life.onFrame = undefined;
      canvas.classList.add("on");
    };
    life.start();
  }, 70);
}

export function look(host: HTMLElement, x: number, y: number) {
  if (card === host) twin?.follow(x, y);
}

export function sleep(host: HTMLElement) {
  clearTimeout(timer);
  if (card !== host || !twin) return;
  const life = twin;
  life.canvas.classList.remove("on");
  timer = setTimeout(() => {
    life.stop();
    life.canvas.remove();
    card = undefined;
  }, 320);
}
