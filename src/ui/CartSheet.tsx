import { useWallet } from "../chain/wallet.ts";
import { FAUCET } from "../chain/config.ts";
import { buy, priceToSend } from "../market/actions.ts";
import { namePiece, useCard } from "../market/cards.ts";
import { drop, sortCart, useCart } from "../market/cart.ts";
import { itemPath } from "../market/paths.ts";
import { type Piece, priceAt, type State } from "../market/state.ts";
import { useMarket } from "../market/store.ts";
import { Art, Button, Icon, Price, Roll, useBusy, useNow } from "./bits.tsx";
import { panel } from "./panels.ts";
import { Link } from "./router.tsx";
import { Sheet } from "./Sheet.tsx";
import { coins, many } from "./words.ts";

export const CartSheet = () => <Sheet name="cart" title="Cart"><Contents /></Sheet>;

function Contents() {
  const { state } = useMarket();
  const { address, balance } = useWallet();
  const keys = useCart();
  const now = useNow();
  const [busy, run] = useBusy();
  const { good, gone } = sortCart(state, keys, now, address);
  const total = good.reduce((sum, p) => sum + priceAt(p.listing!, now), 0n);
  const poor = balance !== undefined && balance < good.reduce((sum, p) => sum + priceToSend(p.listing!), 0n);

  const pay = async () => {
    if (!(await buy(good.map((piece) => namePiece(state, piece))))) return;
    drop(good.map((p) => p.key));
    panel.set(undefined);
  };

  if (keys.length === 0) {
    return (
      <div className="sheet-empty">
        <p>Nothing in here yet. Press the bag on a piece to put it in, then pay for everything at once.</p>
        <Link to="/explore" className="button main">See what is for sale</Link>
      </div>
    );
  }
  return (
    <>
      <ul className="cart-list">
        {good.map((piece) => <Row key={piece.key} state={state} piece={piece} now={now} />)}
        {gone.length > 0 && (
          <li className="cart-gone">
            <span>{many(gone.length, "piece is", "pieces are")} no longer for sale</span>
            <button type="button" className="text-button" onClick={() => drop(gone.map((p) => p.key))}>Remove</button>
          </li>
        )}
      </ul>
      <footer className="cart-foot">
        <p className="total"><span>{many(good.length, "piece")}</span> <strong><Roll text={coins(total)} /> <i>AGLS</i></strong></p>
        {!address ? <Button look="main" onClick={() => panel.set("wallet")}>Connect a wallet to buy</Button>
          : poor ? <a className="button main" href={FAUCET} target="_blank" rel="noreferrer">Not enough AGLS. Get some for free <Icon name="out" /></a>
          : <Button look="main" busy={busy} disabled={good.length === 0} onClick={() => run(pay)}>{good.length > 1 ? `Buy all ${good.length}` : "Buy it"}</Button>}
        <p className="note">One transaction for everything. If somebody else is faster with a piece, you get the others and the change back.</p>
      </footer>
    </>
  );
}

function Row({ state, piece, now }: { state: State; piece: Piece; now: number }) {
  const card = useCard(state, piece);
  return (
    <li>
      <Link to={itemPath(state, piece)} className="thing">
        <Art card={card} />
        <span><b>{card.name}</b><small>{state.collections.get(piece.collection)?.name}</small></span>
      </Link>
      <Price value={priceAt(piece.listing!, now)} />
      <button type="button" className="icon-button" aria-label={`Take ${card.name} out`} onClick={() => drop([piece.key])}><Icon name="close" /></button>
    </li>
  );
}
