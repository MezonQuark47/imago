import { parseEther } from "viem";
import { describe, expect, it } from "vitest";
import { ago, coins, left, readCoins, span, typed } from "../src/ui/words.ts";

describe("numbers for people", () => {
  it("shows amounts without needless digits", () => {
    expect([0n, 1n, parseEther("0.00214"), parseEther("1.85"), parseEther("12.3456"), parseEther("1204.52")].map(coins)).toEqual(["0", "<0.0001", "0.0021", "1.85", "12.35", "1,204.5"]);
  });

  it("reads what people type, with a dot or a comma", () => {
    expect([readCoins("1.5"), readCoins(" 1,5 "), readCoins(".25")]).toEqual([parseEther("1.5"), parseEther("1.5"), parseEther("0.25")]);
    for (const nonsense of ["", ".", "0", "-1", "1e3", "two", "1.2.3", "9".repeat(40)]) expect(readCoins(nonsense)).toBeUndefined();
    expect(readCoins(typed(parseEther("1204.5")))).toBe(parseEther("1204.5"));
  });

  it("speaks about time the way people do", () => {
    expect([3, 600, 7200, 100_000, 5 * 86_400].map((s) => ago(1_800_000_000 - s, 1_800_000_000))).toEqual(["just now", "10 min ago", "2 h ago", "yesterday", "5 days ago"]);
    expect([left(3661), left(-5), left(3 * 86_400)]).toEqual(["01:01:01", "00:00:00", "3 days"]);
    expect([span(600), span(3600), span(86_400), span(3 * 86_400)]).toEqual(["10 minutes", "1 hour", "24 hours", "3 days"]);
  });
});
