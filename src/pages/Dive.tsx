import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { CLOSEUPS } from "../butterfly/closeups.ts";
import { KALEIDOSCOPE } from "../butterfly/kaleidoscope.ts";
import type { Life } from "../butterfly/life.ts";
import { closeup, portrait, reach } from "../butterfly/portrait.ts";
import { canLive } from "../butterfly/stage.ts";
import { useWallet } from "../chain/wallet.ts";
import { buy } from "../market/actions.ts";
import { houseOf, useCard } from "../market/cards.ts";
import { pathOf, piecePath } from "../market/paths.ts";
import { type Collection, liveListing, type Piece, type State } from "../market/state.ts";
import { Alive } from "../ui/Alive.tsx";
import { Art, Button, Price, useBusy, wallOf } from "../ui/bits.tsx";
import { Flying, takeOff } from "../ui/flight.tsx";
import { panel } from "../ui/panels.ts";
import { Link } from "../ui/router.tsx";

/** The eye on the wing of the Peacock. */
const VIEW = CLOSEUPS.findIndex((c) => c.name === "Watchman");

/** Heights of the window: where the way down starts, how long it is, and how long the end stays. */
const [STARTS, LONG, STAYS] = [0.2, 1.9, 0.5];

/** Where on the way down the words change, and where the eye rests in between for whoever wants a calm page. */
const TURNS = [0.2, 0.52, 0.86];
const RESTS = [0, 0.36, 0.69, 1];

const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const chapterAt = (depth: number) => TURNS.filter((turn) => depth >= turn).length;

const WORDS = [
  ["Come closer", "Not a photograph. This wing is painted scale by scale, about 197,000 of them on one butterfly."],
  ["Every scale has one color", "Blue is not mixed from anything here. It is a blue scale beside a black one."],
  ["They lie like tiles on a roof", "The tips point to the edge of the wing, each a little different from the next."],
] as const;

/** One butterfly, from across the room to nearer than any lens would go. The scroll is the lens. */
export function Dive({ state, now }: { state: State; now: number }) {
  const glass = [...state.collections.values()].find((c) => houseOf(c)?.folder === "under-glass");
  const piece = glass?.pieces.get(String(VIEW + 1));
  return glass && piece ? <Inside state={state} glass={glass} piece={piece} now={now} /> : null;
}

function Inside({ state, glass, piece, now }: { state: State; glass: Collection; piece: Piece; now: number }) {
  const wrap = useRef<HTMLElement>(null);
  const spot = useRef<HTMLDivElement>(null);
  const meter = useRef<HTMLSpanElement>(null);
  const life = useRef<Life>(undefined);
  // Without WebGL there is no way down, only the picture that was waiting there.
  const [flat] = useState(() => !canLive());
  const [close, setClose] = useState(false);
  const [chapter, setChapter] = useState(flat ? 3 : 0);
  const [still, setStill] = useState(flat);
  const card = useCard(state, piece);
  const view = CLOSEUPS[VIEW]!;
  const whole = useMemo(() => portrait(KALEIDOSCOPE[view.of - 1]!), [view]);
  const goal = useMemo(() => closeup(view), [view]);

  const depth = () => clamp((-wrap.current!.getBoundingClientRect().top / window.innerHeight - STARTS) / LONG);

  useEffect(() => {
    if (flat) return;
    const near = new IntersectionObserver(([entry]) => setClose(entry!.isIntersecting), { rootMargin: "40% 0px" });
    near.observe(wrap.current!);
    const watch = () => setChapter(chapterAt(depth()));
    watch();
    window.addEventListener("scroll", watch, { passive: true });
    return () => {
      near.disconnect();
      window.removeEventListener("scroll", watch);
    };
  }, []);

  useEffect(() => life.current?.refresh(), [chapter]);

  const lead = (one: Life) => {
    life.current = one;
    one.magnify(goal.near!);
    one.goal = goal;
    const most = reach(whole.camera) / reach(goal.camera);
    let part = depth();
    let last = performance.now();
    one.guide = (home) => {
      const time = performance.now();
      part = calm.matches ? RESTS[chapterAt(depth())]! : part + (depth() - part) * (1 - Math.exp((last - time) / 110));
      last = time;
      one.part = part;
      const { clientWidth: w, clientHeight: h } = one.canvas;
      // At the end the picture fills the window, with its middle beside the card and not under it.
      const e = part * part * (3 - 2 * part);
      const size = home.size * ((Math.max(w, h) * 1.2) / home.size) ** e;
      const zoom = (size / home.size) * most ** part;
      if (meter.current) meter.current.textContent = `${zoom.toFixed(zoom > 1.05 && zoom < 9.95 ? 1 : 0)}×`;
      const [ax, ay] = [home.x + home.size / 2, home.y + home.size / 2];
      return { x: ax + (w * 0.6 - ax) * e - size / 2, y: ay + (h / 2 - ay) * e - size / 2, size };
    };
  };

  const words = WORDS[chapter];
  return (
    <section ref={wrap} className={`dive ${chapter === 3 ? "deep" : ""} ${still ? "still" : ""}`} style={{ height: flat ? "100svh" : `${(1 + STARTS + LONG + STAYS) * 100}svh` }}>
      <div className="dive-stage wall" style={wallOf(whole.wall.colors)}>
        <div ref={spot} className="hero-spot" />
        <Alive portrait={whole} spot={spot} entrance="wake" idle={flat || !close} onReady={lead} />
        <div className="dive-picture"><Flying spot="dive" pieceKey={piece.key}><div><Art card={card} size="large" /></div></Flying></div>
        {words && <div key={chapter} className={`dive-words at-${chapter}`}><h2>{words[0]}</h2><p>{words[1]}</p></div>}
        {!flat && <p className="dive-meter"><span ref={meter}>1×</span></p>}
        <Found state={state} glass={glass} piece={piece} now={now} there={chapter === 3} onLeave={() => { flushSync(() => setStill(true)); takeOff(`dive|${piece.key}`); }} />
      </div>
    </section>
  );
}

/** What was waiting at the bottom: this very place on the wing is a piece of its own. */
function Found({ state, glass, piece, now, there, onLeave }: { state: State; glass: Collection; piece: Piece; now: number; there: boolean; onLeave: () => void }) {
  const card = useCard(state, piece);
  const me = useWallet().address;
  const [busy, run] = useBusy();
  const listing = liveListing(state, piece, now);
  return (
    <aside className={there ? "found there" : "found"} inert={!there}>
      <p>You are looking at</p>
      <h2>{card.name}</h2>
      <p className="found-about">{card.about}</p>
      <p><Link to={pathOf(glass)}>{glass.name}</Link>, no. {piece.id}. {listing ? <Price value={listing.price} /> : piece.auction ? "In an auction." : "Not for sale."}</p>
      <div className="acts">
        {listing && piece.owner !== me && <Button look="main" busy={busy} onClick={() => (me ? run(() => buy([{ piece, name: card.name, image: card.small }])) : panel.set("wallet"))}>Buy now</Button>}
        <Link to={piecePath(state, piece)} className="button quiet" onClick={onLeave}>Open it</Link>
        <Link to={pathOf(glass)} className="text-button">All {glass.pieces.size}</Link>
      </div>
    </aside>
  );
}
