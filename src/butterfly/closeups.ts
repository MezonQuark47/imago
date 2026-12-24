/** Where on a wing the second collection was photographed. `of` is the number of the butterfly. */
export interface Closeup {
  name: string;
  about: string;
  of: number;
  color: string;
  subject: "Eye" | "Vein" | "Edge" | "Band";
  part: "fore" | "hind";
  look: [x: number, y: number];
  far: number;
  tilt: number;
  turn: number;
  open: number;
}

export const CLOSEUPS: Closeup[] = [
  { name: "Shore", about: "Violet runs into blue here, the way it does where a lagoon gets deep.", of: 1, color: "Blue", subject: "Edge", part: "fore", look: [0.6, 0.34], far: 0.62, tilt: 0.5, turn: 0.5, open: 0.12 },
  { name: "Ember Line", about: "Where the fire stops. Every scale has decided for itself.", of: 2, color: "Orange", subject: "Edge", part: "hind", look: [0.42, -0.36], far: 0.55, tilt: 0.45, turn: -0.3, open: 0.05 },
  { name: "Watchman", about: "An eye that has never seen anything and has saved its owner twice.", of: 8, color: "Blue", subject: "Eye", part: "fore", look: [0.76, 0.5], far: 0.5, tilt: 0.35, turn: 0.2, open: 0.1 },
  { name: "Fault Line", about: "Two colors and the crack between them.", of: 9, color: "Rainbow", subject: "Band", part: "fore", look: [0.45, 0.24], far: 0.55, tilt: 0.5, turn: 0.9, open: 0.1 },
  { name: "Delta", about: "Seen from the air it would be rice fields.", of: 6, color: "Green", subject: "Vein", part: "hind", look: [0.36, -0.26], far: 0.52, tilt: 0.5, turn: -0.6, open: 0.05 },
  { name: "Frost", about: "White is what is left when all the colors leave together.", of: 7, color: "Pearl", subject: "Vein", part: "hind", look: [0.46, -0.32], far: 0.55, tilt: 0.6, turn: 0.4, open: 0.1 },
  { name: "Halo", about: "The largest eye in the drawer. Two hundred scales across.", of: 19, color: "Brown", subject: "Eye", part: "hind", look: [0.45, -0.33], far: 0.5, tilt: 0.3, turn: 0, open: 0.05 },
  { name: "Night Ferry", about: "Move, and it turns from violet to green. Nothing on the wing has changed.", of: 4, color: "Teal", subject: "Vein", part: "fore", look: [0.55, 0.2], far: 0.55, tilt: 0.6, turn: 1.2, open: 0.15 },
  { name: "Hem", about: "The end of the cloth, finished by hand.", of: 10, color: "Pink", subject: "Edge", part: "hind", look: [0.42, -0.36], far: 0.55, tilt: 0.4, turn: -0.5, open: 0.05 },
  { name: "Milky Way", about: "Count the stars, then count the scales between two of them.", of: 24, color: "Black", subject: "Band", part: "fore", look: [0.55, 0.25], far: 0.6, tilt: 0.55, turn: 0.6, open: 0.1 },
  { name: "Third Eye", about: "It looks back, and it is smaller than a grain of sugar.", of: 14, color: "Teal", subject: "Eye", part: "hind", look: [0.5, -0.2], far: 0.5, tilt: 0.4, turn: 0.3, open: 0.08 },
  { name: "Encore", about: "The one red note at the end of the piano, from the front row.", of: 22, color: "White", subject: "Eye", part: "hind", look: [0.24, -0.45], far: 0.5, tilt: 0.4, turn: 0.8, open: 0.05 },
];
