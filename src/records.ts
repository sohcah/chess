/** What the browser and the server send each other. */

export type Side = "white" | "black";

export interface PlayedGame {
  id: string;
  playedAt: number;
  side: Side;
  /** The opening being practised, if one was chosen. */
  target: string | null;
  completed: boolean;
  /** The last named opening on the board. */
  reached: string | null;
  score: number;
  /** False if the player ended it with lives left. */
  finished: boolean;
}

export interface FullGame extends PlayedGame {
  /** In SAN, separated by spaces. */
  moves: string;
  mistakes: { move: string; answer: string }[];
}

export interface RecapGame {
  id: string;
  side: Side;
  target: string | null;
  reached: string | null;
  score: number;
  moves: string;
}

export interface Account {
  username: string;
  games: PlayedGame[];
  recap: RecapGame[];
}

export const USERNAME = /^[\p{L}\p{N}_.-]{2,24}$/u;
export const MAX_RECAP = 200;
