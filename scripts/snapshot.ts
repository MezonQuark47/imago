/** Writes down everything that has happened so far, so that a first visit does not have to read the whole chain, and a page for everything it found there. */
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { client, deployment } from "../src/chain/config.ts";
import { readMarket, UNSETTLED } from "../src/market/events.ts";
import { isHidden } from "../src/market/hidden.ts";
import { slugOf } from "../src/market/paths.ts";
import { allPieces, itemsIn, shownCollections, sizeOf } from "../src/market/queries.ts";
import { type Collection, isEdition, type Item, State } from "../src/market/state.ts";
import { many, short } from "../src/ui/words.ts";
import { out, write } from "./page.ts";

const MOST = 20_000;
type Page = Parameters<typeof write>;

if (deployment.block === 0) {
  console.log("Nothing is deployed yet, so there is nothing to write down");
} else {
  const block = Number(await client.getBlockNumber()) - UNSETTLED;
  const facts = await readMarket(deployment.block, block, []);
  facts.sort((a, b) => a.block - b.block || a.index - b.index);
  const text = JSON.stringify({ market: deployment.market, block, facts });
  writeFileSync(join(out, "snapshot.json"), text);
  console.log(`${facts.length} events up to block ${block}, ${Math.round(text.length / 1024)} KB`);

  const state = new State(deployment.market);
  state.add(facts);
  const nameOf = (collection: Collection) => collection.name || short(collection.address);
  const pageOf = (collection: Collection) => (item: Item): Page => {
    const edition = isEdition(item) ? item : item.edition;
    const { name, about } = (edition ?? item).work ?? { name: "", about: "" };
    const [slug, set] = [slugOf(collection), nameOf(collection)];
    const number = !isEdition(item) && edition ? ` #${item.number}` : "";
    // Only our own copies have a picture that is a file of its own.
    const image = edition && slug !== collection.address ? `art/${slug}/${edition.id}-l.webp` : undefined;
    return [`c/${slug}/${item.id}`, `${name || `#${item.id}`}${number}, ${set}`, about || `A piece from ${set}.`, image];
  };
  const sets = shownCollections(state);
  const people = new Set([...allPieces(state).map((piece) => piece.owner), ...state.sales.flatMap((sale) => [sale.seller, sale.buyer])]);
  // Copies come last, because there can be thousands of them and only so many files.
  const pages: Page[] = [
    ...sets.map((set): Page => [`c/${slugOf(set)}`, `${nameOf(set)}, Imago`, set.about || `A collection of ${many(sizeOf(set), "piece")} on Imago.`]),
    ...sets.flatMap((set) => itemsIn(set).filter((item) => !isHidden(item)).map(pageOf(set))),
    ...[...people].map((who): Page => [`u/${who}`, `${short(who)}, Imago`, "Their pieces, offers and sales on Imago."]),
    ...sets.flatMap((set) => [...set.editions.values()].flatMap((edition) => edition.copies).filter((copy) => !isHidden(copy)).map(pageOf(set))),
  ];
  const fresh = pages.filter(([path]) => !existsSync(join(out, path, "index.html"))).slice(0, MOST);
  for (const page of fresh) write(...page);
  console.log(`${many(fresh.length, "page")} for what others made and for the people who trade here`);
}
