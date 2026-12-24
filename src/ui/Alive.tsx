import { type PointerEvent, type RefObject, useEffect, useRef, useState } from "react";
import type { Life } from "../butterfly/life.ts";
import type { Portrait } from "../butterfly/portrait.ts";
import { enter, exit, look, sleep, wake } from "../butterfly/stage.ts";

interface Props {
  portrait: Portrait;
  /** The square in which the finished picture would hang. The butterfly sits where it sits in the picture. */
  spot: RefObject<HTMLElement | null>;
  /** How it comes onto the page. */
  entrance: "fly" | "unfold" | "wake";
  /** Milliseconds to leave the page alone first, while a picture is still flying to its place. */
  wait?: number;
  /** There is only one of these canvases, so a place that is out of sight gives it back. */
  idle?: boolean;
  onReady?: (life: Life) => void;
}

/** A living butterfly on the wall behind the page. */
export function Alive({ portrait, spot, entrance, wait = 0, idle = false, onReady }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const life = useRef<Life>(undefined);
  const [on, setOn] = useState(false);
  const first = useRef(portrait);
  const been = useRef(false);

  useEffect(() => {
    if (idle) return;
    const box = host.current!;
    let stop = () => {};
    const begin = setTimeout(() => {
      const one = enter(box, first.current);
      if (!one) return;
      life.current = one;
      const measure = () => {
        const [a, b] = [one.canvas.getBoundingClientRect(), spot.current?.getBoundingClientRect()];
        if (b) one.spot = { x: b.x - a.x, y: b.y - a.y, size: b.width };
        one.refresh();
      };
      measure();
      one.follow(0, 0);
      one.walled = first.current.near !== undefined;
      one.goal = one.guide = undefined;
      one.part = one.air = 0;
      one.show(first.current);
      const { innerWidth: w } = window;
      if (entrance === "fly" && !been.current) void one.arrive({ x: w * 1.02, y: -one.spot.size * 0.5, size: one.spot.size * 0.55 });
      if (entrance === "unfold" && !been.current) one.unfold();
      been.current = true;
      one.onFrame = () => {
        one.onFrame = undefined;
        setOn(true);
        onReady?.(one);
      };

      const sizes = new ResizeObserver(measure);
      sizes.observe(box);
      if (spot.current) sizes.observe(spot.current);
      const seen = new IntersectionObserver(([entry]) => (entry!.isIntersecting ? one.start() : one.stop()));
      seen.observe(box);
      const move = (event: globalThis.PointerEvent) => {
        const b = spot.current?.getBoundingClientRect();
        if (b) one.follow((event.clientX - b.x - b.width / 2) / (window.innerWidth / 2), (event.clientY - b.y - b.height / 2) / (window.innerHeight / 2));
      };
      window.addEventListener("pointermove", move, { passive: true });
      one.start();
      stop = () => {
        sizes.disconnect();
        seen.disconnect();
        window.removeEventListener("pointermove", move);
      };
    }, been.current ? 0 : wait);
    return () => {
      clearTimeout(begin);
      stop();
      exit(box);
      setOn(false);
      life.current = undefined;
    };
  }, [idle]);

  useEffect(() => {
    if (first.current === portrait) return;
    first.current = portrait;
    void life.current?.change(portrait);
  }, [portrait]);

  return <div ref={host} className={on ? "alive on" : "alive"} />;
}

/** For the picture on a card: it wakes up under the pointer and goes back to sleep when the pointer leaves. */
export function awake(portrait: Portrait | undefined) {
  if (!portrait) return {};
  const seek = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    look(event.currentTarget, ((event.clientX - box.x) / box.width) * 2 - 1, ((event.clientY - box.y) / box.height) * 2 - 1);
  };
  return {
    onPointerEnter: (event: PointerEvent<HTMLElement>) => event.pointerType === "mouse" && wake(event.currentTarget, portrait),
    onPointerMove: seek,
    onPointerLeave: (event: PointerEvent<HTMLElement>) => sleep(event.currentTarget),
  };
}
