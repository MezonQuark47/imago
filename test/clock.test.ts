import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { compareClocks, seconds } from "../src/chain/clock.ts";

const HERE = 1_800_000_000;
beforeEach(() => { vi.useFakeTimers({ now: HERE * 1000 }); });
afterEach(() => { compareClocks(HERE, true); vi.useRealTimers(); });

it("trusts this computer as long as it is close to the chain", () => {
  compareClocks(HERE - 9, true);
  expect(seconds()).toBe(HERE);
});

it("follows the chain where this computer is wrong", () => {
  compareClocks(HERE + 7200, false);
  expect(seconds()).toBe(HERE + 7200);
  compareClocks(HERE - 7200, true);
  expect(seconds()).toBe(HERE - 7200);
});

it("does not turn the clock back because of an old block", () => {
  compareClocks(HERE - 7200, false);
  expect(seconds()).toBe(HERE);
});
