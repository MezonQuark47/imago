import { useState } from "react";
import { useWallet } from "../chain/wallet.ts";
import { acceptOffer, cancelOffer, makeOffer, type Named, type Target } from "../market/actions.ts";
import { floorFor } from "../market/queries.ts";
import type { Offer } from "../market/state.ts";
import { useMarket } from "../market/store.ts";
import { wordsFor } from "../market/targets.ts";
import { Button, Price, useBusy, useNow, Who } from "./bits.tsx";
import { Amount, Choice, LASTS, until } from "./fields.tsx";
import { panel } from "./panels.ts";
import { Share, useShare } from "./Share.tsx";
import { coins, left, readCoins, typed } from "./words.ts";

interface ListProps {
  offers: Offer[];
  /** The piece the viewer could sell to somebody who made one. */
  sell?: (offer: Offer) => Named | undefined;
  /** What an offer is for goes without saying where there is only one thing it could be for. */
  plain?: boolean;
  onChange?: (offer: Offer) => void;
}

/** Open offers, with the one thing the viewer can do about each of them. */
export function OfferList({ offers, sell, plain, onChange }: ListProps) {
  const { state } = useMarket();
  const me = useWallet().address;
  const now = useNow();
  const [asked, setAsked] = useState<string>();
  return (
    <ul className="offers">
      {offers.map((offer) => {
        const open = offer.expiry >= now;
        const thing = open && offer.maker !== me ? sell?.(offer) : undefined;
        return (
          <li key={offer.offerId}>
            <Price value={offer.amount} />
            <Who address={offer.maker} me={me} />
            <span className="quiet">{offer.scope === "piece" || plain ? "" : `for ${wordsFor(state, offer)}, `}{open ? `${left(offer.expiry - now)} left` : "over"}</span>
            <span className="offer-acts">
              {offer.maker === me && open && onChange && <button type="button" className="text-button" onClick={() => onChange(offer)}>Change</button>}
              {offer.maker === me && <button type="button" className="text-button" onClick={() => void cancelOffer(offer)}>Take back</button>}
              {thing && asked !== offer.offerId && <Button className="small" onClick={() => setAsked(offer.offerId)}>Accept</Button>}
            </span>
            {asked === offer.offerId && thing && <Accept offer={offer} sell={thing} onClose={() => setAsked(undefined)} />}
          </li>
        );
      })}
    </ul>
  );
}

/** A sale cannot be taken back, so the seller first sees what is left for them. */
function Accept({ offer, sell, onClose }: { offer: Offer; sell: Named; onClose: () => void }) {
  const { state } = useMarket();
  const share = useShare(state, state.collections.get(offer.collection)!, sell.piece.id);
  const floor = floorFor(state, sell.piece, useNow());
  const [busy, run] = useBusy();
  return (
    <div className="accept">
      <Share value={offer.amount} share={share} lead="You get" />
      {floor !== undefined && offer.amount < floor && <p className="note">The cheapest one for sale costs {coins(floor)} AGLS.</p>}
      <div className="acts">
        <Button look="main" className="small" busy={busy} onClick={() => run(async () => { if (await acceptOffer(offer, sell)) onClose(); })}>Sell {offer.scope === "piece" ? "it" : sell.name} for {coins(offer.amount)} AGLS</Button>
        <Button className="small" onClick={onClose}>Keep it</Button>
      </div>
    </div>
  );
}

interface FormProps {
  target: Target;
  best?: bigint;
  floor?: bigint;
  /** What it, or the cheapest of them, can be bought for right away. */
  price?: bigint;
  /** The offer that is being changed, if there already is one. */
  earlier?: Offer;
  onDone: () => void;
}

export function OfferForm({ target, best, floor, price, earlier: before, onDone }: FormProps) {
  const { state } = useMarket();
  const { address, balance } = useWallet();
  // It may have been taken back or accepted in the meantime.
  const earlier = before && state.offers.get(before.offerId);
  const [amount, setAmount] = useState(earlier ? typed(earlier.amount) : "");
  const [days, setDays] = useState<number>(7);
  const [busy, run] = useBusy();
  const { scope, pieces = [], words } = target;
  const value = readCoins(amount);
  const due = value === undefined ? undefined : value - (earlier?.amount ?? 0n);
  const short = due !== undefined && balance !== undefined && due > balance;

  const go = async () => {
    if (await makeOffer(target, value!, until(days), earlier)) onDone();
  };

  const hints: [string, bigint][] = [];
  if (best && best !== earlier?.amount) hints.push(["Beat the best", (best * 105n) / 100n]);
  if (floor) hints.push(["Floor", floor], ["10% under", (floor * 9n) / 10n]);

  return (
    <div className="form">
      <Amount label={scope === "piece" ? "Your offer" : `Your offer for ${words}`} value={amount} onChange={setAmount} hints={hints} autoFocus />
      <Choice label="How long it stands" options={LASTS} value={days} onChange={setDays} />
      {value !== undefined && price !== undefined && value >= price && <p className="problem">{scope === "piece" ? "It is" : "The cheapest one is"} for sale at {coins(price)} AGLS. You can simply buy it.</p>}
      <Button look="main" busy={busy} disabled={address !== undefined && (!value || short)} onClick={() => (address ? run(go) : panel.set("wallet"))}>
        {!address ? "Connect a wallet" : short ? "Not enough AGLS in your wallet" : value ? `Offer ${coins(value)} AGLS` : "Make the offer"}
      </Button>
      <p className="note">
        {earlier && due !== undefined && due !== 0n && !short
          ? due > 0n ? `Only the ${coins(due)} AGLS more leave your wallet.` : `${coins(-due)} AGLS come back to your wallet.`
          : "The market keeps the money until somebody accepts. You can take it back whenever you want."}
        {scope === "some" && ` It is good for the ${pieces.length === 1 ? "one there is" : `${pieces.length} there are`} today.`}
      </p>
    </div>
  );
}
