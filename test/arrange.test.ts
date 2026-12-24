import { describe, expect, it } from "vitest";
import { arrange, ORDERS, roundStep, type Room, type Seat } from "../src/ui/arrange.ts";

const COLORS = ["Red", "Teal", "Blue", "White", "Black", undefined];
const WINGS = ["Morpho", "Brushfoot", "Swallowtail", "Glasswing", undefined];
const seats = (count: number): Seat[] => Array.from({ length: count }, (_, i) => ({
  key: String(i), price: i % 3 ? (i * 7) % 11 + 0.5 : undefined, color: COLORS[i % 6], wings: WINGS[i % 5], luck: Math.sin(i),
}));
const ROOMS: Room[] = [[1920, 1000], [1366, 690], [980, 640]].map(([width, height]) => ({ width: width!, height: height!, top: 150, bottom: 40, side: 40 }));

describe("the swarm", () => {
  for (const [order] of ORDERS) {
    it(`gives everyone a place inside the room, by ${order}`, () => {
      for (const room of ROOMS) for (const count of [1, 2, 7, 24, 60]) {
        const { perches } = arrange(order, seats(count), room);
        expect(perches.size).toBe(count);
        for (const { x, y, size } of perches.values()) {
          expect(size).toBeGreaterThan(20);
          expect(x).toBeGreaterThan(0); expect(x).toBeLessThan(room.width);
          expect(y).toBeGreaterThan(0); expect(y).toBeLessThan(room.height);
        }
      }
    });
  }

  it("keeps dearer ones further to the right", () => {
    const all = seats(24);
    const { perches, axis } = arrange("price", all, ROOMS[0]!);
    const xs = all.filter((s) => s.price !== undefined).sort((a, b) => a.price! - b.price!).map((s) => perches.get(s.key)!.x);
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
    expect(xs[0]).toBeGreaterThanOrEqual(axis!.from);
    expect(xs.at(-1)).toBeLessThanOrEqual(axis!.to);
  });

  it("has nothing to do in an empty room", () => {
    for (const [order] of ORDERS) expect(arrange(order, [], ROOMS[0]!)).toEqual({ perches: new Map(), marks: [] });
  });
});

it("divides an axis into round steps", () => {
  expect([[10, 5], [7, 5], [0.9, 4], [1300, 6]].map(([length, parts]) => roundStep(length!, parts!))).toEqual([2, 2, 0.5, 500]);
});
