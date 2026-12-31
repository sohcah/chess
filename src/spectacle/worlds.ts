/** Each opening family (the letter of its ECO code) has its own world. */
export interface World {
  /** Which particle formation to use; matches shape() in ambient.ts. */
  formation: number;
  /** Backdrop: deep, middle and highlight. */
  sky: [string, string, string];
  /** The two colours everything glows in. */
  glow: [string, string];
  tiles: { light: string; dark: string };
  /** Music: MIDI root note, and chords as semitones above it. */
  root: number;
  chords: number[][];
  /** Notes that moves can play, in semitones above the root. */
  scale: number[];
}

const MINOR = [0, 3, 5, 7, 10];
const MAJOR = [0, 2, 4, 7, 9];

export const VOID: World = {
  formation: 0,
  sky: ["#04030d", "#141038", "#3c2a86"],
  glow: ["#8f7bff", "#4fd8ff"],
  tiles: { light: "#8d86c9", dark: "#2b2658" },
  root: 45,
  chords: [[0, 7, 12, 15], [-4, 3, 8, 12], [3, 7, 10, 15], [-2, 5, 10, 14]],
  scale: MINOR,
};

const WORLDS: Record<string, World> = {
  // Flank openings: the deep sea, with whales.
  A: {
    formation: 1,
    sky: ["#010b14", "#03304a", "#0b7f94"],
    glow: ["#3fffe0", "#3f9dff"],
    tiles: { light: "#6fb9c4", dark: "#0f4257" },
    root: 43,
    chords: [[0, 7, 12, 16], [-3, 4, 9, 12], [5, 9, 12, 17], [-5, 2, 7, 14]],
    scale: MAJOR,
  },
  // Semi-open games: fire, with a dragon.
  B: {
    formation: 2,
    sky: ["#0d0203", "#3c0a0a", "#a3300b"],
    glow: ["#ff7a2b", "#ff2f5e"],
    tiles: { light: "#c98a6b", dark: "#4d1a1c" },
    root: 40,
    chords: [[0, 7, 12, 15], [-2, 5, 10, 14], [-4, 3, 8, 12], [-5, 2, 7, 11]],
    scale: MINOR,
  },
  // Open games: golden dunes, watched over by giant kings.
  C: {
    formation: 3,
    sky: ["#0e0703", "#4a2608", "#c98422"],
    glow: ["#ffd166", "#ff9f4a"],
    tiles: { light: "#d9b878", dark: "#5b3a1a" },
    root: 48,
    chords: [[0, 4, 7, 14], [-3, 4, 9, 12], [-7, 0, 5, 9], [-5, 2, 7, 11]],
    scale: MAJOR,
  },
  // Closed games: ice, with a snowflake the size of a stadium.
  D: {
    formation: 4,
    sky: ["#030814", "#12305e", "#6fa9e0"],
    glow: ["#bfe9ff", "#7a9bff"],
    tiles: { light: "#b5cfe6", dark: "#2c4a78" },
    root: 47,
    chords: [[0, 7, 14, 16], [-3, 4, 9, 16], [-7, 5, 9, 12], [-5, 2, 7, 14]],
    scale: MAJOR,
  },
  // Indian defences: a nebula, with giant knights.
  E: {
    formation: 5,
    sky: ["#0b0212", "#43104f", "#c22d86"],
    glow: ["#ff6ad5", "#8c6bff"],
    tiles: { light: "#c78bc4", dark: "#47205c" },
    root: 42,
    chords: [[0, 7, 10, 15], [-4, 3, 8, 12], [-7, 5, 8, 12], [-2, 5, 10, 14]],
    scale: MINOR,
  },
};

export const worldFor = (eco: string | undefined) => WORLDS[eco?.[0] ?? ""] ?? VOID;
