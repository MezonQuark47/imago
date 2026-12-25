import { useEffect, useRef, useState } from "react";
import { Icon } from "./bits.tsx";

/** A small list that opens under its button. */
export function Menu<T extends string>({ label, options, value, onChange }: { label: string; options: readonly (readonly [T, string])[]; value: T; onChange: (value: T) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const chosen = options.find(([key]) => key === value)?.[1];

  useEffect(() => {
    if (!open) return;
    const away = (event: Event) => !box.current?.contains(event.target as Node) && setOpen(false);
    const press = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
      const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
      if (!step) return;
      event.preventDefault();
      const items = [...box.current!.querySelectorAll<HTMLElement>("li button")];
      items[(items.indexOf(document.activeElement as HTMLElement) + step + items.length) % items.length]?.focus();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", press);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", press);
    };
  }, [open]);

  return (
    <div ref={box} className={open ? "menu open" : "menu"}>
      <button type="button" aria-expanded={open} aria-label={`${label}: ${chosen}`} onClick={() => setOpen(!open)}>
        {chosen} <Icon name="down" />
      </button>
      <ul inert={!open}>
        {options.map(([key, name]) => (
          <li key={key}>
            <button type="button" aria-pressed={key === value} onClick={() => { onChange(key); setOpen(false); }}>{name}{key === value && <Icon name="check" />}</button>
          </li>
        ))}
      </ul>
    </div>
  );
}
