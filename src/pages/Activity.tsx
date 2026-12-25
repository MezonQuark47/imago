import { useEffect, useMemo, useState } from "react";
import { isHidden } from "../market/hidden.ts";
import { DAY } from "../market/queries.ts";
import type { Happening, HappeningKind } from "../market/state.ts";
import { useMarket } from "../market/store.ts";
import { Button, Empty, Price, useNow } from "../ui/bits.tsx";
import { Piles } from "../ui/Charts.tsx";
import { Tabs } from "../ui/fields.tsx";
import { History } from "../ui/History.tsx";
import { useQuery } from "../ui/router.tsx";
import { dayName, dayOf, many } from "../ui/words.ts";
import { Waiting } from "./Waiting.tsx";

const GROUPS: Record<string, HappeningKind[]> = {
  sales: ["sale"],
  listings: ["list", "unlist"],
  auctions: ["bid", "auction", "cancel"],
  offers: ["offer", "withdraw"],
  new: ["mint", "create"],
};
const QUIET = new Set<HappeningKind>(["unlist", "withdraw", "mint"]);

export function ActivityPage() {
  const { state, waiting, version } = useMarket();
  const now = useNow();
  const [query, change] = useQuery();
  const [shown, setShown] = useState(40);
  const show = query.get("show") ?? "all";

  useEffect(() => {
    document.title = "Activity, Imago";
  }, []);

  const news = useMemo(() => state.happenings.filter((h) => !isHidden(h) && (GROUPS[show] ? GROUPS[show].includes(h.kind) : !QUIET.has(h.kind))).reverse(), [state, version, show]);
  const { today, sold } = useMemo(() => {
    const sold = new Map<number, { count: number; sum: bigint }>();
    for (const sale of state.sales) {
      const before = sold.get(dayOf(sale.time)) ?? { count: 0, sum: 0n };
      sold.set(dayOf(sale.time), { count: before.count + 1, sum: before.sum + sale.price });
    }
    return { today: state.sales.filter((s) => s.time > now - DAY), sold };
  }, [state, version, now]);
  const days = useMemo(() => {
    const days = new Map<number, Happening[]>();
    for (const h of news.slice(0, shown)) days.set(dayOf(h.time), [...(days.get(dayOf(h.time)) ?? []), h]);
    return [...days];
  }, [news, shown]);

  if (waiting) return <Waiting />;
  return (
    <div className="page">
      <header className="activity-head">
        <h1>Activity</h1>
        <p className="lead">{today.length > 0 ? <>{many(today.length, "sale")} in the last 24 hours, for <Price value={today.reduce((sum, s) => sum + s.price, 0n)} />.</> : "No sale in the last 24 hours."}</p>
      </header>
      <Piles state={state} now={now} />
      <Tabs label="What to show" options={[["all", "All"], ["sales", "Sales"], ["listings", "Listings"], ["auctions", "Auctions"], ["offers", "Offers"], ["new", "New"]] as const} value={show as "all"} onChange={(next) => { setShown(40); change({ show: next === "all" ? undefined : next }); }} />
      {days.length === 0 && <Empty title="Nothing of that kind yet" />}
      {days.map(([midnight, some]) => {
        const sales = sold.get(midnight);
        return (
          <section key={midnight} className="day">
            <header>
              <h2>{dayName(midnight, now)}</h2>
              {sales && <p>{many(sales.count, "sale")}, <Price value={sales.sum} /></p>}
            </header>
            <History state={state} happenings={some} withPiece />
          </section>
        );
      })}
      {news.length > shown && <Button className="older" onClick={() => setShown(shown + 80)}>Show older</Button>}
    </div>
  );
}
