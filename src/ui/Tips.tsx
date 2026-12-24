import { useEffect, useRef } from "react";

const FIRST = 420;
const NEIGHBOUR = 350;

/** Names for things that are only drawn. The first one takes its time, the ones beside it come at once. */
export function Tips() {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const tip = box.current!;
    let over: HTMLElement | null = null;
    let timer = 0;
    let closed = -NEIGHBOUR;

    const show = () => {
      if (!over?.isConnected) return;
      tip.textContent = over.dataset.tip!;
      tip.showPopover();
      const at = over.getBoundingClientRect();
      const half = tip.offsetWidth / 2;
      const above = at.top > 64;
      tip.classList.toggle("above", above);
      tip.style.left = `${Math.min(window.innerWidth - half - 8, Math.max(half + 8, at.left + at.width / 2))}px`;
      tip.style.top = `${above ? at.top - tip.offsetHeight - 8 : at.bottom + 8}px`;
    };
    const hide = () => {
      clearTimeout(timer);
      if (tip.matches(":popover-open")) {
        tip.hidePopover();
        closed = performance.now();
      }
      over = null;
    };
    const enter = (event: Event) => {
      const next = (event.target as Element).closest<HTMLElement>("[data-tip]");
      if (next === over) return;
      hide();
      if (!next || (event.type === "focusin" && !next.matches(":focus-visible"))) return;
      over = next;
      tip.classList.toggle("quick", performance.now() - closed < NEIGHBOUR);
      timer = window.setTimeout(show, performance.now() - closed < NEIGHBOUR || event.type === "focusin" ? 0 : FIRST);
    };
    const events = [["pointerover", enter], ["focusin", enter], ["focusout", hide], ["pointerdown", hide], ["wheel", hide], ["keydown", hide]] as const;
    for (const [name, act] of events) document.addEventListener(name, act, { passive: true });
    return () => {
      clearTimeout(timer);
      for (const [name, act] of events) document.removeEventListener(name, act);
    };
  }, []);

  return <div ref={box} popover="manual" className="tip-box" aria-hidden />;
}
