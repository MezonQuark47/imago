/**
 * Anybody can mint here, so now and then something has to go. Write the address of a collection, or address/number for one piece,
 * all in small letters. It then disappears from every list and its picture is not shown, but whoever owns it or made an offer
 * for it can still open its page and get their money or their piece back.
 */
const HIDDEN = new Set<string>([]);

export const isHidden = ({ collection, id }: { collection: string; id?: string }) => HIDDEN.has(collection) || HIDDEN.has(`${collection}/${id}`);
