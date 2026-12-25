import { useMemo, useState } from "react";
import { useWallet } from "../chain/wallet.ts";
import type { Target } from "../market/actions.ts";
import { useArrivals } from "../market/cards.ts";
import { askOf, covers, wideOffers } from "../market/queries.ts";
import { fitInOne, setOf } from "../market/sets.ts";
import type { Collection, Offer, State } from "../market/state.ts";
import { useMarket } from "../market/store.ts";
import { anyOf, anyWith, type Chosen, targetOf } from "../market/targets.ts";
import { Button, Empty, useNow } from "./bits.tsx";
import { Few } from "./Few.tsx";
import { Chips, toggled } from "./Filters.tsx";
import { OfferForm, OfferList } from "./Offers.tsx";
import { many } from "./words.ts";

interface Props {
  state: State;
  collection: Collection;
  /** Traits that the pieces must have, taken from the filters. Without any the offer is for the whole collection. */
  chosen: Chosen;
  onChoose: (next: Record<string, string[] | undefined>) => void;
  onTraits: () => void;
}

/** Offers for any piece, and for any of those that have something in common. */
export function WideOffers({ state, collection, chosen, onChoose, onTraits }: Props) {
  const { version } = useMarket();
  const arrivals = useArrivals();
  const now = useNow();
  const me = useWallet().address;
  const [changing, setChanging] = useState<Offer>();
  const [offering, setOffering] = useState(false);
  const wanted = JSON.stringify(chosen);
  const offers = wideOffers(state, collection.address, now);
  const mine = [...collection.pieces.values()].filter((piece) => piece.owner === me && !piece.auction);
  const target: Target = useMemo(
    () => (changing ? targetOf(state, changing) : chosen.length > 0 ? anyWith(state, collection, chosen) : anyOf(collection)),
    [state, version, arrivals, collection, wanted, changing],
  );
  const { scope, pieces = [] } = target;
  const ids = pieces.map((piece) => piece.id);
  const fits = scope === "any" || fitInOne(ids);
  const same = fits && (changing ?? offers.find((offer) => offer.maker === me && (scope === "any" ? offer.scope === "any" : offer.tokens === setOf(ids))));
  const best = offers.find((offer) => offer.maker !== me && (offer.scope === "any" || (scope === "some" && ids.every((id) => covers(offer, id)))));
  const [price] = (scope === "any" ? [...collection.pieces.values()] : pieces).flatMap((piece) => (piece.owner === me ? [] : (askOf(state, piece, now) ?? []))).sort((a, b) => (a < b ? -1 : 1));
  const clear = () => {
    setChanging(undefined);
    onChoose(Object.fromEntries(chosen.map(([name]) => [name, undefined])));
  };
  const done = () => {
    setOffering(false);
    clear();
  };

  return (
    <div className="two">
      <section>
        <h2>Open offers</h2>
        {offers.length > 0 ? <OfferList offers={offers} onChange={(offer) => { clear(); setChanging(offer); setOffering(true); }} /> : <p className="quiet">Nobody has made one yet.</p>}
        {offers.length > 0 && mine.length > 0 && <p className="note">You own {many(mine.length, "piece")} of this collection. Open one of them to accept an offer with it.</p>}
      </section>
      <section className="boxed">
        {scope === "some" && !changing && <Chips chips={chosen.flatMap(([name, values]) => values.map((value) => ({ name: value, onRemove: () => onChoose({ [name]: toggled(values, value) }) })))} onClear={clear} />}
        {scope === "some" && ids.length > 0 && <Few state={state} items={pieces} most={8} />}
        {scope === "some" && ids.length === 0 ? <Empty title="No piece has all of that" />
          : !fits ? <p>These pieces have numbers that are too high for one offer. Make one for the whole collection instead.</p>
          : offering || scope === "some" ? (
            <>
              <OfferForm key={same ? same.offerId : wanted} target={target} best={best?.amount} floor={price} price={price} earlier={same || undefined} onDone={done} />
              {scope === "any" && <button type="button" className="text-button" onClick={done}>Not now</button>}
            </>
          ) : (
            <>
              <p>Name a price for any piece of {collection.name || "this collection"}. Whoever wants to sell at that price can take it.</p>
              <Button look="main" onClick={() => setOffering(true)}>{same ? "Change your offer" : "Offer for any piece"}</Button>
              <p className="note">Not all of them are to your taste? <button type="button" className="text-button" onClick={onTraits}>Choose a trait first</button></p>
            </>
          )}
      </section>
    </div>
  );
}
