import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { formatEther } from "viem";
import { gather } from "../butterfly/stage.ts";
import { COLUMNS } from "../butterfly/sheet.ts";
import type { Perch, Swarm as Flock } from "../butterfly/swarm.ts";
import { quickCard } from "../market/cards.ts";
import { HOUSE } from "../market/house.ts";
import { piecePath } from "../market/paths.ts";
import { priceOf } from "../market/queries.ts";
import { liveListing, type Piece, type State } from "../market/state.ts";
import { arrange, type Order, type Plan, type Room } from "./arrange.ts";
import { Price } from "./bits.tsx";
import { Flying, takeOff } from "./flight.tsx";
import { Link } from "./router.tsx";

const COUNT = HOUSE.find((h) => h.folder === "kaleidoscope")!.pieces.length;
const ROWS = Math.ceil(COUNT / COLUMNS) * 2;
const SHEET = `${import.meta.env.BASE_URL}art/kaleidoscope/swarm.webp`;

export const gatherSwarm = () => gather(SHEET, COUNT);

/** One of them cut out of the sheet, the body over the wings. */
export function cut(no: number) {
  const [x, y] = [(no - 1) % COLUMNS, Math.floor((no - 1) / COLUMNS)];
  const at = (row: number) => `${(x / (COLUMNS - 1)) * 100}% ${(row / (ROWS - 1)) * 100}%`;
  return { backgroundImage: `url(${SHEET}), url(${SHEET})`, backgroundSize: `${COLUMNS * 100}% ${ROWS * 100}%`, backgroundPosition: `${at(y + ROWS / 2)}, ${at(y)}` };
}

interface Props {
  state: State;
  /** Whoever is not among them flies away. */
  pieces: Piece[];
  order: Order;
  now: number;
  /** What is kept free around them for words. */
  room: Omit<Room, "width" | "height">;
  /** Nobody is there before this is set. */
  here?: boolean;
  /** Somebody who is busy elsewhere on the page and will land later. */
  guest?: string;
  /** Names and prices under all of them, not only under the pointer. */
  labels?: boolean;
  spot: string;
  onPlan?: (plan: Plan) => void;
  children?: ReactNode;
}

/** A collection that arranges itself. Every butterfly is also a link, and without WebGL a picture. */
export function Swarm({ state, pieces, order, now, room, here = true, guest, labels = false, spot, onPlan, children }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<[number, number]>([0, 0]);
  const [flock, setFlock] = useState<Flock>();
  const [alive, setAlive] = useState(false);
  const [taken, setTaken] = useState<string>();
  const { top, bottom, side } = room;

  const plan = useMemo(() => {
    const seats = pieces.map((piece) => {
      const card = quickCard(state, piece);
      const price = priceOf(state, piece, now);
      return {
        key: piece.key, price: price === undefined ? undefined : Number(formatEther(price)), color: card.color,
        wings: card.traits.find((t) => t.name === "Wings")?.value, luck: Math.sin(Number(piece.id) * 12.9898) % 1,
      };
    });
    return arrange(order, seats, { width: size[0], height: size[1], top, bottom, side });
  }, [state, pieces, order, now, size, top, bottom, side]);

  useLayoutEffect(() => {
    const measure = () => setSize((old) => {
      const { clientWidth: w, clientHeight: h } = box.current!;
      return old[0] === w && old[1] === h ? old : [w, h];
    });
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(box.current!);
    return () => sizes.disconnect();
  }, []);

  useEffect(() => onPlan?.(plan), [plan]);

  useEffect(() => {
    const host = box.current!;
    let one: Flock | undefined;
    let seen: IntersectionObserver | undefined;
    let gone = false;
    void gatherSwarm().then((swarm) => {
      if (!swarm || gone) return;
      one = swarm;
      swarm.clear();
      host.prepend(swarm.canvas);
      seen = new IntersectionObserver(([entry]) => (entry!.isIntersecting ? swarm.start() : swarm.stop()));
      seen.observe(host);
      setFlock(swarm);
    });
    const move = (event: PointerEvent) => {
      const at = host.getBoundingClientRect();
      one?.follow(event.clientX - at.x, event.clientY - at.y);
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => {
      gone = true;
      window.removeEventListener("pointermove", move);
      seen?.disconnect();
      if (!one || one.canvas.parentElement !== host) return;
      one.stop();
      one.canvas.remove();
    };
  }, []);

  const before = useRef({ size, here: false, guest });
  useEffect(() => {
    if (!flock || size[0] === 0) return;
    const { size: old, here: were, guest: other } = before.current;
    before.current = { size, here, guest };
    const resized = were && old !== size;
    let turn = 0;
    for (let no = 1; no <= COUNT; no++) {
      const key = pieces.find((p) => p.id === String(no))?.key;
      const perch = key && here ? plan.perches.get(key) : undefined;
      if (key && key === guest) flock.swap(no - 1, false);
      else if (perch && (resized || (key === other && were))) flock.place(no - 1, perch);
      else flock.send(no - 1, perch, perch ? (turn++) * (were ? 24 : 34) : no * 12);
    }
    setAlive(true);
  }, [flock, plan, here, guest, size]);

  const leave = (key: string) => {
    flushSync(() => setTaken(key));
    takeOff(`${spot}|${key}`);
  };

  return (
    <div ref={box} className={`swarm by-${order} ${alive ? "winged" : ""} ${here && !guest ? "here" : ""} ${labels ? "labeled" : ""}`}>
      <div className="swarm-marks" key={order} aria-hidden>
        {plan.axis && <hr style={{ left: plan.axis.from, width: plan.axis.to - plan.axis.from, top: plan.axis.y }} />}
        {plan.marks.map(({ text, count, x, y, kind }) => <p key={`${kind}${text}`} className={`at-${kind}`} style={{ left: x, top: y }}>{text}{count !== undefined && <small>{count}</small>}</p>)}
      </div>
      <ul className="swarm-seats">
        {pieces.map((piece) => {
          const perch = plan.perches.get(piece.key);
          return perch && <Seat key={piece.key} state={state} piece={piece} now={now} perch={perch} spot={spot} taken={taken === piece.key} onLeave={leave} />;
        })}
      </ul>
      {children}
    </div>
  );
}

function Seat({ state, piece, now, perch, spot, taken, onLeave }: { state: State; piece: Piece; now: number; perch: Perch; spot: string; taken: boolean; onLeave: (key: string) => void }) {
  const card = quickCard(state, piece);
  const listing = liveListing(state, piece, now);
  return (
    <li className={taken ? "taken" : ""} style={{ width: perch.size, transform: `translate(${perch.x}px, ${perch.y}px)` }}>
      <Flying spot={spot} pieceKey={piece.key}><div className="cut" style={{ ...cut(Number(piece.id)), transform: `rotate(${-perch.heading}rad)` }} /></Flying>
      <Link to={piecePath(state, piece)} aria-label={card.name} onClick={() => onLeave(piece.key)}>
        <span className="name-tag"><b>{card.name}</b>{listing ? <Price value={listing.price} /> : piece.auction ? <i>In an auction</i> : <i>Not for sale</i>}</span>
      </Link>
    </li>
  );
}
