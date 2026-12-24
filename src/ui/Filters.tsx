import { type ReactNode, useEffect, useMemo, useState } from "react";
import { dyeOf } from "../market/colors.ts";
import { Icon, Roll } from "./bits.tsx";
import { isAmount } from "./fields.tsx";

export function FilterGroup({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <section className={open ? "filter open" : "filter"}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{title}<Icon name="down" /></button>
      <div inert={!open}><div>{children}</div></div>
    </section>
  );
}

/** Puts a value into a list of chosen ones, or takes it out again. */
export const toggled = (chosen: string[], value: string) => (chosen.includes(value) ? chosen.filter((v) => v !== value) : [...chosen, value]);

interface PickProps {
  options: { key: string; name: string; count: number }[];
  chosen: string[];
  onChange: (chosen: string[]) => void;
}

/** Several values may be chosen, and each says how many pieces it would bring. */
export function Pick({ options, chosen, onChange }: PickProps) {
  return (
    <ul className={options.length > 9 ? "pick long" : "pick"}>
      {options.map(({ key, name, count }) => {
        const on = chosen.includes(key);
        return (
          <li key={key}>
            <button type="button" aria-pressed={on} disabled={count === 0 && !on} onClick={() => onChange(toggled(chosen, key))}>
              <i>{on && <Icon name="check" />}</i><span>{name}</span><small><Roll text={String(count)} /></small>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** The same for colors, which are quicker to see than to read. */
export function Colors({ options, chosen, onChange }: PickProps) {
  return (
    <ul className="colors">
      {options.map(({ key, name, count }) => (
        <li key={key}>
          <button type="button" style={{ "--dye": dyeOf(key) } as object} aria-pressed={chosen.includes(key)} disabled={count === 0 && !chosen.includes(key)} onClick={() => onChange(toggled(chosen, key))}>
            <i /><span>{name}</span><small><Roll text={String(count)} /></small>
          </button>
        </li>
      ))}
    </ul>
  );
}

const BARS = 25;
const FINE = 1000;

/** Prices spread out so that cheap and dear ones both have room. */
function scaleOf(all: number[]) {
  const [low, high] = [Math.min(...all), Math.max(...all)];
  const wide = Math.log(high / low);
  return {
    at: (price: number) => Math.min(1, Math.max(0, Math.log(price / low) / wide)),
    price: (at: number) => Number((low * Math.exp(at * wide)).toPrecision(2)),
  };
}

interface RangeProps {
  /** Every price there is, for the width of the scale. */
  all: number[];
  /** The ones that the other filters leave. */
  prices: number[];
  from?: string;
  to?: string;
  onChange: (next: { from?: string; to?: string }) => void;
}

/** Where the prices lie, with a handle on each side of what one is ready to pay. */
export function PriceRange({ all, prices, from, to, onChange }: RangeProps) {
  const [draft, setDraft] = useState<{ from?: string; to?: string; low?: number; high?: number }>();
  const useful = all.length > 3 && Math.max(...all) > Math.min(...all) * 1.2;
  const scale = useMemo(() => scaleOf(useful ? all : [1, 2]), [all, useful]);
  const bars = useMemo(() => {
    const counts = new Array<number>(BARS).fill(0);
    for (const price of prices) counts[Math.min(BARS - 1, Math.floor(scale.at(price) * BARS))]!++;
    const most = Math.max(1, ...counts);
    return counts.map((n) => (n === 0 ? 0 : 0.16 + 0.84 * (n / most)));
  }, [prices, scale]);
  // A handle stays where it was let go, even though the price under it is a rounded one.
  useEffect(() => setDraft((old) => (old && (old.from || undefined) === from && (old.to || undefined) === to ? old : undefined)), [from, to]);

  const now: NonNullable<typeof draft> = draft ?? { from, to };
  const place = (text: string | undefined, end: number) => (Number(text) > 0 ? scale.at(Number(text)) : end);
  const [low, high] = [now.low ?? place(now.from, 0), now.high ?? place(now.to, 1)];
  const apply = () => {
    if (!draft) return;
    const next = { from: draft.from || undefined, to: draft.to || undefined };
    if (next.from !== from || next.to !== to) onChange(next);
  };
  const slide = (side: "from" | "to") => (value: number) => {
    const at = side === "from" ? Math.min(value / FINE, high - 0.02) : Math.max(value / FINE, low + 0.02);
    const text = at <= 0 || at >= 1 ? undefined : String(scale.price(at));
    setDraft(side === "from" ? { ...now, from: text, low: at } : { ...now, to: text, high: at });
  };
  const handle = (side: "from" | "to", at: number) => (
    <input
      type="range" min={0} max={FINE} step={FINE / 50} value={Math.round(at * FINE)} aria-label={side === "from" ? "Lowest price" : "Highest price"} aria-valuetext={now[side] ? `${now[side]} AGLS` : "No limit"}
      onChange={(event) => slide(side)(Number(event.target.value))} onPointerUp={apply} onKeyUp={apply} onBlur={apply}
    />
  );
  const field = (side: "from" | "to", label: string) => (
    <input
      inputMode="decimal" placeholder={label} aria-label={`${label}, in AGLS`} value={now[side] ?? ""}
      onChange={(event) => isAmount(event.target.value) && setDraft(side === "from" ? { ...now, from: event.target.value, low: undefined } : { ...now, to: event.target.value, high: undefined })} onBlur={apply} onKeyDown={(event) => event.key === "Enter" && apply()}
    />
  );
  return (
    <div className="price-range">
      {useful && (
        <div className="hills">
          <div aria-hidden>{bars.map((tall, i) => <i key={i} className={(i + 0.5) / BARS >= low && (i + 0.5) / BARS <= high ? "in" : ""} style={{ transform: `scaleY(${tall})` }} />)}</div>
          <hr style={{ left: `${low * 100}%`, right: `${(1 - high) * 100}%` }} />
          {handle("from", low)}{handle("to", high)}
        </div>
      )}
      <div className="range">{field("from", "From")}<span>to</span>{field("to", "To")}<span>AGLS</span></div>
    </div>
  );
}

export function Chips({ chips, onClear }: { chips: { name: string; onRemove: () => void }[]; onClear: () => void }) {
  if (chips.length === 0) return null;
  return (
    <div className="chips">
      {chips.map(({ name, onRemove }) => <button key={name} type="button" aria-label={`Without ${name}`} onClick={onRemove}>{name} <Icon name="close" /></button>)}
      {chips.length > 1 && <button type="button" className="text-button" onClick={onClear}>Clear all</button>}
    </div>
  );
}
