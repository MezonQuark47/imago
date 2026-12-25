import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { Life, Spot } from "../butterfly/life.ts";
import { above } from "../butterfly/portrait.ts";
import { canLive, flyHome } from "../butterfly/stage.ts";
import { useWallet } from "../chain/wallet.ts";
import { buy } from "../market/actions.ts";
import { quickCard, useCard } from "../market/cards.ts";
import { itemPath, pathOf } from "../market/paths.ts";
import { askOf, priceOf } from "../market/queries.ts";
import type { Piece, State } from "../market/state.ts";
import { Alive } from "../ui/Alive.tsx";
import { type Order, ORDERS, type Plan, WALLS } from "../ui/arrange.ts";
import { Art, Button, useBusy, wallOf } from "../ui/bits.tsx";
import { Choice } from "../ui/fields.tsx";
import { Flying, takeOff } from "../ui/flight.tsx";
import { panel } from "../ui/panels.ts";
import { Link, usePlace } from "../ui/router.tsx";
import { cut, gatherSwarm, Swarm } from "../ui/Swarm.tsx";
import { coins, many } from "../ui/words.ts";

const TURN = 11_000;

/** Heights of the window: where the swarm comes, where the large one has landed, and where each new order begins. */
const COMES = 0.3;
const LANDS = 0.96;
const BEGINS = [COMES, 1.6, 2.25, 2.9];

const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const step = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** One wall for the first butterfly and for all of them: it flies down with the page and takes its own place among the others. */
export function Opening({ state, best, all, now }: { state: State; best: Piece[]; all: Piece[]; now: number }) {
  // Somebody may buy the piece on show. It stays until its wings are closed.
  const [shown, setShown] = useState(best[0]!);
  const [next, setNext] = useState<Piece>();
  const [still, setStill] = useState<Spot>();
  const [ready, setReady] = useState(false);
  const [landed, setLanded] = useState(false);
  const [resting, setResting] = useState(false);
  const [turn, setTurn] = useState(-1);
  const life = useRef<Life>(undefined);
  const spot = useRef<HTMLDivElement>(null);
  const plan = useRef<Plan>(undefined);
  const card = useCard(state, shown);
  const order = ORDERS[Math.max(turn, 0)]![0];

  useEffect(() => {
    void gatherSwarm();
    const watch = () => {
      const y = window.scrollY / window.innerHeight;
      setTurn(BEGINS.findLastIndex((from) => y >= from));
      setLanded(y >= (calm.matches ? COMES : LANDS));
    };
    watch();
    window.addEventListener("scroll", watch, { passive: true });
    return () => window.removeEventListener("scroll", watch);
  }, []);

  // The large canvas is free for others as soon as its butterfly sits among the small ones.
  useEffect(() => {
    if (!landed) return setResting(false);
    const timer = setTimeout(() => setResting(true), 260);
    return () => clearTimeout(timer);
  }, [landed]);

  const lead = (one: Life) => {
    life.current = one;
    setReady(true);
    one.guide = (home) => {
      const perch = plan.current?.perches.get(shownKey.current);
      const p = calm.matches ? 0 : clamp((window.scrollY / window.innerHeight - 0.03) / (LANDS - 0.05));
      if (!perch || p === 0) {
        one.part = one.air = 0;
        return home;
      }
      one.goal = above(perch.heading);
      const e = step(0, 1, p);
      one.part = e;
      one.air = step(0, 0.14, p) * (1 - step(0.8, 0.98, p));
      const size = home.size * (perch.size / home.size) ** e;
      const [ax, ay] = [home.x + home.size / 2, home.y + home.size / 2];
      const swing = Math.sin(p * Math.PI);
      return { x: ax + (perch.x - ax) * e + swing * 90 - size / 2, y: ay + (perch.y - ay) * e - swing * 60 - size / 2, size };
    };
  };
  const shownKey = useRef(shown.key);
  shownKey.current = shown.key;

  const turnTo = async (piece: Piece) => {
    if (piece === shown || next) return;
    setNext(piece);
    await Promise.all([life.current?.change(quickCard(state, piece).portrait!), new Promise((done) => setTimeout(done, 320))]);
    setShown(piece);
    setNext(undefined);
  };

  // The finished picture takes the place of the living one for the way over to the other page.
  const lookCloser = () => {
    const box = spot.current!;
    const home = { x: box.offsetLeft, y: box.offsetTop, size: box.offsetWidth };
    flushSync(() => setStill(life.current?.guide?.(home) ?? home));
    takeOff(`hero|${shown.key}`);
  };

  const jump = (to: Order) => {
    const at = ORDERS.findIndex(([key]) => key === to);
    window.scrollTo({ top: (at === 0 ? 1.12 : BEGINS[at]! + 0.2) * window.innerHeight, behavior: calm.matches ? "instant" : "smooth" });
  };

  const width = window.innerWidth;
  const room = useMemo(() => ({ top: order === "color" ? 96 : order === "price" ? 200 : 218, bottom: order === "price" ? 44 : 40, side: Math.max(28, width * 0.035) }), [order, width]);

  return (
    <section className={`opening ${canLive() ? "" : "flat"} ${still ? "still" : ""} ${landed ? "landed" : ""} ${turn >= 0 ? "swarming" : ""}`}>
      <div className="opening-wall wall" style={wallOf(WALLS[order] ?? card.wall)} />
      <Hero state={state} shown={shown} next={next} best={best} now={now} life={life} onTurn={turnTo} onShow={setShown} onLook={lookCloser} />
      <div className="opening-stage">
        <Swarm
          state={state} pieces={all} order={order} now={now} spot="swarm" room={room} here={turn >= 0}
          guest={landed || (canLive() && !ready) ? undefined : shown.key} labels={landed && order === "number"} onPlan={(next) => { plan.current = next; }}
        >
          <SwarmWords state={state} pieces={all} order={order} now={now} />
          <div className="swarm-order"><span>Sorted by</span><Choice label="Sorted by" options={ORDERS} value={order} onChange={jump} /></div>
        </Swarm>
        <div ref={spot} className="hero-spot" style={still && { left: still.x, top: still.y, right: "auto", width: still.size, transform: "none" }}>
          <Flying spot="hero" pieceKey={shown.key}><div><Art card={card} size="large" eager /></div></Flying>
        </div>
        <Alive portrait={card.portrait!} spot={spot} entrance="fly" idle={resting} onReady={lead} />
      </div>
    </section>
  );
}

/** What there is to see in each order. Only the words change, so only they move. */
function SwarmWords({ state, pieces, order, now }: { state: State; pieces: Piece[]; order: Order; now: number }) {
  const listed = pieces.filter((p) => askOf(state, p, now) !== undefined).length;
  const prices = pieces.flatMap((p) => priceOf(state, p, now) ?? []).sort((a, b) => (a < b ? -1 : 1));
  const kinds = new Set(pieces.map((p) => quickCard(state, p).traits.find((t) => t.name === "Wings")?.value)).size;
  const [title, text] = {
    number: [`All ${pieces.length} of them`, `Each one is different. ${many(listed, "of them is", "of them are")} for sale right now.`],
    price: [prices.length > 1 ? `${coins(prices[0]!)} to ${coins(prices.at(-1)!)} AGLS` : "By price", "Further right costs more. The ones at the side are not for sale."],
    color: ["Once around the rainbow", "The quiet ones keep to the middle."],
    wings: [`${kinds} kinds of wings`, "Swallowtails have tails, and a glasswing hides nothing."],
  }[order] as [string, string];
  return (
    <div className="swarm-words" key={order}>
      <h2><span>{title}</span></h2>
      <p><span>{text}</span></p>
    </div>
  );
}

interface HeroProps {
  state: State;
  shown: Piece;
  next?: Piece;
  best: Piece[];
  now: number;
  life: React.RefObject<Life | undefined>;
  onTurn: (piece: Piece) => Promise<void>;
  onShow: (piece: Piece) => void;
  onLook: () => void;
}

function Hero({ state, shown, next, best, now, life, onTurn, onShow, onLook }: HeroProps) {
  const [chosen, setChosen] = useState(false);
  const card = useCard(state, shown);
  const { address, balance } = useWallet();
  const { go } = usePlace();
  const [busy, run] = useBusy();
  const price = askOf(state, shown, now, address);
  const collection = state.collections.get(shown.collection)!;
  const path = itemPath(state, shown);
  const list = best.includes(shown) ? best : [shown, ...best.slice(0, 4)];
  const turning = !chosen && !busy && best.length > 1;

  useEffect(() => {
    if (!turning) return;
    const timer = setTimeout(() => {
      if (document.visibilityState === "visible" && window.scrollY < 40 && !panel.get()) void onTurn(best[(best.indexOf(shown) + 1) % best.length]!);
    }, TURN);
    return () => clearTimeout(timer);
  });

  const take = async () => {
    if (!(await buy([{ piece: shown, name: card.name, image: card.small }]))) return;
    await flyHome();
    const after = best.find((p) => p !== shown);
    if (!after) return go(path);
    life.current?.show(quickCard(state, after).portrait!);
    life.current?.unfold();
    onShow(after);
  };

  return (
    <div className="hero">
      <p className="hero-line">A market for art on Quip</p>
      <Title key={shown.key} name={card.name} out={next !== undefined} />
      <div className="hero-deal">
        <p><Link to={pathOf(collection)}>{collection.name}</Link>, no. {shown.id}</p>
        {price !== undefined ? <strong className="hero-price">{coins(price)} <i>AGLS</i></strong> : <strong className="hero-price">Just sold</strong>}
        <div className="acts">
          {price !== undefined && shown.owner !== address && (
            <Button look="main" busy={busy} onClick={() => (address ? run(take) : panel.set("wallet"))}>{balance !== undefined && balance < price ? "Not enough AGLS" : "Buy now"}</Button>
          )}
          <Link to={path} className="button quiet" onClick={onLook}>Look closer</Link>
        </div>
      </div>
      <ul className={turning ? "hero-next turning" : "hero-next"} onPointerEnter={() => setChosen(true)} onPointerLeave={() => setChosen(false)}>
        {list.map((piece) => {
          const on = piece === (next ?? shown);
          return (
            <li key={piece.key}>
              <button type="button" aria-label={quickCard(state, piece).name} aria-pressed={on} onClick={() => void onTurn(piece)}>
                <span className="cut" style={cut(Number(piece.id))} />
                <i key={on ? shown.key : "off"} style={{ animationDuration: `${TURN}ms` }} />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** As large as the room beside the butterfly allows. */
function Title({ name, out }: { name: string; out: boolean }) {
  const box = useRef<HTMLHeadingElement>(null);
  const words = name.split(" ");
  useLayoutEffect(() => {
    const h1 = box.current!;
    const measure = () => {
      const widths = [...h1.querySelectorAll("b")].map((b) => b.offsetWidth);
      h1.style.setProperty("--wide", String(Math.max(...widths) / Number.parseFloat(getComputedStyle(h1).fontSize)));
    };
    measure();
    void document.fonts.ready.then(measure);
  }, []);
  return <h1 ref={box} className={`hero-name ${out ? "out" : ""} ${words.length === 1 ? "one" : ""}`}>{words.map((word) => <span key={word}><b>{word}</b></span>)}</h1>;
}
