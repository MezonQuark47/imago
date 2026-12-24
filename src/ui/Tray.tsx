import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "./bits.tsx";

/** One task at a time. The next one comes from the side, the arrow goes back, and the card takes the height it needs. */
export function Tray({ step, title, onBack, children }: { step: string; title?: string; onBack?: () => void; children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();
  const [first] = useState(step);
  const moved = useRef(false);
  if (step !== first) moved.current = true;

  useLayoutEffect(() => {
    const sizes = new ResizeObserver(([entry]) => setHeight(entry!.borderBoxSize[0]!.blockSize));
    sizes.observe(inner.current!);
    return () => sizes.disconnect();
  }, []);

  useEffect(() => {
    if (moved.current && document.activeElement === document.body) inner.current!.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
  }, [step]);

  return (
    <div className="tray" style={{ height }}>
      <div ref={inner}>
        <div key={step} className={`tray-page ${moved.current ? (onBack ? "deeper" : "back") : ""}`}>
          {title && (
            <header>
              <button type="button" className="icon-button" aria-label="Back" onClick={onBack}><Icon name="back" /></button>
              <h2>{title}</h2>
            </header>
          )}
          {children}
        </div>
      </div>
    </div>
  );
}
