import { useState } from "react";
import { useWallet } from "../chain/wallet.ts";
import { acceptOffer, cancelOffer, makeOffer, type Named } from "../market/actions.ts";
import { summarize } from "../market/queries.ts";
import type { Collection, Offer } from "../market/state.ts";
import { useMarket } from "../market/store.ts";
import { Button, Price, useBusy, useNow, Who } from "./bits.tsx";
import { Amount, Choice, LASTS, until } from "./fields.tsx";
import { panel } from "./panels.ts";
import { Share, useShare } from "./Share.tsx";
import { coins, left, readCoins, typed } from "./words.ts";

interface ListProps {
  offers: Offer[];
  collection?: Collection;
  /** The piece the viewer could sell to one of them. */
  sell?: Named;
  onChange?: (offer: Offer) => void;
}

/** Open offers, with the one thing the viewer can do about each of them. */
export function OfferList({ offers, collection, sell, onChange }: ListProps) {
  const me = useWallet().address;
  const now = useNow();
  const [asked, setAsked] = useState<string>();
  return (
    <ul className="offers">
      {offers.map((offer) => {
        const open = offer.expiry >= now;
        return (
          <li key={offer.offerId}>
            <Price value={offer.amount} />
            <Who address={offer.maker} me={me} />
            <span className="quiet">{offer.any ? `for any ${collection?.name || "piece"}, ` : ""}{open ? `${left(offer.expiry - now)} left` : "over"}</span>
            <span className="offer-acts">
              {offer.maker === me && open && onChange && <button type="button" className="text-button" onClick={() => onChange(offer)}>Change</button>}
              {offer.maker === me && <button type="button" className="text-button" onClick={() => void cancelOffer(offer)}>Take back</button>}
              {offer.maker !== me && sell && open && asked !== offer.offerId && <Button className="small" onClick={() => setAsked(offer.offerId)}>Accept</Button>}
            </span>
            {asked === offer.offerId && sell && collection && <Accept offer={offer} collection={collection} sell={sell} onClose={() => setAsked(undefined)} />}
          </li>
        );
      })}
    </ul>
  );
}

/** A sale cannot be taken back, so the seller first sees what is left for them. */
function Accept({ offer, collection, sell, onClose }: { offer: Offer; collection: Collection; sell: Named; onClose: () => void }) {
  const { state } = useMarket();
  const share = useShare(state, collection, sell.piece.id);
  const { floor } = summarize(state, collection, useNow());
  const [busy, run] = useBusy();
  return (
    <div className="accept">
      <Share value={offer.amount} share={share} lead="You get" />
      {floor !== undefined && offer.amount < floor && <p className="note">The cheapest one for sale costs {coins(floor)} AGLS.</p>}
      <div className="acts">
        <Button look="main" className="small" busy={busy} onClick={() => run(async () => { if (await acceptOffer(offer, sell)) onClose(); })}>Sell it for {coins(offer.amount)} AGLS</Button>
        <Button className="small" onClick={onClose}>Keep it</Button>
      </div>
    </div>
  );
}

interface FormProps {
  collection: Collection;
  thing?: Named;
  best?: bigint;
  floor?: bigint;
  /** What it, or the cheapest one, can be bought for right away. */
  price?: bigint;
  /** The offer that is being changed, if there already is one. */
  earlier?: Offer;
  onDone: () => void;
}

export function OfferForm({ collection, thing, best, floor, price, earlier, onDone }: FormProps) {
  const { address, balance } = useWallet();
  const [amount, setAmount] = useState(earlier ? typed(earlier.amount) : "");
  const [days, setDays] = useState<number>(7);
  const [busy, setBusy] = useState(false);
  const value = readCoins(amount);
  const due = value === undefined ? undefined : value - (earlier?.amount ?? 0n);
  const short = due !== undefined && balance !== undefined && due > balance;
  const what = collection.name || "piece";

  const go = async () => {
    if (!address) return panel.set("wallet");
    setBusy(true);
    if (await makeOffer(collection.address, thing, what, value!, until(days), earlier)) onDone();
    setBusy(false);
  };

  const hints: [string, bigint][] = [];
  if (best && best !== earlier?.amount) hints.push(["Beat the best", (best * 105n) / 100n]);
  if (floor) hints.push(["Floor", floor], ["10% under", (floor * 9n) / 10n]);

  return (
    <div className="form">
      <Amount label={thing ? "Your offer" : `Your offer for any ${what}`} value={amount} onChange={setAmount} hints={hints} autoFocus />
      <Choice label="How long it stands" options={LASTS} value={days} onChange={setDays} />
      {value !== undefined && price !== undefined && value >= price && <p className="problem">{thing ? "It is" : "The cheapest one is"} for sale at {coins(price)} AGLS. You can simply buy it.</p>}
      <Button look="main" busy={busy} disabled={!value || short} onClick={go}>
        {!address ? "Connect a wallet" : short ? "Not enough AGLS in your wallet" : value ? `Offer ${coins(value)} AGLS` : "Make the offer"}
      </Button>
      <p className="note">
        {earlier && due !== undefined && due !== 0n && !short
          ? due > 0n ? `Only the ${coins(due)} AGLS more leave your wallet.` : `${coins(-due)} AGLS come back to your wallet.`
          : "The market keeps the money until somebody accepts. You can take it back whenever you want."}
      </p>
    </div>
  );
}
