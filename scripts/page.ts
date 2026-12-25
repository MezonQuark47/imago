/** GitHub Pages knows only files. A page that has one shows its own title and picture when somebody shares a link to it. */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { HOME } from "../src/site.ts";

export const out = join(import.meta.dirname, "../dist");
const safe = (text: string) => text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");

/** The page with another title, description and picture in its head. */
export function fill(page: string, path: string, title: string, about: string, image: string) {
  const fields: [RegExp, string][] = [
    [/(<title>).*?(<\/title>)/, title],
    [/(<meta name="description" content=").*?(")/, about],
    [/(<meta property="og:title" content=").*?(")/, title],
    [/(<meta property="og:description" content=").*?(")/, about],
    [/(<meta property="og:image" content=").*?(")/, HOME + image],
    [/(<meta property="og:url" content=").*?(")/, HOME + path],
  ];
  // A function, because the name of a stranger's piece could contain "$1", which means something in a plain string.
  return fields.reduce((text, [where, words]) => text.replace(where, (_, before, after) => before + safe(words) + after), page);
}

let page: string | undefined;

export function write(path: string, title: string, about: string, image = "og.jpg") {
  page ??= readFileSync(join(out, "index.html"), "utf8");
  mkdirSync(join(out, path), { recursive: true });
  writeFileSync(join(out, path, "index.html"), fill(page, path, title, about, image));
}
