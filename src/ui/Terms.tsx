import { type ReactNode, useState } from "react";
import { seconds } from "../chain/clock.ts";
import { DAY } from "../market/queries.ts";
import { falls, type Terms } from "../market/state.ts";
import { useNow } from "./bits.tsx";
import { Amount, Choice, LASTS, Switch } from "./fields.tsx";
import { Moment, soon } from "./Moment.tsx";
import { Slope } from "./Slope.tsx";
import { coins, readCoins, typed } from "./words.ts";

/** What somebody has entered about a sale so far. */
export interface Plan {
  amount: string;
  falling: boolean;
  low: string;
  falls: number;
  days: number;
  opens?: number;
}

export const PLAN: Plan = { amount: "", falling: false, low: "", falls: 3 * DAY, days: 30 };
const FALLS = [[DAY, "1 day"], [3 * DAY, "3 days"], [7 * DAY, "7 days"], [30 * DAY, "30 days"]] as const;
/** How long a price that has fallen stays where it is. */
const RESTS = 30 * DAY;
/** The contract takes 180 days, counted from the block the transaction lands in. */
const MOST = 180 * DAY - 60;

/** What would lead to the same sale again, for somebody who wants to change it. */
export function planOf(terms: Terms, now: number): Plan {
  const time = terms.fallsUntil - terms.start;
  return {
    ...PLAN, amount: typed(terms.price), opens: terms.start > now ? terms.start : undefined,
    ...(falls(terms) && { falling: true, low: typed(terms.endPrice), falls: FALLS.find(([long]) => long >= time)?.[0] ?? 30 * DAY }),
  };
}

/** The same for the contract, or nothing while a price is missing or would not fall. */
export function termsOf({ amount, falling, low, falls, days, opens = 0 }: Plan, end?: number): Terms | undefined {
  const price = readCoins(amount);
  const endPrice = falling ? readCoins(low) : price;
  if (!price || !endPrice || (falling && endPrice >= price)) return undefined;
  const now = seconds();
  const start = Math.max(opens, now);
  const fallsUntil = falling ? start + falls : start;
  const expiry = Math.min(end ?? (falling ? fallsUntil + RESTS : start + days * DAY - 60), now + MOST);
  return { price, endPrice, start, fallsUntil: Math.min(fallsUntil, expiry), expiry };
}

interface Props {
  plan: Plan;
  onChange: (plan: Plan) => void;
  label?: string;
  hints?: [name: string, amount: bigint][];
  /** Set when something else already says how long it is for sale. */
  endless?: boolean;
  autoFocus?: boolean;
  children?: ReactNode;
}

/** The fields for a price, with the way down if it falls. */
export function PriceFields({ plan, onChange, label = "Price", hints, endless, autoFocus, children }: Props) {
  const change = (next: Partial<Plan>) => onChange({ ...plan, ...next });
  const now = useNow();
  const [price, low, terms] = [readCoins(plan.amount), readCoins(plan.low), termsOf(plan)];
  return (
    <>
      <Amount label={plan.falling ? "Starts at" : label} value={plan.amount} onChange={(amount) => change({ amount })} hints={hints} autoFocus={autoFocus} />
      {plan.falling && (
        <>
          <Amount label="Falls to" value={plan.low} onChange={(next) => change({ low: next })} hints={price ? [["Half of it", price / 2n], ["A tenth", price / 10n]] : []} />
          {price !== undefined && low !== undefined && low >= price && <p className="problem">It can only fall, so this has to be less than {coins(price)} AGLS.</p>}
          <Choice label="How long it takes" options={FALLS} value={plan.falls as 86_400} onChange={(falls) => change({ falls })} />
          {terms && <Slope terms={terms} />}
        </>
      )}
      {!plan.falling && !endless && <Choice label="For how long" options={LASTS} value={plan.days as 30} onChange={(days) => change({ days })} />}
      <Later opens={plan.opens} now={now} onChange={(opens) => change({ opens })} />
      {children}
    </>
  );
}

const WAYS = [["fixed", "Fixed price"], ["falling", "Falling price"]] as const;

/** The same for copies, which are never auctioned. */
export const CopyPrice = (props: Omit<Props, "label">) => (
  <>
    <Choice label="How to sell" options={WAYS} value={props.plan.falling ? "falling" : "fixed"} onChange={(way) => props.onChange({ ...props.plan, falling: way === "falling" })} />
    <PriceFields {...props} label="Price of a copy" />
  </>
);

/** A sale can begin at a moment of its own. */
export function Later({ opens, now, onChange }: { opens?: number; now: number; onChange: (opens?: number) => void }) {
  const [before, setBefore] = useState(opens);
  const turn = (on: boolean) => {
    if (!on) setBefore(opens);
    onChange(on ? (before ?? soon(now)) : undefined);
  };
  return (
    <div className="later">
      <Switch on={opens !== undefined} onChange={turn}>Open it later</Switch>
      {opens !== undefined && <Moment value={opens} now={now} onChange={onChange} />}
    </div>
  );
}
