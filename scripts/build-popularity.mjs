// Builds src/data/popularity.json: how often each move is played from common
// opening positions, counted from the public Lichess game database (CC0).
//
//   curl -r 0-2000000000 https://database.lichess.org/standard/lichess_db_standard_rated_YYYY-MM.pgn.zst \
//     | zstd -dc | node scripts/build-popularity.mjs
//
// A partial download is fine: zstd's "premature end" error only drops the tail.
import { writeFileSync } from "node:fs";
import { Chess } from "chess.js";
import { epdOf } from "./epd.mjs";

const MAX_PLY = 24;
const MIN_RATING = 1600; // average of both players
const EXPAND_AFTER = 8; // only track replies once a line has been seen this often
const MIN_POSITION_GAMES = 100;
const MAX_MOVES = 12;
const MIN_MOVE_GAMES = 5;

const node = () => ({ n: 0, kids: null });
const root = node();
let games = 0;
let seen = 0;
let white = 0;
let black = 0;
let skip = false;

function onLine(line) {
  if (line.startsWith("[")) {
    if (line.startsWith("[Event ")) {
      seen++;
      skip = /bullet/i.test(line);
      white = black = 0;
    } else if (line.startsWith("[WhiteElo ")) white = parseInt(line.slice(11), 10);
    else if (line.startsWith("[BlackElo ")) black = parseInt(line.slice(11), 10);
    else if (line.startsWith("[Variant ") || line.startsWith("[FEN ")) skip = true;
    return;
  }
  if (!line.startsWith("1. ") || skip || !((white + black) / 2 >= MIN_RATING)) return;
  games++;
  const moves = line
    .slice(0, 2500)
    .replace(/\{[^}]*(\}|$)/g, "")
    .split(/\s+/)
    .filter((t) => t && !/^\d+\.+$/.test(t));
  let at = root;
  at.n++;
  for (let ply = 0; ply < Math.min(MAX_PLY, moves.length); ply++) {
    const san = moves[ply].replace(/[?!]+$/, "");
    if (!/^([KQRBN]?[a-h1-8]*x?[a-h][1-8](=[QRBN])?|O-O(-O)?)[+#]?$/.test(san)) break;
    if (at.n < EXPAND_AFTER) break;
    at.kids ??= new Map();
    let next = at.kids.get(san);
    if (!next) at.kids.set(san, (next = node()));
    next.n++;
    at = next;
  }
}

let rest = "";
process.stdin.setEncoding("latin1");
for await (const chunk of process.stdin) {
  const lines = (rest + chunk).split("\n");
  rest = lines.pop();
  for (const line of lines) onLine(line);
}

// Merge move orders that reach the same position.
const positions = new Map();
const chess = new Chess();
(function walk(at) {
  if (!at.kids || at.n < 20) return;
  const epd = epdOf(chess);
  let counts = positions.get(epd);
  if (!counts) positions.set(epd, (counts = new Map()));
  for (const [san, kid] of at.kids) {
    const move = chess.move(san);
    const uci = move.from + move.to + (move.promotion ?? "");
    counts.set(uci, (counts.get(uci) ?? 0) + kid.n);
    walk(kid);
    chess.undo();
  }
})(root);

const out = {};
for (const [epd, counts] of positions) {
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  if (total < MIN_POSITION_GAMES) continue;
  const top = [...counts].filter(([, n]) => n >= MIN_MOVE_GAMES).sort((a, b) => b[1] - a[1]).slice(0, MAX_MOVES);
  out[epd] = top.map(([uci, n]) => `${uci}:${n}`).join(" ");
}
writeFileSync(new URL("../src/data/popularity.json", import.meta.url), JSON.stringify(out));
console.log({ seen, games, positions: Object.keys(out).length });
