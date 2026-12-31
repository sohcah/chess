import { epdOf } from "./openings";

export interface CommonMove {
  uci: string;
  games: number;
}

/** Moves people actually play in a position, commonest first. */
export type CommonMoves = (fen: string) => CommonMove[];

export async function loadCommonMoves(): Promise<CommonMoves> {
  const table = (await import("./data/popularity.json")).default as Record<string, string>;
  return (fen) =>
    (table[epdOf(fen)] ?? "")
      .split(" ")
      .filter(Boolean)
      .map((entry) => {
        const [uci, games] = entry.split(":");
        return { uci: uci!, games: Number(games) };
      });
}
