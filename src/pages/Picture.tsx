import { type PointerEvent, useEffect, useLayoutEffect, useMemo, useRef, useState, ViewTransition } from "react";
import { CLOSEUPS } from "../butterfly/closeups.ts";
import type { Life, Spot } from "../butterfly/life.ts";
import { type Place, placeUnder, pointOf, reach, type Stand, standAt } from "../butterfly/portrait.ts";
import { type Card, houseOf, quickCard } from "../market/cards.ts";
import { itemPath } from "../market/paths.ts";
import { askOf } from "../market/queries.ts";
import { isEdition, type Item, type Piece, type State } from "../market/state.ts";
import { Alive } from "../ui/Alive.tsx";
import { Art, Icon, Price, shapeOf, wallOf } from "../ui/bits.tsx";
import { Link, usePlace } from "../ui/router.tsx";
import { shared } from "../ui/shared.ts";

const LASTS = 1500;
const FRAMES = 520;

/** Set when somebody comes from a close-up to the whole butterfly, so that the page begins where the last one ended. */
const arrival = shared<number | undefined>(undefined);

const clamp = (v: number, low = 0, high = 1) => Math.min(high, Math.max(low, v));
const swing = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const calm = window.matchMedia("(prefers-reduced-motion: reduce)");

interface Aim {
  place: Place;
  stand: Stand;
}

const aimOf = (view: number): Aim => ({ place: { part: CLOSEUPS[view]!.part, side: 1, at: CLOSEUPS[view]!.look }, stand: CLOSEUPS[view]! });

const pieceFrom = (state: State, folder: string, id: number) => [...state.collections.values()].find((c) => houseOf(c)?.folder === folder)?.pieces.get(String(id));

/** The work itself: a living butterfly on the open wall, or a picture hanging on it. */
export function Picture({ state, card, piece, now }: { state: State; card: Card; piece: Item; now: number }) {
  const { portrait } = card;
  if (portrait && !portrait.near) return <Living key="living" state={state} card={card} piece={piece} now={now} />;
  return <Framed key={piece.key} state={state} card={card} piece={piece} />;
}

function Framed({ state, card, piece }: { state: State; card: Card; piece: Item }) {
  const spot = useRef<HTMLDivElement>(null);
  const [life, setLife] = useState<Life>();
  const [shape, setShape] = useState(() => shapeOf(card.large));
  const [full, setFull] = useState(false);
  const { portrait } = card;
  const plain = !portrait && !card.broken;
  const whole = portrait && pieceFrom(state, "kaleidoscope", CLOSEUPS[Number(piece.id) - 1]?.of ?? 0);
  const turn = portrait && {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      event.currentTarget.setPointerCapture(event.pointerId);
      life?.hold(true);
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => event.buttons === 1 && life?.turn(event.movementX * 0.009, event.movementY * -0.007),
    onPointerUp: () => life?.hold(false),
    onPointerCancel: () => life?.hold(false),
  };
  return (
    <>
      <ViewTransition name={`art-${piece.key}`} share="fly" default="none">
        <div ref={spot} className={`item-spot framed ${plain ? "plain" : ""} ${isEdition(piece) ? "several" : ""}`} style={{ "--shape": shape } as object} onClick={plain ? () => setFull(true) : undefined} {...turn}>
          <Art card={card} size="large" eager onReady={() => setShape(shapeOf(card.large))} />
          {portrait && <Alive key={portrait.key} portrait={portrait} spot={spot} entrance="wake" wait={480} onReady={setLife} />}
        </div>
      </ViewTransition>
      {whole && (
        <div className="item-hint">
          <Link to={itemPath(state, whole)} className="whole" onClick={() => arrival.set(Number(piece.id) - 1)}><Icon name="back" /> See all of {quickCard(state, whole).name}</Link>
          <p>Move the pointer to move the light</p>
        </div>
      )}
      {plain && (
        <div className="item-hint">
          <button type="button" className="whole" onClick={() => setFull(true)}><Icon name="whole" /> Full screen</button>
        </div>
      )}
      {full && <Full card={card} onClose={() => setFull(false)} />}
    </>
  );
}

/** The picture alone on its wall, as large as the window allows. */
function Full({ card, onClose }: { card: Card; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => box.current!.showModal(), []);
  return (
    <dialog ref={box} className="full wall" style={wallOf(card.wall)} aria-label={card.name} onClose={onClose} onClick={() => box.current!.close()}>
      <img src={card.large} alt={card.name} />
      <button type="button" className="icon-button" aria-label="Close"><Icon name="close" /></button>
    </dialog>
  );
}

function Living({ state, card, piece, now }: { state: State; card: Card; piece: Item; now: number }) {
  const portrait = card.portrait!;
  const { go } = usePlace();
  const spot = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const marks = useRef<HTMLUListElement>(null);
  const meter = useRef<HTMLSpanElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [life, setLife] = useState<Life>();
  const [from] = useState(arrival.get);
  const [near, setNear] = useState(from !== undefined);
  const [crop, setCrop] = useState<string>();
  const [over, setOver] = useState(false);
  const aim = useRef<Aim | undefined>(from === undefined ? undefined : aimOf(from));
  const trip = useRef({ from: from === undefined ? 0 : 1, to: from === undefined ? 0 : 1, since: 0 });
  const press = useRef<{ x: number; y: number; far: boolean }>(undefined);

  const found = useMemo(() => CLOSEUPS.flatMap((view, i) => {
    const one = piece === pieceFrom(state, "kaleidoscope", view.of) ? pieceFrom(state, "under-glass", i + 1) : undefined;
    return one ? [{ view: i, piece: one, card: quickCard(state, one) }] : [];
  }), [state, piece]);

  /** Cuts everything away that lies outside of the frame in which the close-up hangs on its own page. */
  const toFrame = () => {
    const { offsetLeft: x, offsetTop: y, offsetWidth: size } = frame.current!;
    const { offsetWidth: w, offsetHeight: h } = stage.current!;
    setCrop(`inset(${y}px ${w - x - size}px ${h - y - size}px ${x}px)`);
  };
  useLayoutEffect(() => {
    if (from !== undefined) toFrame();
  }, []);

  const partNow = () => {
    const { from: a, to, since } = trip.current;
    return a + (to - a) * swing(calm.matches ? 1 : clamp((performance.now() - since) / LASTS));
  };
  const travel = (to: number) => {
    trip.current = { from: partNow(), to, since: performance.now() };
    setNear(to === 1);
    life?.refresh();
  };
  const dive = (next: Aim) => {
    if (partNow() > 0) return;
    aim.current = next;
    travel(1);
  };

  const lead = (one: Life) => {
    setLife(one);
    let last = performance.now();
    let at = aim.current?.place.at;
    let painted: [number, number] | undefined;
    const whole = reach(portrait.camera);
    one.guide = (home) => {
      const time = performance.now();
      const soft = 1 - Math.exp((last - time) / 90);
      last = time;
      const part = partNow();
      const target = aim.current;
      one.part = part;
      if (!target || part === 0) {
        at = painted = undefined;
        return home;
      }
      const [x, y] = target.place.at;
      at = at ? [at[0] + (x - at[0]) * soft, at[1] + (y - at[1]) * soft] : [x, y];
      const goal = standAt({ ...target.place, at }, target.stand);
      if (!painted || Math.hypot(painted[0] - at[0], painted[1] - at[1]) > goal.near.box[2] * 0.16) {
        one.magnify(goal.near);
        painted = at;
      }
      one.goal = goal;
      const box = frame.current!;
      const [size, full] = [home.size * (box.offsetWidth / home.size) ** part, box.offsetWidth];
      const mid = (a: number, b: number) => a + (b - a) * part;
      if (meter.current) meter.current.textContent = `${((size / home.size) * (whole / reach(goal.camera)) ** part).toFixed(0)}×`;
      return { x: mid(home.x + home.size / 2, box.offsetLeft + full / 2) - size / 2, y: mid(home.y + home.size / 2, box.offsetTop + full / 2) - size / 2, size } satisfies Spot;
    };
    one.onFrame = () => {
      if (!marks.current || !one.seen) return;
      for (const mark of marks.current.children as Iterable<HTMLElement>) {
        const { part, look } = CLOSEUPS[Number(mark.dataset.view)]!;
        const [x, y] = pointOf(one.seen, { part, side: 1, at: look });
        mark.style.transform = `translate(${one.spot.x + ((x + 1) / 2) * one.spot.size}px, ${one.spot.y + ((1 - y) / 2) * one.spot.size}px)`;
      }
    };
  };

  // Coming from a close-up: first the frame opens, then the eye goes back.
  useEffect(() => {
    if (from === undefined || !life) return;
    arrival.set(undefined);
    const open = setTimeout(() => setCrop(undefined), 60);
    const back = setTimeout(() => travel(0), 380);
    return () => {
      clearTimeout(open);
      clearTimeout(back);
    };
  }, [life]);

  // The marks and the meter are only on the page once there is something to mark or to measure.
  useEffect(() => life?.refresh(), [life, found, near]);

  // Walking on to the next one starts from afar again.
  const last = useRef(piece.key);
  useEffect(() => {
    if (last.current === piece.key) return;
    last.current = piece.key;
    if (trip.current.to === 1) travel(0);
  }, [piece.key]);

  useEffect(() => {
    if (!near) return;
    const up = (event: KeyboardEvent) => event.key === "Escape" && !document.querySelector("dialog[open]") && travel(0);
    window.addEventListener("keydown", up);
    return () => window.removeEventListener("keydown", up);
  }, [near]);

  /** Down to the place where another piece was taken, and then into its frame. */
  const follow = async (view: number, to: Piece) => {
    if (partNow() > 0) return;
    dive(aimOf(view));
    await new Promise((done) => setTimeout(done, calm.matches ? 0 : LASTS + 60));
    toFrame();
    await new Promise((done) => setTimeout(done, calm.matches ? 0 : FRAMES));
    go(itemPath(state, to));
  };

  const under = (event: PointerEvent<HTMLElement>) => {
    const box = spot.current!.getBoundingClientRect();
    return life?.seen && placeUnder(life.seen, portrait.one.family, ((event.clientX - box.x) / box.width) * 2 - 1, 1 - ((event.clientY - box.y) / box.height) * 2);
  };

  const slide = (dx: number, dy: number) => {
    const { place, stand } = aim.current!;
    const unit = (2 * stand.far * Math.tan((30 * Math.PI) / 360)) / frame.current!.offsetWidth;
    const [wx, wy] = [-dx * unit, (dy * unit) / Math.cos(stand.tilt)];
    const [c, s] = [Math.cos(stand.turn), Math.sin(stand.turn)];
    const at: [number, number] = [clamp(place.at[0] + place.side * (wx * c + wy * s), 0.02, 1.05), clamp(place.at[1] - wx * s + wy * c, -0.9, 0.75)];
    aim.current = { place: { ...place, at }, stand };
    life?.refresh();
  };

  const hands = {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      press.current = { x: event.clientX, y: event.clientY, far: false };
      if (!near) life?.hold(true);
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const { current: down } = press;
      if (!down) return setOver(!near && under(event) !== undefined);
      down.far ||= Math.hypot(event.clientX - down.x, event.clientY - down.y) > 5;
      if (!down.far) return;
      if (near) slide(event.movementX, event.movementY);
      else life?.turn(event.movementX * 0.009, event.movementY * -0.007);
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => {
      const { current: down } = press;
      press.current = undefined;
      life?.hold(false);
      if (!down || down.far || near) return;
      const place = under(event);
      if (place) dive({ place, stand: { far: 0.21, tilt: 0.5, turn: portrait.pose.heading, open: 0.1 } });
    },
    onPointerCancel: () => {
      press.current = undefined;
      life?.hold(false);
    },
  };

  return (
    <>
      <div ref={stage} className="item-living" style={{ clipPath: crop }}>
        <Alive portrait={portrait} spot={spot} entrance="wake" wait={from === undefined ? 480 : 0} onReady={lead} />
      </div>
      <ViewTransition name={`art-${piece.key}`} share="fly" default="none">
        <div ref={spot} className={`item-spot free ${life || from !== undefined ? "awake" : ""}`}><Art card={card} size="large" eager /></div>
      </ViewTransition>
      <div ref={frame} className="item-spot framed ghost" aria-hidden />
      {life && <div className={`item-glass ${near ? "near" : over ? "over" : ""}`} {...hands} />}
      {life && (
        <ul ref={marks} className={near ? "marks away" : "marks"}>
          {found.map(({ view, piece: one, card: { name } }) => {
            const price = askOf(state, one, now);
            return (
              <li key={one.key} data-view={view}>
                <button type="button" onClick={() => void follow(view, one)}>
                  <span className="name-tag"><b>{name}</b>{price !== undefined ? <Price value={price} /> : "This place is a piece too"}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="item-hint">
        {near && life && !crop ? (
          <>
            <button type="button" className="whole" onClick={() => travel(0)}><Icon name="back" /> Back up</button>
            <span ref={meter} className="item-meter" />
            <p>Drag to move along the wing</p>
          </>
        ) : <p>{life && !near ? "Click a wing to go closer. Drag to turn it." : ""}</p>}
      </div>
    </>
  );
}
