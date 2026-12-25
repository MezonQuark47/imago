import { type ButtonHTMLAttributes, memo, type ReactNode, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { seconds } from "../chain/clock.ts";
import type { Card } from "../market/cards.ts";
import { Link } from "./router.tsx";
import { coins, left, short } from "./words.ts";

function clock(every: number) {
  const listeners = new Set<() => void>();
  const read = () => Math.floor(seconds() / every) * every;
  let now = read();
  let timer: ReturnType<typeof setInterval> | undefined;
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    timer ??= setInterval(() => {
      const next = read();
      if (next === now) return;
      now = next;
      for (const each of listeners) each();
    }, 250);
    return () => {
      listeners.delete(listener);
      if (listeners.size > 0) return;
      clearInterval(timer);
      timer = undefined;
    };
  };
  return () => useSyncExternalStore(subscribe, () => (timer ? now : (now = read())));
}

/** Seconds since 1970, ticking every second, or only four times a minute for whole pages. */
export const useSecond = clock(1);
export const useNow = clock(15);

export function Price({ value }: { value: bigint }) {
  return <span className="price">{coins(value)} <i>AGLS</i></span>;
}

/** A number of which only the digits that change move, up when it grows and down when it shrinks. */
export function Roll({ text }: { text: string }) {
  return (
    <span className="roll">
      <span className="unseen">{text}</span>
      <span aria-hidden>{[...text].map((sign, i) => (/\d/.test(sign) ? <Digit key={text.length - i} sign={sign} /> : <span key={`${sign}${text.length - i}`}>{sign}</span>))}</span>
    </span>
  );
}

function Digit({ sign }: { sign: string }) {
  const [{ now, old, turn }, setFace] = useState<{ now: string; old?: string; turn: number }>({ now: sign, turn: 0 });
  if (sign !== now) setFace({ now: sign, old: now, turn: turn + 1 });
  return (
    <span className={old !== undefined && old > now ? "digit fell" : "digit"}>
      {old !== undefined && <i key={`-${turn}`}>{old}</i>}
      <b key={turn} className={old === undefined ? "" : "came"}>{now}</b>
    </span>
  );
}

export function Countdown({ endsAt }: { endsAt: number }) {
  const rest = endsAt - useSecond();
  return <time className={rest < 600 ? "countdown soon" : "countdown"}>{rest > 0 ? <Roll text={left(rest)} /> : "Over"}</time>;
}

const DYES = ["#cf2e22", "#ef8417", "#f2cb2e", "#3fae5a", "#10a7a4", "#3059d8", "#6a35c9", "#ec86a6", "#7d4c2c", "#1b1922", "#b9d2ea", "#d3e8c4"];
const WINGS = ["M12 12C8 2 1 1 1 5s5 8 11 7z", "M12 12L2 2v10z", "M12 12A10 10 0 0 0 2 2v5a5 5 0 0 0 10 5z", "M12 12L6 1 1 6z"];

function lookOf(address: string) {
  const byte = (i: number) => Number.parseInt(address.slice(2 + i * 2, 4 + i * 2), 16);
  const ground = byte(3) % DYES.length;
  const upper = (ground + 1 + (byte(9) % (DYES.length - 1))) % DYES.length;
  const lower = (upper + 1 + (byte(12) % (DYES.length - 1))) % DYES.length;
  return {
    ground: DYES[ground]!,
    wings: <><path fill={DYES[upper]} d={WINGS[byte(15) % 4]} /><path fill={DYES[lower === ground ? upper : lower]} d={WINGS[byte(17) % 4]} transform="translate(12 12) scale(.8 -.8) translate(-12 -12)" /></>,
  };
}

/** Everybody gets a small butterfly of their own, drawn from their address. */
export const Mark = memo(({ address, size = 24 }: { address: string; size?: number }) => {
  const { ground, wings } = lookOf(address);
  return (
    <svg className="mark" width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <path fill={ground} d="M0 0h24v24H0z" />
      {[1, -1].map((side) => <g key={side} transform={`translate(12 12) scale(${side} 1) translate(-12 -12)`}>{wings}</g>)}
    </svg>
  );
});

/** The same one, large and in the air. */
export function Flutter({ address }: { address: string }) {
  const { wings } = lookOf(address);
  return <div className="flutter" aria-hidden>{["left", "right"].map((side) => <svg key={side} className={side} viewBox="0 0 12 24">{wings}</svg>)}</div>;
}

export const dyeOfPerson = (address: string) => lookOf(address).ground;

export function Who({ address, me, size = 20 }: { address: string; me?: string; size?: number }) {
  return (
    <Link to={`/u/${address}`} className="who">
      <Mark address={address} size={size} />
      {address === me ? "You" : short(address)}
    </Link>
  );
}

/** Every picture that has been on the screen, and how wide it is for its height. */
const shown = new Map<string, number>();
export const shapeOf = (src: string | undefined) => shown.get(src ?? "") ?? 1;

/** A picture that is never an empty box: first the colors of its wall, then itself. */
export function Art({ card, size = "small", eager, onReady }: { card: Card; size?: "small" | "medium" | "large"; eager?: boolean; onReady?: () => void }) {
  const src = card[size];
  const image = useRef<HTMLImageElement>(null);
  const [ready, setReady] = useState(() => (src ? shown.has(src) : false));
  const arrive = () => {
    const { naturalWidth: w, naturalHeight: h } = image.current!;
    shown.set(src!, w && h ? w / h : 1);
    setReady(true);
    onReady?.();
  };
  useEffect(() => {
    if (src && image.current?.complete && image.current.naturalWidth > 0) arrive();
  }, [src]);
  // Until the large file is here, the smaller one that everybody has just looked at does the job.
  const standIn = useMemo(() => (src && shown.has(src) ? undefined : [card.medium, card.small].find((s) => s !== undefined && s !== src && shown.has(s))), [src]);
  return (
    <span className="art" style={{ ...wallOf(card.wall), ...(standIn && { backgroundImage: `url(${standIn})` }) }}>
      {src && (
        <img
          ref={image} src={src} alt={card.name} draggable={false} decoding="async" loading={eager ? "eager" : "lazy"} className={ready ? "ready" : ""}
          onLoad={arrive}
        />
      )}
      {card.broken && <em>{card.hidden ? "Not shown here" : "This picture could not be found"}</em>}
    </span>
  );
}

export const wallOf = ([light, dark]: [string, string]) => ({ "--wall": light, "--wall-far": dark }) as object;

/** Runs something that takes a moment, and tells whether it is still running. */
export function useBusy(): [boolean, (work: () => Promise<unknown>) => void] {
  const [busy, setBusy] = useState(false);
  return [busy, (work) => {
    setBusy(true);
    void work().finally(() => setBusy(false));
  }];
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { look?: "main" | "quiet" | "plain"; busy?: boolean };

export function Button({ look = "quiet", busy, className = "", children, disabled, ...rest }: ButtonProps) {
  return (
    <button type="button" className={`button ${look} ${busy ? "busy" : ""} ${className}`} disabled={disabled || busy} {...rest}>
      {children}
    </button>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <h2>{title}</h2>
      {children}
    </div>
  );
}

export function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="square" aria-hidden>
      <path d={ICONS[name]} />
    </svg>
  );
}

const ICONS = {
  search: "M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM20 20l-4.8-4.8",
  close: "M5.5 5.5l13 13M18.5 5.5l-13 13",
  plus: "M12 5v14M5 12h14",
  check: "M4.5 12.5l5 5 10-11",
  down: "M6 9.5l6 6 6-6",
  out: "M8 16L17 7M9 7h8v8",
  back: "M14 5l-7 7 7 7",
  next: "M10 5l7 7-7 7",
  bag: "M5 8.5h14V20H5zM9 8.5V7a3 3 0 0 1 6 0v1.5",
  copy: "M9 9h10v10H9zM5 15V5h10",
  star: "M12 4l2.5 5.2 5.7.7-4.2 3.9 1.1 5.7L12 16.7l-5.1 2.8L8 13.8 3.8 9.9l5.7-.7z",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  bell: "M5.5 17h13M7.5 17v-6a4.5 4.5 0 0 1 9 0v6M12 6.5V4.5M10.5 20h3",
  whole: "M14 5h5v5M10 19H5v-5M19 5l-6 6M5 19l6-6",
  minus: "M5 12h14",
  falls: "M4 6.5l6 6 3.5-3.5 6.5 8M20 11.5V17h-5.5",
  person: "M12 11.5a3.75 3.75 0 1 0 0-7.5 3.75 3.75 0 0 0 0 7.5zM5 19.5c.4-3.4 3.2-5 7-5s6.6 1.6 7 5",
} as const;
