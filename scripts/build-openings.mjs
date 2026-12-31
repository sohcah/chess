// Builds src/data/openings.json from lichess-org/chess-openings (CC0).
import { writeFileSync } from "node:fs";
import { Chess } from "chess.js";
import { epdOf } from "./epd.mjs";

const openings = [];
for (const volume of "abcde") {
  const url = `https://raw.githubusercontent.com/lichess-org/chess-openings/master/${volume}.tsv`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  for (const line of (await res.text()).trim().split("\n").slice(1)) {
    const [eco, name, pgn] = line.split("\t");
    const chess = new Chess();
    chess.loadPgn(pgn);
    openings.push({ eco, name, pgn, epd: epdOf(chess) });
  }
}
writeFileSync(new URL("../src/data/openings.json", import.meta.url), JSON.stringify(openings));
console.log(`${openings.length} openings`);
