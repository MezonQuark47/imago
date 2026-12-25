/** Some pieces of a collection, written the way the contract reads them: one bit for each number, beginning with the lowest bit of the first byte. */
import { bytesToHex, type Hex } from "viem";

/** The contract takes no more than this in one offer. */
const LAST = 4096 * 8 - 1;

export const fitInOne = (ids: string[]) => ids.length > 0 && ids.every((id) => Number(id) <= LAST);

export function setOf(ids: string[]): Hex {
  const bytes = new Uint8Array((Math.max(...ids.map(Number)) >> 3) + 1);
  for (const id of ids) bytes[Number(id) >> 3]! |= 1 << (Number(id) & 7);
  return bytesToHex(bytes);
}

export function isIn(set: Hex, id: string): boolean {
  const n = Number(id);
  if (n > LAST) return false;
  const at = 2 + (n >> 3) * 2;
  return ((Number.parseInt(set.slice(at, at + 2), 16) >> (n & 7)) & 1) === 1;
}
