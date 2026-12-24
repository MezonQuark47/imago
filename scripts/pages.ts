/**
 * GitHub Pages knows only files, so every address of the site that is known in advance gets one.
 * Each has its own title and picture, which is what others see when somebody shares a link.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { HOUSE } from "../src/market/house.ts";
import { HOME } from "../src/site.ts";

const out = join(import.meta.dirname, "../dist");
const page = readFileSync(join(out, "index.html"), "utf8");
const safe = (text: string) => text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");

function write(path: string, title: string, about: string, image: string) {
  const fields: [RegExp, string][] = [
    [/<title>.*?<\/title>/, `<title>${safe(title)}</title>`],
    [/(<meta name="description" content=").*?"/, `$1${safe(about)}"`],
    [/(<meta property="og:title" content=").*?"/, `$1${safe(title)}"`],
    [/(<meta property="og:description" content=").*?"/, `$1${safe(about)}"`],
    [/(<meta property="og:image" content=").*?"/, `$1${HOME}${image}"`],
    [/(<meta property="og:url" content=").*?"/, `$1${HOME}${path}"`],
  ];
  mkdirSync(join(out, path), { recursive: true });
  writeFileSync(join(out, path, "index.html"), fields.reduce((text, [from, to]) => text.replace(from, to), page));
}

write("explore", "For sale, Imago", "Everything that is for sale on Imago right now.", "og.jpg");
write("activity", "Activity, Imago", "Every sale, bid and offer, straight from Quip's test network.", "og.jpg");
write("create", "Create, Imago", "Put a picture on the chain itself, not a link to it.", "og.jpg");
for (const { folder, name, about, cover, pieces } of HOUSE) {
  write(`c/${folder}`, `${name}, Imago`, about, `art/${folder}/${cover}-l.webp`);
  pieces.forEach((piece, i) => write(`c/${folder}/${i + 1}`, `${piece.name}, ${name}`, piece.about, `art/${folder}/${i + 1}-l.webp`));
}
// Everything else, such as a new collection or somebody's profile.
writeFileSync(join(out, "404.html"), page);
