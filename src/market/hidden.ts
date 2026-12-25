/**
 * Anybody can mint here, so now and then something has to go. Write the address of a collection, address/number for one piece or
 * address/edition-number for a work with all its copies, in small letters. It then disappears from every list and its picture is
 * not shown, but whoever owns it or made an offer for it can still open its page and get their money or their piece back.
 */
const HIDDEN = new Set<string>([]);

export const isHidden = ({ collection, id, edition }: { collection: string; id?: string; edition?: { key: string } }) =>
  HIDDEN.has(collection) || HIDDEN.has(`${collection}/${id}`) || HIDDEN.has(edition?.key ?? "");
