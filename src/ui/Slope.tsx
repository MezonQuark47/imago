import { priceAt, type Terms } from "../market/state.ts";
import { coins, day, hourOf } from "./words.ts";

const [WIDE, HIGH] = [400, 76];
/** How much of the drawing the way down takes. The rest is level. */
const DOWN = 0.8;

/** The way of a falling price from its first day to its last, and where on it the price is now. */
export function Slope({ terms, now }: { terms: Terms; now?: number }) {
  const { price, endPrice, start, fallsUntil } = terms;
  const at = now === undefined ? 0 : Math.min(Math.max((now - start) / (fallsUntil - start), 0), 1 / DOWN);
  const x = at * DOWN * WIDE;
  const y = now === undefined ? 0 : Number(((price - priceAt(terms, now)) * 1000n) / (price - endPrice || 1n)) / 1000 * HIGH;
  const corner = DOWN * WIDE;
  return (
    <figure className="slope">
      <svg viewBox={`-6 -6 ${WIDE + 12} ${HIGH + 12}`} role="img" aria-label={`Falls from ${coins(price)} to ${coins(endPrice)} AGLS`}>
        <path className="gone" d={`M0 0L${corner} ${HIGH}H${WIDE}`} />
        <path d={at <= 1 ? `M${x} ${y}L${corner} ${HIGH}H${WIDE}` : `M${x} ${HIGH}H${WIDE}`} />
        {now !== undefined && <rect x={x - 5} y={y - 5} width={10} height={10} />}
      </svg>
      <figcaption>
        <span><b>{coins(price)}</b> {day(start)}, {hourOf(start)}</span>
        <span style={{ left: `${DOWN * 100}%` }}><b>{coins(endPrice)}</b> {day(fallsUntil)}, {hourOf(fallsUntil)}</span>
      </figcaption>
    </figure>
  );
}
