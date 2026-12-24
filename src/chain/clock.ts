/** Auctions and offers end by the clock of the chain. Where the clock of this computer is far from it, the chain is right. */
let ahead = 0;

export const seconds = () => Math.floor(Date.now() / 1000 + ahead);

/** An old block may only mean that the chain is slow, so it can move the clock forward but not back. */
export function compareClocks(blockTime: number, fresh: boolean) {
  const apart = blockTime - Date.now() / 1000;
  if (apart > 0 || fresh) ahead = Math.abs(apart) > 60 ? apart : 0;
}
