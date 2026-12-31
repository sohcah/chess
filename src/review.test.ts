import { expect, it } from "vitest";
import { positionsOf } from "./review";

it("puts each mistake in the position it was made in", () => {
  const positions = positionsOf({
    moves: "e4 e5 Nf3 Nc6",
    mistakes: [
      { move: "2. h3", answer: "Nf3" },
      { move: "2. h3", answer: "Nf3" },
      { move: "2. Ke2", answer: "Nf3" },
      { move: "3. a3", answer: "Bb5" },
    ],
  });
  expect(positions).toHaveLength(5);
  expect(positions[2]).toMatchObject({
    san: "e5",
    opening: null, // Already named a move earlier.
    wrong: [{ san: "h3", uci: "h2h3" }, { san: "Ke2", uci: "e1e2" }],
    better: { san: "Nf3", uci: "g1f3" },
  });
  // The one that ended the game, after the last move played.
  expect(positions[4]).toMatchObject({ better: { uci: "f1b5" } });
  expect(positions[1]).toMatchObject({ opening: "King's Pawn Game", better: null });
});

it("reads mistakes made as Black", () => {
  const positions = positionsOf({ moves: "e4 c5", mistakes: [{ move: "1... a6", answer: "c5" }] });
  expect(positions[1]).toMatchObject({ san: "e4", wrong: [{ uci: "a7a6" }], better: { uci: "c7c5" } });
});

it("copes with a game that ended before a move was made", () => {
  expect(positionsOf({ moves: "", mistakes: [{ move: "1. f3", answer: "e4" }] })[0]!.better?.san).toBe("e4");
});
