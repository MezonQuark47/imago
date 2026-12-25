/** Writes down everything that has happened so far, so that a first visit does not have to read the whole chain, and a page for everything it found there. */
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { client, deployment } from "../src/chain/config.ts";
import { readMarket, UNSETTLED } from "../src/market/events.ts";
import { slugOf } from "../src/market/paths.ts";
import { isHidden } from "../src/market/hidden.ts";
import { allPieces, shownCollections } from "../src/market/queries.ts";
import { State } from "../src/market/state.ts";
import { many, short } from "../src/ui/words.ts";
import { out, write } from "./page.ts";

const MOST = 20_000;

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
  const pages = shownCollections(state).flatMap((collection) => {
    const set = collection.name || short(collection.address);
    return [
      [`c/${slugOf(collection)}`, `${set}, Imago`, collection.about || `A collection of ${many(collection.pieces.size, "piece")} on Imago.`],
      ...[...collection.pieces.values()].filter((piece) => !isHidden(piece)).map((piece) => [`c/${slugOf(collection)}/${piece.id}`, `${piece.work?.name || `#${piece.id}`}, ${set}`, piece.work?.about || `A piece from ${set}.`]),
    ];
  });
  const people = new Set([...allPieces(state).map((piece) => piece.owner), ...state.sales.flatMap((sale) => [sale.seller, sale.buyer])]);
  for (const who of people) pages.push([`u/${who}`, `${short(who)}, Imago`, "Their pieces, offers and sales on Imago."]);
  const fresh = pages.filter(([path]) => !existsSync(join(out, path!, "index.html"))).slice(0, MOST);
  for (const [path, title, about] of fresh) write(path!, title!, about!);
  console.log(`${many(fresh.length, "page")} for what others made and for the people who trade here`);
}
