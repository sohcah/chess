import { Chess, type Move } from "chess.js";
import { MATE, type Analyse, type Line } from "./engine";
import { epdOf, openingAt, routeTo, type Route } from "./openings";
import type { CommonMoves } from "./popularity";
import type { Settings } from "./settings";

export interface Feedback {
  tone: "good" | "bad";
  title: string;
  detail?: string;
}

export interface Mistake {
  /** Such as "3. Bc4" or "3... Bc5". */
  move: string;
  answer: string;
}

export interface GameState {
  side: "white" | "black";
  fen: string;
  lastMove: string | null;
  /** Who is ahead, in centipawns: positive for White. Null until first known. */
  evaluation: number | null;
  phase: "opponent" | "you" | "checking" | "over" | "error";
  lives: number;
  score: number;
  history: string[];
  /** Every named opening reached so far, with the number of half-moves it took. */
  reached: { name: string; eco: string; ply: number }[];
  target: { name: string; complete: boolean } | null;
  feedback: Feedback | null;
  mistakes: Mistake[];
  /** The move just taken back. */
  wrongMove: string | null;
  /** The right move, once it has been revealed. */
  answer: string | null;
  canReveal: boolean;
  result: string | null;
}

interface Deps {
  analyse: Analyse;
  commonMoves: CommonMoves;
  random?: () => number;
  /** Pause before the opponent replies, so the move can be followed. */
  pauseMs?: number;
}

/** The opponent never picks a "best" move that is this much worse than the top one. */
const BLUNDER = 150;
/** Centipawns. Scores this near each other swap places between searches, so they count as level. */
const LEVEL = 15;
/** Centipawns behind the best move that is still "really close". */
const CLOSE = 30;
/** How many of the likeliest best moves get a closer look. */
const CONTENDERS = 3;
/** Centipawns. Further behind than this in a quick look, there is no doubt. */
const CLEAR = 100;

export const ENDED = "Game ended";

let games = 0;

export class Game {
  readonly id = ++games;
  state: GameState;
  private chess = new Chess();
  private route: Route | null = null;
  private listeners = new Set<() => void>();
  private disposed = false;
  private retry: (() => Promise<void>) | null = null;
  private random: () => number;
  private lineCount: number;

  constructor(
    private settings: Settings,
    private deps: Deps,
    /** Position -> the opponent's reply there, for playing an earlier game again. */
    private replies: Map<string, string> = new Map(),
  ) {
    this.replies = new Map(replies);
    this.random = deps.random ?? Math.random;
    this.lineCount = Math.max(3, settings.bestCount);
    const side = settings.side === "random" ? (this.random() < 0.5 ? "white" : "black") : settings.side;
    if (settings.openings.length) this.route = routeTo(this.pick(settings.openings));
    this.state = {
      side,
      fen: this.chess.fen(),
      lastMove: null,
      evaluation: null,
      phase: side === "white" ? "you" : "opponent",
      lives: settings.lives,
      score: 0,
      history: [],
      reached: [],
      target: this.route && { name: this.route.name, complete: false },
      feedback: null,
      mistakes: [],
      wrongMove: null,
      answer: null,
      canReveal: false,
      result: null,
    };
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  getState = () => this.state;

  /** What a rematch needs: everything the opponent has played so far. */
  getReplies = (): ReadonlyMap<string, string> => this.replies;

  /** Stops with lives left. */
  end = () => {
    if (this.state.phase === "over") return;
    this.update({ phase: "over", result: ENDED, fen: this.chess.fen(), lastMove: this.lastMove(), wrongMove: null, canReveal: false });
    // Anything Stockfish is still working on is ignored.
    this.dispose();
  };

  start = () => this.guard(() => this.nextTurn());
  dispose = () => void (this.disposed = true);

  /** Try again after the engine failed. */
  resume = async () => {
    const { retry } = this;
    if (this.state.phase === "error" && retry) await this.guard(retry);
  };

  /** Plays the user's move. A wrong one costs a life and is taken back. */
  play = async (uci: string) => {
    if (this.state.phase !== "you") return;
    const before = this.chess.fen();
    const move = this.chess.move(toMove(uci));
    const after = this.chess.fen();
    this.chess.undo();
    this.update({ phase: "checking", fen: after, lastMove: move.lan, feedback: null, wrongMove: null });

    await this.guard(async () => {
      this.update({ phase: "checking", fen: after, lastMove: move.lan });
      const verdict = await this.judge(before, move);
      if (this.disposed) return;
      if (verdict.right) {
        // A move that had to be shown doesn't score.
        this.update({ score: this.state.score + (this.state.answer ? 0 : 1), feedback: verdict.feedback });
        this.commit(uci);
        if (verdict.score !== undefined) this.evaluate(verdict.score, move.color);
        // Guarded on its own, so retrying a failed reply can't replay this move.
        await this.guard(() => this.nextTurn());
      } else {
        this.lose(move, verdict.feedback, verdict.answer);
      }
    });
  };

  /** Shows the right move for the current position. */
  reveal = () => {
    if (this.state.canReveal) this.update({ answer: this.pendingAnswer, canReveal: false, wrongMove: null });
  };
  private pendingAnswer: string | null = null;

  private async judge(before: string, move: Move) {
    const onCourse = this.route?.moves.get(epdOf(before));
    if (this.route && onCourse && !this.state.target?.complete) {
      const answer = this.commonest(before, [...onCourse]);
      if (onCourse.has(move.lan)) {
        return { right: true, answer, score: undefined, feedback: { tone: "good", title: `${move.san} is right` } as Feedback };
      }
      return {
        right: false,
        answer,
        score: undefined,
        feedback: {
          tone: "bad",
          title: `Not ${move.san}`,
          detail: `That isn’t on the way to your opening, ${this.route.name}.`,
        } as Feedback,
      };
    }

    const { quick, lines } = await this.lookClosely(before);
    const best = lines[0]!;
    const { score, loss } = await this.compare(before, move.lan, quick, lines);
    const verdict = (right: boolean, title: string, detail?: string) => ({
      right,
      answer: best.uci,
      score,
      feedback: { tone: right ? "good" : "bad", title, detail } as Feedback,
    });
    if (move.lan === best.uci) return verdict(true, `${move.san} is the best move`);
    const bestSan = sanOf(before, best.uci);
    const isSecond = move.lan === lines[1]?.uci;
    if (loss <= LEVEL) {
      const detail = isSecond ? `It’s Stockfish’s second choice, but level with ${bestSan}.` : `It’s level with ${bestSan}.`;
      return verdict(true, `${move.san} is right`, detail);
    }
    if (loss > CLOSE) {
      const detail = describeLoss(best.score, loss);
      return verdict(false, `Not ${move.san}`, isSecond ? `It’s the second-best move, but not close. ${detail}` : detail);
    }
    return this.settings.generous
      ? verdict(true, "Really close!", `${move.san} is ${isSecond ? "the second-best move, just behind" : "nearly as good as the best move,"} ${bestSan}.`)
      : verdict(false, `Not ${move.san}, but really close`, isSecond ? "It’s the second-best move." : "It’s nearly as good as the best move.");
  }

  /**
   * A quick look at many moves is too rough to say which of several good ones is
   * best, let alone take a life over it, so the leaders are compared on their own.
   */
  private async lookClosely(fen: string) {
    const quick = await this.deps.analyse(fen, this.lineCount);
    if (!quick.length) throw new Error("Stockfish returned no moves");
    const leaders = quick.slice(0, CONTENDERS).map((l) => l.uci);
    return { quick, lines: await this.deps.analyse(fen, leaders.length, leaders) };
  }

  /** How far a move is behind the best one. */
  private async compare(fen: string, uci: string, quick: Line[], lines: Line[]) {
    const best = lines[0]!;
    const known = lines.find((l) => l.uci === uci);
    if (known) return { score: known.score, loss: best.score - known.score };
    const rough = quick.find((l) => l.uci === uci);
    if (rough && quick[0]!.score - rough.score > CLEAR) return { score: rough.score, loss: quick[0]!.score - rough.score };
    const pair = await this.deps.analyse(fen, 2, [best.uci, uci]);
    const scoreOf = (move: string) => pair.find((l) => l.uci === move)?.score;
    const score = scoreOf(uci);
    const bestScore = scoreOf(best.uci);
    if (score === undefined || bestScore === undefined) throw new Error("Stockfish didn’t compare both moves");
    return { score, loss: Math.max(0, bestScore - score) };
  }

  private lose(move: Move, feedback: Feedback, answer: string) {
    const lives = this.state.lives - 1;
    const number = `${this.chess.moveNumber()}.${move.color === "b" ? ".." : ""}`;
    this.pendingAnswer = answer;
    this.update({
      lives,
      feedback,
      fen: this.chess.fen(),
      lastMove: this.lastMove(),
      wrongMove: move.lan,
      mistakes: [...this.state.mistakes, { move: `${number} ${move.san}`, answer: sanOf(this.chess.fen(), answer) }],
      canReveal: lives > 0 && !this.state.answer,
      phase: "you",
    });
    if (lives <= 0) {
      this.update({ phase: "over", result: "Out of lives", answer });
    }
  }

  /** Hands over to whoever moves next, or ends the game. */
  private async nextTurn() {
    if (this.chess.isGameOver()) {
      const yourTurn = this.chess.turn() === this.state.side[0];
      const result = !this.chess.isCheckmate() ? "Draw" : yourTurn ? "Checkmate: you lost" : "Checkmate: you won";
      // The side to move has been checkmated, if anyone has.
      this.evaluate(this.chess.isCheckmate() ? -MATE : 0, this.chess.turn());
      this.update({ phase: "over", result });
      return;
    }
    if (this.chess.turn() !== this.state.side[0]) {
      this.update({ phase: "opponent" });
      const pause = new Promise((resolve) => setTimeout(resolve, this.deps.pauseMs ?? 0));
      const [uci] = await Promise.all([this.chooseReply(), pause]);
      if (this.disposed) return;
      this.commit(uci);
      await this.nextTurn();
      return;
    }
    this.pendingAnswer = null;
    this.update({ phase: "you", canReveal: false });
    this.think();
  }

  private thinking = false;

  /**
   * Analyses the position while the user thinks, for the evaluation bar and so
   * checking their move is quick. Positions passed in the meantime are skipped,
   * so fast play can't build up a queue.
   */
  private think() {
    if (this.thinking || this.disposed) return;
    this.thinking = true;
    const fen = this.chess.fen();
    const turn = this.chess.turn();
    const show = ([best]: Line[]) => {
      if (best && this.chess.fen() === fen && this.state.phase !== "over") this.evaluate(best.score, turn);
    };
    // On the way to a chosen opening, Stockfish doesn't do the marking.
    const marking = !this.route?.moves.has(epdOf(fen)) || this.state.target?.complete;
    this.deps
      .analyse(fen, this.lineCount)
      .then(async (lines) => {
        show(lines);
        if (marking && this.chess.fen() === fen) show((await this.lookClosely(fen)).lines);
      })
      // The bar is optional; checking a move reports engine trouble itself.
      .catch(() => {})
      .finally(() => {
        this.thinking = false;
        if (this.chess.fen() !== fen && this.state.phase === "you") this.think();
      });
  }

  private evaluate(score: number, side: "w" | "b") {
    this.update({ evaluation: side === "w" ? score : -score });
  }

  private async chooseReply(): Promise<string> {
    const fen = this.chess.fen();
    const before = this.replies.get(epdOf(fen));
    if (before) return before;
    const common = this.deps.commonMoves(fen);
    const onCourse = this.route?.moves.get(epdOf(fen));
    if (onCourse && !this.state.target?.complete) {
      const known = common.filter((m) => onCourse.has(m.uci));
      return known.length ? this.pickWeighted(known) : this.pick([...onCourse]);
    }

    const { opponent, bestCount, commonCount } = this.settings;
    const useCommon = opponent === "common" || (opponent === "mixed" && this.random() < 0.5);
    if (useCommon && common.length) return this.pickWeighted(common.slice(0, commonCount));

    // Also the fallback once a position is too rare to have common moves.
    const lines = await this.deps.analyse(fen, this.lineCount);
    const best = lines[0];
    if (!best) throw new Error("Stockfish returned no moves");
    return this.pick(lines.slice(0, bestCount).filter((l) => best.score - l.score <= BLUNDER)).uci;
  }

  private commit(uci: string) {
    if (this.chess.turn() !== this.state.side[0]) this.replies.set(epdOf(this.chess.fen()), uci);
    const move = this.chess.move(toMove(uci));
    const fen = this.chess.fen();
    const history = [...this.state.history, move.san];
    const named = openingAt(fen);
    const isNew = named && named.name !== this.state.reached.at(-1)?.name;
    const { target } = this.state;
    this.update({
      fen,
      history,
      lastMove: move.lan,
      wrongMove: null,
      answer: null,
      canReveal: false,
      reached: isNew
        ? [...this.state.reached, { name: named.name, eco: named.eco, ply: history.length }]
        : this.state.reached,
      target: target && { ...target, complete: target.complete || !!this.route?.goals.has(epdOf(fen)) },
    });
  }

  private commonest(fen: string, moves: string[]) {
    return this.deps.commonMoves(fen).find((m) => moves.includes(m.uci))?.uci ?? moves[0]!;
  }

  private pick<T>(items: T[]): T {
    return items[Math.floor(this.random() * items.length)]!;
  }

  private pickWeighted(moves: { uci: string; games: number }[]) {
    let roll = this.random() * moves.reduce((sum, m) => sum + m.games, 0);
    for (const move of moves) if ((roll -= move.games) < 0) return move.uci;
    return moves[0]!.uci;
  }

  private lastMove() {
    return this.chess.history({ verbose: true }).at(-1)?.lan ?? null;
  }

  private async guard(step: () => Promise<void>) {
    try {
      await step();
    } catch (error) {
      console.error(error);
      this.retry = step;
      this.update({ phase: "error" });
    }
  }

  private update(changes: Partial<GameState>) {
    if (this.disposed) return;
    this.state = { ...this.state, ...changes };
    for (const listener of this.listeners) listener();
  }
}

/** The opponent's side of a game that was kept as a list of moves. */
export function repliesIn(moves: string, side: "white" | "black") {
  const chess = new Chess();
  const replies = new Map<string, string>();
  for (const san of moves.split(" ").filter(Boolean)) {
    const before = chess.fen();
    const theirs = chess.turn() !== side[0];
    const move = chess.move(san);
    if (theirs) replies.set(epdOf(before), move.lan);
  }
  return replies;
}

const toMove = (uci: string) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

const sanOf = (fen: string, uci: string) => new Chess(fen).move(toMove(uci)).san;

function describeLoss(best: number, loss: number) {
  if (loss > 5000) return best > 5000 ? "There’s a forced checkmate you’d be missing." : "That allows a forced checkmate.";
  const pawns = loss / 100;
  return `Stockfish says that’s ${pawns.toFixed(1)} ${pawns.toFixed(1) === "1.0" ? "pawn" : "pawns"} worse than the best move.`;
}
