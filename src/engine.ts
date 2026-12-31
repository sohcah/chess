export interface Line {
  uci: string;
  /** Centipawns from the point of view of the side to move. */
  score: number;
}

/** Returns the best moves for a position, best first. */
export type Analyse = (fen: string, count: number) => Promise<Line[]>;

const DEPTH = 16;
const MAX_MS = 1500;
/** Scores near this mean checkmate in (MATE - score) moves. */
export const MATE = 100_000;

/** Reads one UCI "info" line, or returns null when it carries no exact score. */
export function parseInfo(text: string): { rank: number; line: Line } | null {
  if (/ (lower|upper)bound /.test(text)) return null;
  const m = / multipv (\d+) score (cp|mate) (-?\d+) .*? pv (\S+)/.exec(text);
  if (!m) return null;
  const value = Number(m[3]);
  const score = m[2] === "cp" ? value : value > 0 ? MATE - value : -MATE - value;
  return { rank: Number(m[1]), line: { uci: m[4]!, score } };
}

/** Runs Stockfish in a web worker, one search at a time. */
export function createEngine(url: string): Analyse {
  const cache = new Map<string, Promise<Line[]>>();
  let queue: Promise<unknown> = Promise.resolve();
  let worker: Worker | undefined;

  const search = (fen: string, count: number) =>
    new Promise<Line[]>((resolve, reject) => {
      if (!worker) {
        worker = new Worker(url);
        worker.postMessage("uci");
      }
      const active = worker;
      const lines: Line[] = [];
      active.onerror = () => {
        active.terminate();
        worker = undefined;
        reject(new Error("Stockfish could not be loaded"));
      };
      active.onmessage = ({ data }: MessageEvent<unknown>) => {
        if (typeof data !== "string") return;
        const info = parseInfo(data);
        if (info) lines[info.rank - 1] = info.line;
        else if (data.startsWith("bestmove")) resolve(lines.filter(Boolean).sort((a, b) => b.score - a.score));
      };
      active.postMessage(`setoption name MultiPV value ${count}`);
      active.postMessage(`position fen ${fen}`);
      active.postMessage(`go depth ${DEPTH} movetime ${MAX_MS}`);
    });

  return (fen, count) => {
    const key = `${count} ${fen}`;
    let result = cache.get(key);
    if (!result) {
      result = queue.then(() => search(fen, count));
      cache.set(key, result);
      queue = result.catch(() => cache.delete(key));
    }
    return result;
  };
}
