import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";
import { Finished, MATE, parseInfo, type Analyse } from "./engine";
import { labelFor, whiteShare } from "./EvaluationBar";
import { ENDED, Game, repliesIn } from "./game";
import { families, openings, routeTo, variationsOf } from "./openings";
import type { CommonMoves } from "./popularity";
import { defaults, type Settings } from "./settings";

const uci = (fen: string, san: string) => new Chess(fen).move(san).lan;

/** An engine that rates every move 0 except the ones given, by SAN. */
const engine =
  (scores: Record<string, number> = {}): Analyse =>
  async (fen, count, only) =>
    new Chess(fen)
      .moves({ verbose: true })
      .filter((m) => !only || only.includes(m.lan))
      .map((m) => ({ uci: m.lan, score: scores[m.san] ?? 0 }))
      .sort((a, b) => b.score - a.score)
      .slice(0, count);

function setup(settings: Partial<Settings>, analyse = engine(), commonMoves: CommonMoves = () => [], random = () => 0) {
  const game = new Game({ ...defaults, ...settings }, { analyse, commonMoves, random });
  const play = (san: string) => game.play(uci(game.state.fen, san));
  return { game, play };
}

describe("lives", () => {
  // f3 isn't in the engine's top list, so it has to be compared with the best move.
  const punishF3 = engine({ e4: 30, d4: 25, Nf3: 20, f3: -200 });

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

  it("only calls a move second best when it is", async () => {
    const feedback = async (scores: Record<string, number>, san: string, generous = true) => {
      const { game, play } = setup({ generous, bestCount: 10 }, engine(scores));
      await game.start();
      await play(san);
      return game.state.feedback;
    };
    const close = { e4: 60, d4: 40, c4: 35 };
    expect((await feedback(close, "d4"))?.detail).toBe("d4 is the second-best move, just behind e4.");
    expect((await feedback(close, "c4"))?.detail).toBe("c4 is nearly as good as the best move, e4.");
    expect((await feedback(close, "d4", false))?.detail).toBe("It’s the second-best move.");
    expect((await feedback({ e4: 200, d4: 100 }, "d4"))?.detail).toBe(
      "It’s the second-best move, but not close. Stockfish says that’s 1.0 pawn worse than the best move.",
    );
  });

  it("accepts a nearly best move only in generous mode, and says so either way", async () => {
    const scores = engine({ e4: 60, d4: 35, c4: 20, Nf3: 52 });
    const attempt = async (generous: boolean, san: string) => {
      const { game, play } = setup({ generous, bestCount: 10 }, scores);
      await game.start();
      await play(san);
      return { lives: game.state.lives, text: `${game.state.feedback?.title} ${game.state.feedback?.detail}` };
    };
    expect(await attempt(true, "d4")).toEqual({ lives: 3, text: "Really close! d4 is nearly as good as the best move, e4." });
    // Nf3 is within the level margin of e4 here, and ranks second.
    expect((await attempt(true, "Nf3")).text).toBe("Nf3 is right It’s Stockfish’s second choice, but level with e4.");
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
    // Plays through thousands of lines, which is slow on a busy computer.
  }, 30_000);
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
  const flaky: Analyse = (...args) => (broken ? Promise.reject(new Error("offline")) : engine()(...args));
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
  const flaky: Analyse = (...args) =>
    broken && args[0].includes(" b ") ? Promise.reject(new Error("offline")) : engine()(...args);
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
    depth: 16,
    rank: 2,
    line: { uci: "b1c3", score: -35 },
  });
  expect(parseInfo("info depth 9 multipv 1 score mate -2 nodes 1 pv a1a2")?.line.score).toBe(-99998);
  expect(parseInfo("info depth 9 multipv 1 score cp 5 lowerbound nodes 1 pv a1a2")).toBeNull();
});

it("ignores a depth Stockfish didn't finish", () => {
  const finished = new Finished(3);
  const add = (depth: number, rank: number, uci: string, score: number) => finished.add({ depth, rank, line: { uci, score } });
  add(13, 1, "f1b5", 25);
  add(13, 2, "d2d4", 24);
  add(13, 3, "f1c4", 20);
  // Time runs out after the first move at depth 14, and the rest are repeats, one place down.
  add(14, 1, "d2d4", 27);
  add(13, 2, "d2d4", 24);
  add(13, 3, "f1c4", 20);
  expect(finished.lines.map((l) => l.uci)).toEqual(["f1b5", "d2d4", "f1c4"]);
});

it("doesn't take a life when a closer look says the move is as good", async () => {
  const quick = { d4: 40, Nf3: 12 };
  const closer = { d4: 27, Nf3: 28 };
  const analyse: Analyse = (fen, count, only) => engine(only ? closer : quick)(fen, count, only);
  const { game, play } = setup({ generous: false }, analyse);
  await game.start();
  await play("Nf3");
  expect(game.state).toMatchObject({ lives: 3, score: 1 });
});

describe("evaluation bar", () => {
  const settle = () => new Promise((resolve) => setTimeout(resolve));

  it("scores from White's side, whichever colour is to move", async () => {
    const ahead: Analyse = async (fen, count) => (await engine()(fen, count)).map((l) => ({ ...l, score: 80 }));
    const white = setup({ side: "white" }, ahead).game;
    await white.start();
    await settle();
    expect(white.state.evaluation).toBe(80);
    const black = setup({ side: "black" }, ahead).game;
    await black.start();
    await settle();
    expect(black.state.evaluation).toBe(-80);
  });

  it("works while heading for a chosen opening", async () => {
    const { game, play } = setup({ openings: ["Ruy Lopez"] }, engine({ Nf3: 40 }));
    await game.start();
    await play("e4");
    await settle();
    expect(game.state.evaluation).toBe(40);
  });

  it("labels and sizes the bar", () => {
    expect([0, 34, -120, MATE - 3, MATE, -MATE].map(labelFor)).toEqual(["0.0", "+0.3", "−1.2", "M3", "1-0", "0-1"]);
    expect(whiteShare(0)).toBe(50);
    expect(whiteShare(200)).toBeGreaterThan(60);
    expect(whiteShare(-MATE)).toBe(0);
  });
});

describe("playing a game again", () => {
  it("repeats the opponent's moves, then carries on as normal", async () => {
    // The first reply an engine would give is alphabetical, so 1... c5 and 2... Nc6 have to come from the record.
    const deps = { analyse: engine(), commonMoves: () => [], random: () => 0 };
    const game = new Game(defaults, deps, repliesIn("e4 c5 Nf3 Nc6", "white"));
    await game.start();
    await game.play("e2e4");
    await game.play("g1f3");
    await game.play("f1b5");
    expect(game.state.history.slice(0, 5)).toEqual(["e4", "c5", "Nf3", "Nc6", "Bb5"]);
    expect(game.state.history).toHaveLength(6);
    expect(game.getReplies().size).toBe(3);
  });

  it("starts with the opponent's move when you had Black", async () => {
    const deps = { analyse: engine(), commonMoves: () => [], random: () => 0 };
    const game = new Game({ ...defaults, side: "black" }, deps, repliesIn("d4 d5 c4", "black"));
    await game.start();
    await game.play("d7d5");
    expect(game.state.history).toEqual(["d4", "d5", "c4"]);
  });
});

it("can be ended with lives left, and ignores a move still being checked", async () => {
  let answer = () => {};
  const slow: Analyse = (fen, count) => new Promise((resolve) => (answer = () => resolve(engine()(fen, count))));
  const { game } = setup({}, slow);
  await game.start();
  const checking = game.play("e2e4");
  await Promise.resolve();
  game.end();
  answer();
  await Promise.race([checking, new Promise((r) => setTimeout(r, 20))]);
  expect(game.state).toMatchObject({ phase: "over", result: ENDED, lives: 3, score: 0, history: [] });
});
