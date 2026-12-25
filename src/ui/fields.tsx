import { type ReactNode, useId, useLayoutEffect, useRef, useState } from "react";
import { seconds } from "../chain/clock.ts";
import { Icon } from "./bits.tsx";
import { coins, typed } from "./words.ts";

interface RowProps<T> {
  label?: string;
  options: readonly (readonly [T, ReactNode])[];
  value: T | undefined;
  onChange: (value: T) => void;
}

/** Where the pressed button of a row is, so that one mark can slide there instead of two that blink. */
function usePressed(value: unknown) {
  const row = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ x: number; y: number; w: number; h: number; wide: number; high: number }>();
  useLayoutEffect(() => {
    const measure = () => {
      const box = row.current!;
      const on = box.querySelector<HTMLElement>('[aria-pressed="true"]');
      setAt(on ? { x: on.offsetLeft, y: on.offsetTop, w: on.offsetWidth, h: on.offsetHeight, wide: box.clientWidth, high: box.clientHeight } : undefined);
    };
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(row.current!);
    return () => sizes.disconnect();
  }, [value]);
  return [row, at] as const;
}

/** One of a few. The dark copy of the row lies on top and is cut down to the chosen one, so the letters change color exactly where it passes. */
export function Choice<T extends string | number>({ label, options, value, onChange }: RowProps<T>) {
  const [row, at] = usePressed(value);
  return (
    <div ref={row} className="choice" role="group" aria-label={label}>
      {options.map(([key, name]) => (
        <button key={key} type="button" aria-pressed={key === value} onClick={() => onChange(key)}>{name}</button>
      ))}
      {at && (
        <div className="choice-on" aria-hidden style={{ clipPath: `inset(${at.y}px ${at.wide - at.x - at.w}px ${at.high - at.y - at.h}px ${at.x}px)` }}>
          {options.map(([key, name]) => <span key={key}>{name}</span>)}
        </div>
      )}
    </div>
  );
}

/** The same thing where it changes the whole page below. */
export function Tabs<T extends string>({ label, options, value, onChange }: { label: string; options: readonly (readonly [T, string, number?])[]; value: T; onChange: (value: T) => void }) {
  const [row, at] = usePressed(value);
  return (
    <div ref={row} className="tabs" role="group" aria-label={label}>
      {options.map(([key, name, count]) => (
        <button key={key} type="button" aria-pressed={key === value} onClick={() => onChange(key)}>{name}{count !== undefined && <small>{count}</small>}</button>
      ))}
      {at && <i style={{ transform: `translateX(${at.x}px) scaleX(${at.w / 100})` }} />}
    </div>
  );
}

interface AmountProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Amounts worth starting from, one click away. */
  hints?: [name: string, amount: bigint][];
  autoFocus?: boolean;
}

export const isAmount = (text: string) => /^\d*[.,]?\d*$/.test(text);

export function Amount({ label, value, onChange, hints = [], autoFocus }: AmountProps) {
  const id = useId();
  return (
    <div className="amount">
      <label htmlFor={id}>{label}</label>
      <div className="amount-box">
        <input id={id} inputMode="decimal" autoComplete="off" placeholder="0" value={value} autoFocus={autoFocus} onChange={(event) => isAmount(event.target.value) && onChange(event.target.value)} />
        <span>AGLS</span>
      </div>
      {hints.length > 0 && (
        <div className="hints">
          {hints.map(([name, amount]) => (
            <button key={name} type="button" onClick={() => onChange(typed(amount))}>{name} <b>{coins(amount)}</b></button>
          ))}
        </div>
      )}
    </div>
  );
}

export function Field({ label, note, children }: { label: string; note?: ReactNode; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {note && <small>{note}</small>}
    </label>
  );
}

export const Switch = ({ on, onChange, children }: { on: boolean; onChange: (on: boolean) => void; children: ReactNode }) => (
  <label className="switch"><input type="checkbox" checked={on} onChange={() => onChange(!on)} /><span /> {children}</label>
);

/** A number that is easier to press than to type. */
export function Stepper({ label, value, most, onChange }: { label: string; value: number; most: number; onChange: (value: number) => void }) {
  const [text, setText] = useState<string>();
  const enter = (next: string) => {
    if (!/^\d*$/.test(next)) return;
    setText(next);
    if (Number(next) > 0) onChange(Math.min(Number(next), most));
  };
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" aria-label="One less" disabled={value <= 1} onClick={() => onChange(value - 1)}><Icon name="minus" /></button>
      <input inputMode="numeric" aria-label={label} value={text ?? value} onChange={(event) => enter(event.target.value)} onBlur={() => setText(undefined)} />
      <button type="button" aria-label="One more" disabled={value >= most} onClick={() => onChange(value + 1)}><Icon name="plus" /></button>
    </div>
  );
}

export const LASTS = [[1, "1 day"], [3, "3 days"], [7, "7 days"], [30, "30 days"], [180, "6 months"]] as const;
export const until = (days: number) => seconds() + days * 86_400 - 60;
