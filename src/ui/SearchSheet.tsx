import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { type Address, isAddress } from "viem";
import { faceOf, houseOf, quickCard, useCard } from "../market/cards.ts";
import { itemPath, pathOf } from "../market/paths.ts";
import { askOf, shownCollections, shownItems, sizeOf } from "../market/queries.ts";
import { best, score } from "../market/search.ts";
import { type Collection, isEdition, type Item, type State } from "../market/state.ts";
import { useMarket } from "../market/store.ts";
import { Art, Mark, Price, useNow } from "./bits.tsx";
import { panel } from "./panels.ts";
import { Link, usePlace } from "./router.tsx";
import { Sheet } from "./Sheet.tsx";
import { Ours } from "./Tools.tsx";
import { many, short } from "./words.ts";

type Hit = { to: string; key: string } & ({ piece: Item } | { collection: Collection } | { address: string });

function find(state: State, words: string): Hit[] {
  if (isAddress(words, { strict: false })) {
    const address = words.toLowerCase() as Address;
    const collection = state.collections.get(address);
    return [collection ? { to: pathOf(collection), key: address, collection } : { to: `/u/${address}`, key: address, address }];
  }
  const wanted = words.toLowerCase().split(/\s+/).filter(Boolean);
  const collections = best(shownCollections(state), (c) => score(wanted, c.name), 4);
  const pieces = best(shownItems(state), (piece) => {
    const card = quickCard(state, piece);
    return score(wanted, card.name, [card.color, ...card.traits.map((t) => t.value), state.collections.get(piece.collection)?.name]);
  }, 24);
  return [
    ...collections.map((collection) => ({ to: pathOf(collection), key: collection.address, collection })),
    ...pieces.map((piece) => ({ to: itemPath(state, piece), key: piece.key, piece })),
  ];
}

export function SearchSheet() {
  useEffect(() => {
    const press = (event: globalThis.KeyboardEvent) => {
      const typing = (event.target as HTMLElement).matches?.("input, textarea");
      if (((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") || (event.key === "/" && !typing)) {
        event.preventDefault();
        panel.set(panel.get() === "search" ? undefined : "search");
      }
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, []);
  return <Sheet name="search" title="Search"><Search /></Sheet>;
}

function Search() {
  const { state, version } = useMarket();
  const { go } = usePlace();
  const [words, setWords] = useState("");
  const [at, setAt] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const hits = useMemo(() => find(state, words.trim()), [state, version, words]);

  const press = (event: KeyboardEvent) => {
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (step) {
      event.preventDefault();
      const next = Math.min(Math.max(at + step, 0), hits.length - 1);
      setAt(next);
      list.current?.children[next]?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter" && hits[at]) go(hits[at].to);
  };

  return (
    <>
      <input
        autoFocus value={words} placeholder="Peacock, teal, swallowtail or an address" aria-label="Search" spellCheck={false}
        onChange={(event) => { setWords(event.target.value); setAt(0); }} onKeyDown={press}
      />
      {hits.length > 0 ? (
        <ul ref={list} className="hits">
          {hits.map((hit, i) => (
            <li key={hit.key} className={i === at ? "at" : ""} onMouseMove={() => at !== i && setAt(i)}>
              <Link to={hit.to} className="thing">
                {"piece" in hit ? <PieceHit state={state} piece={hit.piece} />
                  : "collection" in hit ? <CollectionHit state={state} collection={hit.collection} />
                  : <><Mark address={hit.address} size={56} /><span><b>{short(hit.address)}</b><small>Somebody's wallet</small></span></>}
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="sheet-empty">Nothing by that name. Try a color, a pattern or a kind of wing.</p>}
    </>
  );
}

function PieceHit({ state, piece }: { state: State; piece: Item }) {
  const now = useNow();
  const card = useCard(state, piece);
  const price = askOf(state, piece, now);
  return (
    <>
      <Art card={card} />
      <span><b>{card.name}</b><small>{state.collections.get(piece.collection)?.name}{isEdition(piece) && ", several copies"}</small></span>
      {price !== undefined && <Price value={price} />}
    </>
  );
}

function CollectionHit({ state, collection }: { state: State; collection: Collection }) {
  return (
    <>
      <Face state={state} collection={collection} />
      <span><b>{collection.name || short(collection.address)}{houseOf(collection) && <Ours />}</b><small>Collection of {many(sizeOf(collection), "piece")}</small></span>
    </>
  );
}

export function Face({ state, collection }: { state: State; collection: Collection }) {
  const face = faceOf(collection);
  return face ? <FaceArt state={state} piece={face} /> : <Mark address={collection.address} size={56} />;
}

const FaceArt = ({ state, piece }: { state: State; piece: Item }) => <Art card={useCard(state, piece)} />;
