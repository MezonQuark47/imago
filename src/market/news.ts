import type { Address } from "viem";
import { allPieces, covers, DAY, dealOf, priceOf } from "./queries.ts";
import { type Edition, isEdition, listingOf, type Offer, phaseOf, type Piece, priceAt, type State, topBid } from "./state.ts";

/** The first three wait until their owner does something. */
export type NewsKind = "won" | "ended" | "expired" | "outbid" | "offered" | "taken" | "got" | "sold" | "collected" | "lapsed" | "aside" | "opened";

export interface News {
  key: string;
  kind: NewsKind;
  time: number;
  collection: Address;
  amount: bigint;
  piece?: Piece;
  edition?: Edition;
  offer?: Offer;
  /** How many copies of an edition were collected that day. */
  count?: number;
}

export const waits = ({ kind }: News) => kind === "won" || kind === "ended" || kind === "expired";

/** What somebody would want to be told, worked out from the chain, so there is nothing to subscribe to. */
export function newsFor(state: State, me: Address, now: number, saved: string[] = []): News[] {
  const news: News[] = [];
  const tell = (kind: NewsKind, time: number, amount: bigint, about: Pick<News, "piece" | "edition" | "offer" | "count">) => {
    const thing = (about.piece ?? about.edition ?? about.offer)!;
    news.push({ key: `${kind}/${about.offer?.offerId ?? (about.piece ?? about.edition)!.key}/${time}`, kind, time, amount, collection: thing.collection, ...about });
    return news.at(-1)!;
  };

  const pieces = allPieces(state);
  for (const piece of pieces) {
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
    else if (listing?.buyer === me && piece.owner !== me && listingOf(state, piece, now)) tell("aside", listing.since, priceAt(listing, now), { piece });
  }

  const mine = pieces.filter((piece) => piece.owner === me);
  for (const offer of state.offers.values()) {
    if (offer.maker === me) {
      if (offer.expiry < now) tell("expired", offer.expiry, offer.amount, { offer, piece: offer.id ? state.piece(offer.collection, offer.id) : undefined });
    } else if (offer.scope !== "any" && offer.expiry >= now) {
      const piece = mine.find((p) => p.collection === offer.collection && covers(offer, p.id));
      if (piece) tell("offered", offer.since, offer.amount, { offer, piece });
    }
  }

  const collected = new Map<string, News>();
  for (const sale of state.sales) {
    const piece = state.piece(sale.collection, sale.id)!;
    const { edition } = piece;
    if (sale.seller === me && sale.how === "edition" && edition) {
      const day = `${edition.key}/${Math.floor(sale.time / DAY)}`;
      const before = collected.get(day);
      if (before) Object.assign(before, { time: sale.time, amount: before.amount + sale.price, count: before.count! + 1 });
      else collected.set(day, tell("collected", sale.time, sale.price, { edition, count: 1 }));
      continue;
    }
    // Whoever takes an offer knows about it already.
    if (sale.seller === me && sale.how !== "offer") tell("sold", sale.time, sale.price, { piece });
    if (sale.buyer === me && (sale.how === "offer" || sale.how === "auction")) tell(sale.how === "offer" ? "taken" : "got", sale.time, sale.price, { piece });
  }

  for (const key of saved) {
    const [collection, id] = key.split("/") as [string, string];
    const item = state.item(collection, id);
    const deal = item && dealOf(state, item, now, me);
    const price = item && priceOf(state, item, now, me);
    if (item && deal && price !== undefined && deal.start <= now && deal.start > deal.since) tell("opened", deal.start, price, isEdition(item) ? { edition: item } : { piece: item });
  }

  return news.sort((a, b) => Number(waits(b)) - Number(waits(a)) || b.time - a.time);
}
