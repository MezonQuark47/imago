import { type DragEvent, useRef, useState } from "react";
import { shared } from "./shared.ts";

/** A picture that was dropped on the first page and waits for the page where it is finished. */
export const dropped = shared<File | undefined>(undefined);

export function Drop({ picture, busy, onFile }: { picture?: string; busy?: boolean; onFile: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const drop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    const [file] = event.dataTransfer.files;
    if (file) onFile(file);
  };
  return (
    <div className={`drop ${over ? "over" : ""} ${picture ? "full" : ""}`} onDragOver={(event) => { event.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
      <button type="button" onClick={() => input.current?.click()}>
        {picture ? <img src={picture} alt="Your picture as it will look on the chain" /> : <span><strong>{busy ? "Making it fit" : "Drop a picture here"}</strong>or click to choose one</span>}
      </button>
      {picture && <p>Exactly these pixels go on the chain. Click to choose another picture.</p>}
      <input ref={input} type="file" accept="image/*" hidden onChange={(event) => { const [file] = event.target.files!; if (file) onFile(file); event.target.value = ""; }} />
    </div>
  );
}
