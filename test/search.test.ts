import { expect, it } from "vitest";
import { best, score } from "../src/market/search.ts";

const PIECES = [["Emperor", "Violet"], ["Paper Moon", "White"], ["New Penny", "Copper"], ["Peacock", "Red"], ["Blue Hour", "Blue"]] as const;
const find = (words: string) => best(PIECES, ([name, color]) => score(words.split(" "), name, [color, "Kaleidoscope"]), 9).map(([name]) => name);

it("puts names that begin with the words first", () => {
  expect(find("pe")).toEqual(["Peacock", "New Penny", "Emperor", "Paper Moon"]);
  expect(find("blue")).toEqual(["Blue Hour"]);
});

it("finds pieces by color and collection, but not by letters in the middle of those", () => {
  expect(find("red")).toEqual(["Peacock"]);
  expect(find("kal")).toHaveLength(5);
  expect(find("scope")).toEqual([]);
});

it("wants every word to fit", () => {
  expect(find("paper white")).toEqual(["Paper Moon"]);
  expect(find("paper red")).toEqual([]);
});
