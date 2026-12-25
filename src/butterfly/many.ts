/** Butterflies of which there are several copies. */
import type { Specimen } from "./kaleidoscope.ts";

const BLACK = "#0b0a0d";

export const MANY: Specimen[] = [
  {
    name: "Painted Lady",
    about: "The most common butterfly there is. Some years millions of them cross the Sahara together, and nobody knows how they agree on the day.",
    color: "Orange",
    pattern: "Patched",
    wall: ["#c5f0e6", "#74cbb9"],
    family: "vanessa",
    seed: 229,
    fore: {
      ground: ["#7a3014", "#cf4a1c", "#d8592f"],
      middle: 0.34,
      veil: { color: "#5a3420", amount: 0.8, reach: 0.24 },
      bars: [
        { from: 0.34, to: 0.44, top: 0.1, bottom: 0.38, color: BLACK },
        { from: 0.53, to: 0.63, top: 0.1, bottom: 0.52, color: BLACK },
      ],
      bands: [{ at: 0.735, half: 0.036, color: "#fbf6ea", from: 0.08, to: 0.4, jag: 0.02 }],
      border: { color: "#131014", width: 0.13, wave: 0.35, apex: 1.5 },
      spots: [{ at: 0.885, size: 0.022, color: "#fbf6ea" }],
      vein: { color: "#3a1c12", dust: 0.004 },
      fringe: ["#f6efe0", "#1a1416"],
      shine: { from: 600, to: 570, strength: 0.12 },
    },
    hind: {
      ground: ["#6b3417", "#c94a1e", "#da6236"],
      middle: 0.36,
      veil: { color: "#6b4a34", amount: 0.8, reach: 0.34 },
      border: { color: "#1a1416", width: 0.05, wave: 0.5, apex: 0 },
      spots: [
        { at: 0.77, size: 0.03, color: "#17110f" },
        { at: 0.89, size: 0.02, color: "#2a1a14", stretch: 0.6, moon: 0.3 },
      ],
      vein: { color: "#3a1c12", dust: 0.004 },
      fringe: ["#f6efe0", "#1a1416"],
      shine: { from: 600, to: 570, strength: 0.12 },
    },
    body: { fur: "#4a3324", tips: "#c79a6e", coat: "#33231a", ring: "#8a6648" },
  },
  {
    name: "First Light",
    about: "Comes out on the first of January and flies for a week. Night at the shoulders, morning at the tips.",
    color: "Yellow",
    pattern: "Bordered",
    wall: ["#dfeafc", "#9db9ea"],
    family: "papilio",
    seed: 241,
    fore: {
      ground: ["#080b2a", "#8c1450", "#e0561a"],
      middle: 0.5,
      spread: 0.26,
      dither: 0.8,
      spots: [{ at: 0.3, size: 0.01, color: "#fff4d6" }, { at: 0.44, size: 0.008, color: "#fff4d6" }],
      border: { color: "#ffd27a", width: 0.05, wave: 0.2, apex: 0.3, shine: 0.5 },
      vein: { color: "#1b1440", dust: 0.003 },
      fringe: ["#fff0c4", "#e88a4a"],
      shine: { from: 440, to: 620, strength: 0.34 },
    },
    hind: {
      ground: ["#080b2a", "#8c1450", "#e8631f"],
      middle: 0.46,
      spread: 0.26,
      dither: 0.8,
      spots: [{ at: 0.86, size: 0.024, color: "#ffe9a8", stretch: 0.6, moon: 0.4, shine: 0.6 }],
      border: { color: "#ffd27a", width: 0.05, wave: 0.2, apex: 0, shine: 0.5 },
      vein: { color: "#1b1440", dust: 0.003 },
      fringe: ["#fff0c4", "#e88a4a"],
      shine: { from: 440, to: 620, strength: 0.34 },
    },
    gleam: { pearl: 0.25 },
    body: { fur: "#141433", tips: "#7a5aa8", coat: "#0d0d22", ring: "#ffcf7a" },
  },
];
