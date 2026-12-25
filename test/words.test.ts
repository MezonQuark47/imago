import { parseEther } from "viem";
import { describe, expect, it } from "vitest";
import { ago, coins, left, moment, readCoins, readHour, span, typed } from "../src/ui/words.ts";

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

  it("names a moment by its day and its hour", () => {
    const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime() / 1000;
    const now = at(30, 23, 50);
    expect([at(30, 23, 55), at(31, 0, 5), at(32, 12), at(34, 9, 30)].map((time) => moment(time, now))).toEqual([
      "today at 23:55", "tomorrow at 00:05", "1 January at 12:00", "3 January at 09:30",
    ]);
  });

  it("reads the time of a day", () => {
    expect(["9", "09:30", " 18.45 ", "2359", "0:00"].map(readHour)).toEqual([32_400, 34_200, 67_500, 86_340, 0]);
    for (const nonsense of ["", "24", "12:60", "7:5", "noon", "-1"]) expect(readHour(nonsense)).toBeUndefined();
  });
});
