import { Chess } from "chess.js";
import { openingAt } from "./openings";
import type { FullGame } from "./records";

export interface Position {
  fen: string;
  /** The move that led here, in SAN and UCI. */
  san: string | null;
  lastMove: string | null;
  /** Set when an opening was first named here. */
  opening: string | null;
  /** What was tried here and taken back. */
  wrong: { san: string; uci: string }[];
  /** The better move, if something was tried and taken back. */
  better: { san: string; uci: string } | null;
}

/** Rebuilds every position of a saved game, with the mistakes made in each. */
export function positionsOf({ moves, mistakes }: Pick<FullGame, "moves" | "mistakes">): Position[] {
  const chess = new Chess();
  const at = (san: string | null, lastMove: string | null, opening: string | null): Position => ({
    fen: chess.fen(),
    san,
    lastMove,
    opening,
    wrong: [],
    better: null,
  });
  const positions = [at(null, null, null)];
  let name: string | null = null;
  for (const san of moves.split(" ").filter(Boolean)) {
    const move = chess.move(san);
    const reached = openingAt(chess.fen())?.name ?? null;
    positions.push(at(move.san, move.lan, reached !== name ? reached : null));
    name = reached ?? name;
  }
  for (const { move, answer } of mistakes) {
    const parts = /^(\d+)\.(\.\.)? ?(\S+)$/.exec(move);
    const position = parts && positions[(Number(parts[1]) - 1) * 2 + (parts[2] ? 1 : 0)];
    if (!position) continue;
    const uciOf = (san: string) => ({ san, uci: new Chess(position.fen).move(san).lan });
    if (!position.wrong.some((w) => w.san === parts[3])) position.wrong.push(uciOf(parts[3]!));
    position.better = uciOf(answer);
  }
  return positions;
}
