/** Writes the pages that are known before anything is read from the chain. */
import { copyFileSync } from "node:fs";
import { join } from "node:path";
import { HOUSE } from "../src/market/house.ts";
import { out, write } from "./page.ts";

write("explore", "For sale, Imago", "Everything that is for sale on Imago right now.");
write("collections", "Collections, Imago", "Every collection on Imago, with its floor, its sales and its owners.");
write("activity", "Activity, Imago", "Every sale, bid and offer, straight from Quip's test network.");
write("create", "Create, Imago", "Put a picture on the chain itself, not a link to it.");
write("help", "How it works, Imago", "A wallet, free coins, a piece you like. What it costs, who holds what and what cannot be undone.");
for (const { folder, name, about, cover, pieces } of HOUSE) {
  write(`c/${folder}`, `${name}, Imago`, about, `art/${folder}/${cover}-l.webp`);
  pieces.forEach((piece, i) => write(`c/${folder}/${i + 1}`, `${piece.name}, ${name}`, piece.about, `art/${folder}/${i + 1}-l.webp`));
}
// Whatever is newer than the last build still opens, only with the plain title.
copyFileSync(join(out, "index.html"), join(out, "404.html"));
