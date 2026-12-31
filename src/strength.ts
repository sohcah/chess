import { allNames, families, familyOf } from "./openings";
import type { PlayedGame, Side } from "./records";

/** This many right, on average, is as green as it gets. */
export const STRONG = 10;
/** Only the latest games count, so the colour follows you as you improve. */
const RECENT = 3;
const MOST = 5;

export interface Strength {
  /** Right moves per game, over the latest few. */
  average: number;
  games: number;
}

const known = new Set([...families, ...allNames].map((c) => c.name));

/** Stopping early says nothing about how well you know it, unless you were already doing well. */
const counts = (game: PlayedGame) => game.finished || game.score >= STRONG;

/** The openings a game was a test of. */
function testOf(game: PlayedGame) {
  // Falling short of the target says nothing about whatever was on the board instead.
  const reached = game.target === null || game.completed ? game.reached : null;
  return [game.target, reached].filter((name) => name !== null);
}

/** "A: B, C" -> "A", "A: B", "A: B, C": every choice in the list that covers it. */
const withParents = (name: string) => [...[...name.matchAll(/[:,]/g)].map((m) => name.slice(0, m.index)), name];

const keyOf = (name: string, side: Side) => `${side} ${name}`;

export class Strengths {
  private scores = new Map<string, number[]>();
  private practised = new Map<string, { name: string; side: Side }>();

  constructor(games: PlayedGame[]) {
    const newestFirst = games.filter(counts).sort((a, b) => b.playedAt - a.playedAt);
    for (const game of newestFirst) {
      for (const name of new Set(testOf(game).flatMap(withParents))) {
        const key = keyOf(name, game.side);
        const scores = this.scores.get(key);
        if (scores) scores.push(game.score);
        else this.scores.set(key, [game.score]);
      }
      const name = game.target ?? (game.reached && familyOf(game.reached));
      if (name && known.has(name)) this.practised.set(keyOf(name, game.side), { name, side: game.side });
    }
  }

  of(name: string, side: Side): Strength | null {
    const scores = this.scores.get(keyOf(name, side));
    if (!scores) return null;
    const recent = scores.slice(0, RECENT);
    return { average: recent.reduce((a, b) => a + b, 0) / recent.length, games: scores.length };
  }

  /** The weaker or stronger half of what you've played, at most five, most extreme first. */
  extremes(which: "weakest" | "strongest", side: Side | "random") {
    const ranked = [...this.practised.values()]
      .filter((p) => side === "random" || p.side === side)
      .map((p) => ({ ...p, average: this.of(p.name, p.side)!.average }))
      .sort((a, b) => a.average - b.average);
    if (which === "strongest") ranked.reverse();
    return ranked.slice(0, Math.min(MOST, Math.ceil(ranked.length / 2)));
  }
}
