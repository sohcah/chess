import { allNames, families } from "./openings";

export interface Settings {
  side: "white" | "black" | "random";
  lives: number;
  opponent: "best" | "common" | "mixed";
  bestCount: number;
  commonCount: number;
  /** Accept any move that is nearly as good as the best one. */
  generous: boolean;
  /** Openings to practise; one is drawn for each game. Empty means anything goes. */
  openings: string[];
  /** Where games come from. All but "chosen" need an account. */
  practice: "chosen" | "weakest" | "strongest" | "recap";
  visuals: "classic" | "spectacular";
  /** Music and effects, in spectacular mode only. */
  sound: boolean;
  /** On narrow screens, whether the settings that rarely change are showing. */
  showAll: boolean;
}

export const LIMITS = { lives: [1, 10], bestCount: [1, 10], commonCount: [1, 10] } as const;

export const defaults: Settings = {
  side: "white",
  lives: 3,
  opponent: "mixed",
  bestCount: 5,
  commonCount: 5,
  generous: true,
  openings: [],
  practice: "chosen",
  visuals: "classic",
  sound: true,
  showAll: false,
};

const KEY = "chess-openings-settings";

export function loadSettings(): Settings {
  try {
    const saved = { ...defaults, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") } as Settings;
    const known = new Set([...families, ...allNames].map((c) => c.name));
    return { ...saved, openings: saved.openings.filter((name) => known.has(name)) };
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Private browsing: settings just won't be remembered.
  }
}
