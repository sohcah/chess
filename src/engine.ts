import { Chess } from "chess.js";

export interface Line {
  uci: string;
  /** Centipawns from the point of view of the side to move. */
  score: number;
}

/**
 * Returns the best moves for a position, best first. Given some moves, it looks
 * harder and at those alone, so their scores can be compared closely.
 */
export type Analyse = (fen: string, count: number, only?: string[]) => Promise<Line[]>;

const QUICK = "depth 16 movetime 1500";
const HARD = "depth 20 movetime 2500";
/** Scores near this mean checkmate in (MATE - score) moves. */
export const MATE = 100_000;

/** Reads one UCI "info" line, or returns null when it carries no exact score. */
export function parseInfo(text: string): { depth: number; rank: number; line: Line } | null {
  if (/ (lower|upper)bound /.test(text)) return null;
  const m = / depth (\d+) .*?multipv (\d+) score (cp|mate) (-?\d+) .*? pv (\S+)/.exec(text);
  if (!m) return null;
  const value = Number(m[4]);
  const score = m[3] === "cp" ? value : value > 0 ? MATE - value : -MATE - value;
  return { depth: Number(m[1]), rank: Number(m[2]), line: { uci: m[5]!, score } };
}

/**
 * Keeps the deepest list Stockfish finished. When time runs out part-way through
 * a depth it reports a mixture of that one and the last, in which a move can
 * appear twice and another go missing.
 */
export class Finished {
  lines: Line[] = [];
  private depth = 0;
  private current: Line[] = [];

  constructor(private count: number) {}

  add({ depth, rank, line }: { depth: number; rank: number; line: Line }) {
    if (depth < this.depth) return;
    if (depth > this.depth) this.current = [];
    this.depth = depth;
    this.current[rank - 1] = line;
    // Until a depth is finished, some is better than none.
    const found = this.current.filter(Boolean);
    if (found.length === this.count || found.length > this.lines.length) this.lines = found;
  }
}

/** Runs Stockfish in a web worker, one search at a time. */
export function createEngine(url: string): Analyse {
  const cache = new Map<string, Promise<Line[]>>();
  let queue: Promise<unknown> = Promise.resolve();
  let worker: Worker | undefined;

  const search = (fen: string, count: number, only?: string[]) =>
    new Promise<Line[]>((resolve, reject) => {
      if (!worker) {
        worker = new Worker(url);
        worker.postMessage("uci");
      }
      const active = worker;
      const finished = new Finished(Math.min(count, only?.length ?? new Chess(fen).moves().length));
      active.onerror = () => {
        active.terminate();
        worker = undefined;
        reject(new Error("Stockfish could not be loaded"));
      };
      active.onmessage = ({ data }: MessageEvent<unknown>) => {
        if (typeof data !== "string") return;
        const info = parseInfo(data);
        if (info) finished.add(info);
        else if (data.startsWith("bestmove")) resolve([...finished.lines].sort((a, b) => b.score - a.score));
      };
      active.postMessage(`setoption name MultiPV value ${count}`);
      active.postMessage(`position fen ${fen}`);
      active.postMessage(only ? `go ${HARD} searchmoves ${only.join(" ")}` : `go ${QUICK}`);
    });

  return (fen, count, only) => {
    const key = `${count} ${fen} ${only?.join(" ") ?? ""}`;
    let result = cache.get(key);
    if (!result) {
      result = queue.then(() => search(fen, count, only));
      cache.set(key, result);
      queue = result.catch(() => cache.delete(key));
    }
    return result;
  };
}
