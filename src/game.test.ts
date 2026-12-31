import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";
import { parseInfo, type Analyse } from "./engine";
import { Game } from "./game";
import { families, openings, routeTo, variationsOf } from "./openings";
import type { CommonMoves } from "./popularity";
import { defaults, type Settings } from "./settings";

const uci = (fen: string, san: string) => new Chess(fen).move(san).lan;

/** An engine that rates every move 0 except the ones given, by SAN. */
const engine =
  (scores: Record<string, number> = {}): Analyse =>
  async (fen, count) =>
    new Chess(fen)
      .moves({ verbose: true })
      .map((m) => ({ uci: m.lan, score: scores[m.san] ?? 0 }))
      .sort((a, b) => b.score - a.score)
      .slice(0, count);

function setup(settings: Partial<Settings>, analyse = engine(), commonMoves: CommonMoves = () => [], random = () => 0) {
  const game = new Game({ ...defaults, ...settings }, { analyse, commonMoves, random });
  const play = (san: string) => game.play(uci(game.state.fen, san));
  return { game, play };
}

describe("lives", () => {
  // f3 isn't in the engine's top list, so it is scored by searching the reply.
  const punishF3: Analyse = async (fen, count) => {
    if (fen.includes("/5P2/PPPPP1PP/")) return [{ uci: "e7e5", score: 200 }];
    return engine({ e4: 30, d4: 25, Nf3: 20 })(fen, count);
  };

  it("takes a wrong move back and lets you try again", async () => {
    const { game, play } = setup({}, punishF3);
    await game.start();
    const start = game.state.fen;
    await play("f3");
    expect(game.state).toMatchObject({ lives: 2, phase: "you", fen: start, wrongMove: "f2f3", canReveal: true });
    await play("e4");
    expect(game.state).toMatchObject({ lives: 2, score: 1, phase: "you" });
    expect(game.state.history).toHaveLength(2);
  });

  it("ends when all lives go on the same move", async () => {
    const { game, play } = setup({ lives: 3 }, punishF3);
    await game.start();
    for (let i = 0; i < 3; i++) await play("f3");
    expect(game.state).toMatchObject({ lives: 0, phase: "over", answer: "e2e4", history: [] });
    expect(game.state.mistakes).toEqual(Array(3).fill({ move: "1. f3", answer: "e4" }));
    await play("e4");
    expect(game.state.history).toEqual([]);
  });

  it("doesn't score a move that was shown", async () => {
    const { game, play } = setup({}, punishF3);
    await game.start();
    await play("f3");
    game.reveal();
    expect(game.state.answer).toBe("e2e4");
    await play("e4");
    expect(game.state.score).toBe(0);
  });

  it("accepts a close second only in generous mode, and says so either way", async () => {
    const scores = engine({ e4: 60, d4: 35, c4: 20, Nf3: 52 });
    const attempt = async (generous: boolean, san: string) => {
      const { game, play } = setup({ generous, bestCount: 10 }, scores);
      await game.start();
      await play(san);
      return { lives: game.state.lives, text: `${game.state.feedback?.title} ${game.state.feedback?.detail}` };
    };
    expect(await attempt(true, "d4")).toEqual({ lives: 3, text: "Really close! d4 is a very close second to e4." });
    const exact = await attempt(false, "d4");
    expect(exact.lives).toBe(2);
    expect(exact.text).toContain("really close");
    expect((await attempt(true, "c4")).lives).toBe(2);
    expect((await attempt(false, "Nf3")).lives).toBe(3);
  });
});

describe("practising an opening", () => {
  it("steers the opponent, rejects moves off course and spots completion", async () => {
    const { game, play } = setup({ openings: ["Ruy Lopez: Berlin Defense"] });
    await game.start();
    await play("d4");
    expect(game.state).toMatchObject({ lives: 2, history: [] });
    await play("e4");
    expect(game.state.history).toEqual(["e4", "e5"]);
    await play("Nf3");
    await play("Bb5");
    expect(game.state.history).toEqual(["e4", "e5", "Nf3", "Nc6", "Bb5", "Nf6"]);
    expect(game.state.target).toEqual({ name: "Ruy Lopez: Berlin Defense", complete: true });
    expect(game.state.reached.at(-1)?.name).toBe("Ruy Lopez: Berlin Defense");
  });

  it("has a route to every opening on the menu", () => {
    for (const { name } of families) {
      expect(routeTo(name).moves.size).toBeGreaterThan(0);
      for (const v of variationsOf(name)) expect(routeTo(v.name).goals.size).toBeGreaterThan(0);
    }
    expect(openings.length).toBeGreaterThan(3000);
  });
});

describe("opponent", () => {
  const common: CommonMoves = (fen) =>
    fen.startsWith("rnbqkbnr/pppppppp/8/8/8/8/")
      ? [
          { uci: "e2e4", games: 60 },
          { uci: "d2d4", games: 30 },
          { uci: "a2a3", games: 10 },
        ]
      : [];
  const opening = async (settings: Partial<Settings>, random: number, scores = {}) => {
    const { game } = setup({ side: "black", ...settings }, engine(scores), common, () => random);
    await game.start();
    return game.state.history[0];
  };

  it("picks among the commonest moves, by popularity", async () => {
    expect(await opening({ opponent: "common" }, 0.5)).toBe("e4");
    expect(await opening({ opponent: "common" }, 0.95)).toBe("a3");
    expect(await opening({ opponent: "common", commonCount: 2 }, 0.95)).toBe("d4");
  });

  it("picks among the best moves, but never a blunder", async () => {
    const scores = { c4: 300, Nf3: 290 };
    expect(await opening({ opponent: "best" }, 0, scores)).toBe("c4");
    expect(await opening({ opponent: "best" }, 0.99, scores)).toBe("Nf3");
  });
});

it("offers a retry when the engine fails", async () => {
  let broken = true;
  const flaky: Analyse = (fen, count) => (broken ? Promise.reject(new Error("offline")) : engine()(fen, count));
  const { game, play } = setup({}, flaky);
  await game.start();
  await play("e4");
  expect(game.state.phase).toBe("error");
  broken = false;
  await game.resume();
  expect(game.state).toMatchObject({ phase: "you", lives: 3, score: 1 });
  expect(game.state.history).toHaveLength(2);
});

it("retries only the opponent's reply when that is what failed", async () => {
  let broken = true;
  const flaky: Analyse = (fen, count) =>
    broken && fen.includes(" b ") ? Promise.reject(new Error("offline")) : engine()(fen, count);
  const { game, play } = setup({ bestCount: 10 }, flaky);
  await game.start();
  await play("a3");
  expect(game.state).toMatchObject({ phase: "error", history: ["a3"], score: 1 });
  broken = false;
  await game.resume();
  expect(game.state).toMatchObject({ phase: "you", score: 1 });
  expect(game.state.history).toHaveLength(2);
});

it("reads engine output", () => {
  expect(parseInfo("info depth 16 seldepth 21 multipv 2 score cp -35 nodes 9 nps 7 time 1 pv b1c3 b8c6")).toEqual({
    rank: 2,
    line: { uci: "b1c3", score: -35 },
  });
  expect(parseInfo("info depth 9 multipv 1 score mate -2 nodes 1 pv a1a2")?.line.score).toBe(-99998);
  expect(parseInfo("info depth 9 multipv 1 score cp 5 lowerbound nodes 1 pv a1a2")).toBeNull();
});
