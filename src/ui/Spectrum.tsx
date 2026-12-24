import { memo, useMemo, useState } from "react";
import { quickCard, useCard } from "../market/cards.ts";
import { COLORS } from "../market/colors.ts";
import { piecePath } from "../market/paths.ts";
import { liveListing, type Piece, type State } from "../market/state.ts";
import { Art, Price, Roll, wallOf } from "./bits.tsx";
import { Flying, takeOff } from "./flight.tsx";
import { Link } from "./router.tsx";

/** More strips than this would be thinner than a wing is wide. */
const MOST = 90;
/** How much of the extra room each neighbour of the open strip gets. */
const SPREAD = [1, 0.3, 0.12, 0.04];
/** What is left of a color that was not chosen, in pixels. */
const SLIT = 14;

interface Props {
  state: State;
  pieces: Piece[];
  chosen: string[];
  now: number;
  onPick: (color: string) => void;
}

/** Every piece as a strip, in the order of the rainbow. The one under the pointer opens, and the colors below are the filter. */
export function Spectrum({ state, pieces, chosen, now, onPick }: Props) {
  const [near, setNear] = useState<string>();
  const { groups, strips } = useMemo(() => {
    const names = [...Object.keys(COLORS), "Others"];
    const all = names.map((color) => ({ color, pieces: pieces.filter((p) => (quickCard(state, p).color ?? "Others") === color) })).filter((g) => g.pieces.length > 0);
    const part = Math.min(1, MOST / pieces.length);
    const groups = all.map((g) => ({ ...g, count: g.pieces.length, pieces: g.pieces.slice(0, Math.ceil(g.pieces.length * part)) }));
    return { groups, strips: groups.filter((g) => chosen.length === 0 || chosen.includes(g.color)).flatMap((g) => g.pieces.map((p) => p.key)) };
  }, [state, pieces, chosen.join()]);

  const at = near === undefined ? -1 : strips.indexOf(near);
  // Wide enough for the whole square picture.
  const open = Math.max(1.5, (strips.length * 300) / Math.max(300, window.innerWidth - 380));
  const growOf = (key: string) => 1 + (at < 0 ? 0 : (SPREAD[Math.abs(strips.indexOf(key) - at)] ?? 0) * open);

  return (
    <div className="spectrum" onPointerLeave={() => setNear(undefined)}>
      {groups.map(({ color, count, pieces: some }) => {
        const shut = chosen.length > 0 && !chosen.includes(color);
        const grows = some.map((p) => growOf(p.key));
        return (
          <section key={color} className={shut ? "shut" : ""} style={{ flexGrow: shut ? 0 : grows.reduce((a, b) => a + b, 0), flexBasis: shut ? SLIT : 0, "--dye": COLORS[color] ?? "#c9c6d0" } as object}>
            <div className="strips" inert={shut}>
              {some.map((piece, i) => <Strip key={piece.key} state={state} piece={piece} now={now} grow={grows[i]!} near={piece.key === near} onNear={setNear} />)}
            </div>
            <button type="button" aria-pressed={chosen.includes(color)} disabled={!(color in COLORS)} data-tip={shut ? color : undefined} aria-label={`${color}, ${count}`} onClick={() => onPick(color)}>
              <span>{color} <small><Roll text={String(count)} /></small></span>
            </button>
          </section>
        );
      })}
    </div>
  );
}

const Strip = memo(({ state, piece, now, grow, near, onNear }: { state: State; piece: Piece; now: number; grow: number; near: boolean; onNear: (key: string | undefined) => void }) => {
  const card = useCard(state, piece);
  const listing = liveListing(state, piece, now);
  return (
    <Link
      to={piecePath(state, piece)} className={near ? "strip near" : "strip"} style={{ ...wallOf(card.wall), flexGrow: grow }} aria-label={card.name}
      onPointerEnter={() => onNear(piece.key)} onFocus={() => onNear(piece.key)} onBlur={() => onNear(undefined)} onClick={() => takeOff(`strip|${piece.key}`)}
    >
      <Flying spot="strip" pieceKey={piece.key}><div className="strip-picture"><Art card={card} size="medium" eager /></div></Flying>
      <span className="strip-text"><b>{card.name}</b>{listing ? <Price value={listing.price} /> : piece.auction ? "In an auction" : "Not for sale"}</span>
    </Link>
  );
});
