import { expect, it } from "vitest";
import type { PlayedGame } from "./records";
import { Strengths } from "./strength";

let clock = 0;
const game = (changes: Partial<PlayedGame>): PlayedGame => ({
  id: String(++clock),
  playedAt: clock,
  side: "white",
  target: null,
  completed: false,
  reached: null,
  score: 5,
  finished: true,
  ...changes,
});

it("averages the last three games, for each colour separately", () => {
  const scores = [0, 6, 7, 11].map((score) => game({ target: "Ruy Lopez", score }));
  const s = new Strengths([...scores, game({ target: "Ruy Lopez", side: "black", score: 2 })]);
  expect(s.of("Ruy Lopez", "white")).toEqual({ average: 8, games: 4 });
  expect(s.of("Ruy Lopez", "black")).toEqual({ average: 2, games: 1 });
  expect(s.of("Italian Game", "white")).toBeNull();
});

it("counts a variation towards the openings above it", () => {
  const s = new Strengths([game({ reached: "Sicilian Defense: Najdorf Variation, English Attack" })]);
  for (const name of ["Sicilian Defense", "Sicilian Defense: Najdorf Variation"]) expect(s.of(name, "white")?.games).toBe(1);
});

it("doesn't blame the opening you strayed into on the way to another", () => {
  const s = new Strengths([game({ target: "Vienna Game", reached: "King's Pawn Game", score: 1 })]);
  expect(s.of("Vienna Game", "white")?.average).toBe(1);
  expect(s.of("King's Pawn Game", "white")).toBeNull();
});

it("ignores games ended early, unless they were already strong", () => {
  const s = new Strengths([
    game({ target: "Ruy Lopez", score: 2, finished: false }),
    game({ target: "Scotch Game", score: 12, finished: false }),
  ]);
  expect(s.of("Ruy Lopez", "white")).toBeNull();
  expect(s.of("Scotch Game", "white")?.average).toBe(12);
});

it("splits what you've played into weakest and strongest", () => {
  const names = ["Ruy Lopez", "Scotch Game", "Vienna Game", "French Defense"];
  const s = new Strengths(names.map((target, i) => game({ target, score: i * 3, side: i === 3 ? "black" : "white" })));
  expect(s.extremes("weakest", "random").map((e) => e.name)).toEqual(["Ruy Lopez", "Scotch Game"]);
  expect(s.extremes("strongest", "random").map((e) => e.name)).toEqual(["French Defense", "Vienna Game"]);
  expect(s.extremes("weakest", "black")).toHaveLength(1);
  expect(new Strengths([]).extremes("weakest", "white")).toEqual([]);
});
