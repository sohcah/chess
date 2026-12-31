import { Chess } from "chess.js";
import { expect, it } from "vitest";
import { changesBetween, placementOf } from "./changes";

function after(moves: string[], last: string) {
  const chess = new Chess();
  for (const m of moves) chess.move(m);
  const before = placementOf(chess.fen());
  chess.move(last);
  return changesBetween(before, placementOf(chess.fen()));
}

it("follows a capture", () => {
  expect(after(["e4", "d5"], "exd5")).toEqual({
    moved: [{ from: "e4", to: "d5" }],
    gone: [{ square: "d5", takenOn: "d5" }],
    added: [],
  });
});

it("moves both pieces when castling", () => {
  const { moved, gone, added } = after(["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5"], "O-O");
  expect(moved).toHaveLength(2);
  expect(moved).toContainEqual({ from: "e1", to: "g1" });
  expect(moved).toContainEqual({ from: "h1", to: "f1" });
  expect([gone, added]).toEqual([[], []]);
});

it("removes a pawn taken en passant", () => {
  expect(after(["e4", "a6", "e5", "d5"], "exd6").gone).toEqual([{ square: "d5", takenOn: undefined }]);
});

it("swaps a promoted pawn for its new piece", () => {
  const before = placementOf("8/4P1k1/8/8/8/8/8/K7 w - - 0 1");
  const after = placementOf("4Q3/6k1/8/8/8/8/8/K7 b - - 0 1");
  expect(changesBetween(before, after)).toEqual({
    moved: [],
    gone: [{ square: "e7", takenOn: undefined }],
    added: [{ square: "e8", piece: "Q" }],
  });
});
