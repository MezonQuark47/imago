import { type PointerEvent, useMemo, useState } from "react";
import { formatEther } from "viem";
import { quickCard, useCard } from "../market/cards.ts";
import { piecePath } from "../market/paths.ts";
import { DAY } from "../market/queries.ts";
import type { Collection, Piece, Sale, State } from "../market/state.ts";
import { Art, Price, wallOf } from "./bits.tsx";
import { Link } from "./router.tsx";
import { ago, coins, day, dayOf } from "./words.ts";

const value = (n: bigint) => Number(formatEther(n));

/** Round steps of 1, 2 or 5 that cover the highest price in about four lines. */
function steps(top: number): number[] {
  const rough = top / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((n) => n * power).find((n) => n >= rough)!;
  return Array.from({ length: Math.ceil(top / step) + 1 }, (_, i) => +(i * step).toPrecision(6));
}

/** Every sale of the last thirty days, as the picture that was sold, at its day and its price. */
export function SalesChart({ state, collection, floor, now }: { state: State; collection: Collection; floor?: bigint; now: number }) {
  const from = now - 30 * DAY;
  const [near, setNear] = useState<string>();
  const { dots, lines, high } = useMemo(() => {
    const sales = collection.sales.filter((s) => s.time >= from);
    const lines = steps(Math.max(...sales.map((s) => value(s.price)), floor ? value(floor) : 0, 0.01));
    const high = lines.at(-1)!;
    return { lines, high, dots: sales.map((sale) => ({ sale, x: (sale.time - from) / (now - from), y: 1 - value(sale.price) / high })) };
  }, [collection, collection.sales.length, floor, from, now]);

  if (dots.length < 3) return null;
  const at = (y: number) => `${y * 100}%`;
  const floorAt = floor === undefined ? undefined : 1 - value(floor) / high;

  return (
    <figure className="chart">
      <figcaption>Sales in the last 30 days, in AGLS</figcaption>
      <div className="plot">
        {lines.map((n) => <div key={n} className="rule" style={{ top: at(1 - n / high) }}><span>{n}</span></div>)}
        {floorAt !== undefined && <div className="floor" style={{ top: at(floorAt) }}><span>Floor {coins(floor!)}</span></div>}
        {dots.map(({ sale, x, y }) => {
          const piece = state.piece(sale.collection, sale.id)!;
          const card = quickCard(state, piece);
          return (
            <Link
              key={sale.key} to={piecePath(state, sale)} className="dot" style={{ left: at(x), top: at(y) }} aria-label={`${card.name}, ${coins(sale.price)} AGLS, ${ago(sale.time, now)}`}
              onPointerEnter={() => setNear(sale.key)} onPointerLeave={() => setNear(undefined)} onFocus={() => setNear(sale.key)} onBlur={() => setNear(undefined)}
            >
              <Art card={card} />
              {near === sale.key && (
                <span className={x > 0.75 ? "tip left" : "tip"}><Price value={sale.price} /><b>{card.name}</b><small>{ago(sale.time, now)}</small></span>
              )}
            </Link>
          );
        })}
      </div>
      <div className="days">{[30, 20, 10, 0].map((d) => <span key={d}>{d === 0 ? "Today" : day(now - d * DAY)}</span>)}</div>
    </figure>
  );
}

const DAYS = 30;

/** Thirty days of sales. Each is the picture that was sold, laid on the pile of its day. */
export function Piles({ state, now }: { state: State; now: number }) {
  const today = dayOf(now);
  const piles = useMemo(() => {
    const piles = Array.from({ length: DAYS }, (): Sale[] => []);
    for (const sale of state.sales) {
      const ago = Math.max(0, Math.round((today - dayOf(sale.time)) / DAY));
      if (ago < DAYS) piles[DAYS - 1 - ago]!.push(sale);
    }
    return piles;
  }, [state, state.sales.length, today]);
  const most = Math.max(...piles.map((p) => p.length));
  if (piles.flat().length < 5) return null;
  return (
    <figure className="piles" style={{ "--most": most } as object}>
      {piles.map((pile, i) => {
        const date = new Date((today - (DAYS - 1 - i) * DAY + DAY / 2) * 1000);
        return (
          <div key={date.getTime()}>
            {pile.map((sale) => <Sold key={sale.key} state={state} sale={sale} now={now} />)}
            <p>{date.getDate()}{(i === 0 || date.getDate() === 1) && <b>{date.toLocaleDateString("en-GB", { month: "long" })}</b>}</p>
          </div>
        );
      })}
    </figure>
  );
}

function Sold({ state, sale, now }: { state: State; sale: Sale; now: number }) {
  const card = useCard(state, state.piece(sale.collection, sale.id)!);
  const words = `${card.name}, ${coins(sale.price)} AGLS, ${ago(sale.time, now)}`;
  return <Link to={piecePath(state, sale)} aria-label={words} data-tip={words} style={wallOf(card.wall)}><Art card={card} /></Link>;
}

const [WIDE, HIGH] = [600, 150];

/** What one piece has sold for so far. Every step is one owner, as long as they kept it. */
export function PriceLine({ piece, now }: { piece: Piece; now: number }) {
  const [near, setNear] = useState<number>();
  const { sales } = piece;
  if (sales.length < 2) return null;
  const [first, top] = [sales[0]!.time, Math.max(...sales.map((s) => value(s.price))) * 1.1];
  const x = (time: number) => ((time - first) / Math.max(1, now - first)) * WIDE;
  const steps = sales.map((sale, i) => ({ sale, from: x(sale.time), to: x(sales[i + 1]?.time ?? now), y: HIGH - (value(sale.price) / top) * HIGH }));
  const seek = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const px = ((event.clientX - box.x) / box.width) * WIDE;
    setNear(Math.max(0, steps.findLastIndex(({ from }) => from <= px)));
  };
  const at = near ?? steps.length - 1;
  const { sale, from, to, y } = steps[at]!;
  return (
    <figure className="price-line" onPointerMove={seek} onPointerLeave={() => setNear(undefined)}>
      <figcaption><Price value={sale.price} /> <span className="quiet">{ago(sale.time, now)}</span></figcaption>
      <svg viewBox={`-6 -6 ${WIDE + 12} ${HIGH + 12}`} role="img" aria-label={`Sold ${sales.length} times. The list is below.`}>
        <line x1={0} x2={WIDE} y1={HIGH} y2={HIGH} />
        <path d={steps.map((s, i) => `${i ? "V" : `M${s.from.toFixed(1)} `}${s.y.toFixed(1)}H${s.to.toFixed(1)}`).join("")} />
        <line className="now" x1={from} x2={to} y1={y} y2={y} />
      </svg>
    </figure>
  );
}
