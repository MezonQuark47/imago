import type { Address } from "viem";
import { allPieces } from "./queries.ts";
import { type Offer, phaseOf, type Piece, type State, topBid } from "./state.ts";

/** The first three wait until their owner does something. */
export type NewsKind = "won" | "ended" | "expired" | "outbid" | "offered" | "taken" | "got" | "sold" | "lapsed";

export interface News {
  key: string;
  kind: NewsKind;
  time: number;
  collection: Address;
  amount: bigint;
  piece?: Piece;
  offer?: Offer;
}

export const waits = ({ kind }: News) => kind === "won" || kind === "ended" || kind === "expired";

/** What somebody would want to be told, worked out from the chain, so there is nothing to subscribe to. */
export function newsFor(state: State, me: Address, now: number): News[] {
  const news: News[] = [];
  const tell = (kind: NewsKind, time: number, amount: bigint, about: { piece?: Piece; offer?: Offer }) => {
    const thing = about.piece ?? about.offer!;
    news.push({ key: `${kind}/${about.offer?.offerId ?? about.piece!.key}/${time}`, kind, time, amount, collection: thing.collection, ...about });
  };

  for (const piece of allPieces(state)) {
    const { auction, listing } = piece;
    if (auction) {
      const top = topBid(auction);
      if (!top) continue;
      if (phaseOf(auction, now) === "over") {
        if (top.who === me) tell("won", auction.endsAt!, top.amount, { piece });
        else if (auction.seller === me) tell("ended", auction.endsAt!, top.amount, { piece });
      } else if (top.who !== me) {
        const mine = auction.bids.findLastIndex((b) => b.who === me);
        if (mine >= 0) tell("outbid", auction.bids[mine + 1]!.time, top.amount, { piece });
      }
    } else if (listing?.seller === me && piece.owner === me && listing.expiry < now) tell("lapsed", listing.expiry, listing.price, { piece });
  }

  for (const offer of state.offers.values()) {
    const piece = offer.any ? undefined : state.piece(offer.collection, offer.id);
    if (offer.maker === me) {
      if (offer.expiry < now) tell("expired", offer.expiry, offer.amount, { offer, piece });
    } else if (piece?.owner === me && offer.expiry >= now) tell("offered", offer.since, offer.amount, { offer, piece });
  }

  for (const sale of state.sales) {
    const piece = state.piece(sale.collection, sale.id)!;
    // Whoever takes an offer knows about it already.
    if (sale.seller === me && sale.how !== "offer") tell("sold", sale.time, sale.price, { piece });
    if (sale.buyer === me && sale.how !== "listing") tell(sale.how === "offer" ? "taken" : "got", sale.time, sale.price, { piece });
  }

  return news.sort((a, b) => Number(waits(b)) - Number(waits(a)) || b.time - a.time);
}
