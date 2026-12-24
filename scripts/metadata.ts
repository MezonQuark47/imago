/** Writes the files the house collections point to on the chain: name, words, traits and where the picture is. */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { HOUSE } from "../src/market/house.ts";
import { HOME } from "../src/site.ts";

for (const { folder, pieces } of HOUSE) {
  const to = join(import.meta.dirname, "../public/art", folder);
  mkdirSync(to, { recursive: true });
  pieces.forEach(({ name, about, traits }, i) => {
    const file = { name, description: about, image: `${HOME}art/${folder}/${i + 1}-l.webp`, attributes: traits.map((t) => ({ trait_type: t.name, value: t.value })) };
    writeFileSync(join(to, `${i + 1}.json`), JSON.stringify(file, null, 2) + "\n");
  });
}
