import { useState } from "react";
import { pathOf } from "../market/paths.ts";
import { elderOf } from "../market/queries.ts";
import { toggleSaved, useSaved } from "../market/saved.ts";
import type { Collection, State } from "../market/state.ts";
import { Button, Icon } from "./bits.tsx";
import { Link, urlOf } from "./router.tsx";
import { percent } from "./words.ts";

/** The small buttons beside a name. */
export function Save({ pieceKey, className = "" }: { pieceKey: string; className?: string }) {
  const on = useSaved().includes(pieceKey);
  const words = on ? "Saved. Press to forget it" : "Save it for later";
  return (
    <button type="button" className={`icon-button save ${on ? "on" : ""} ${className}`} aria-label="Save it for later" aria-pressed={on} data-tip={words} onClick={() => toggleSaved(pieceKey)}><Icon name="star" /></button>
  );
}

/** The bell in the corner speaks up about whatever is saved. */
export function TellMe({ pieceKey, className }: { pieceKey: string; className?: string }) {
  const on = useSaved().includes(pieceKey);
  return <Button className={className} aria-pressed={on} onClick={() => toggleSaved(pieceKey)}><Icon name={on ? "check" : "bell"} /> {on ? "The bell will tell you" : "Tell me when it opens"}</Button>;
}

export function CopyLink({ to }: { to: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(urlOf(to));
    setDone(true);
    setTimeout(() => setDone(false), 1_600);
  };
  return <button type="button" className="icon-button" aria-label={done ? "Copied" : "Copy the link"} data-tip="Copy the link" onClick={() => void copy()}><Icon name={done ? "check" : "link"} /></button>;
}

/** By how much a number moved, up or down. */
export const Grew = ({ by }: { by: number }) => <span className={by < 0 ? "grew down" : by > 0 ? "grew up" : "grew"}>{by < 0 ? "−" : by > 0 ? "+" : ""}{percent(Math.abs(by))}</span>;

/** Stands behind the names of our own collections, so that nobody else can pass for one of them. */
export const Ours = () => <span className="ours" role="img" aria-label="Opened by Imago" data-tip="Opened by Imago"><Icon name="check" /></span>;

export function Namesake({ state, collection }: { state: State; collection: Collection }) {
  const elder = elderOf(state, collection);
  return elder && <p className="namesake">Another collection had this name first. <Link to={pathOf(elder)}>Look at that one</Link></p>;
}
