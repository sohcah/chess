import { Chess } from "chess.js";
import data from "./data/openings.json";

export interface Opening {
  eco: string;
  name: string;
  pgn: string;
  epd: string;
}

export const openings: Opening[] = data;

/** Position without move counters, so different move orders compare equal. */
export const epdOf = (fen: string) => fen.split(" ").slice(0, 4).join(" ");

const byEpd = new Map(openings.map((o) => [o.epd, o]));
export const openingAt = (fen: string) => byEpd.get(epdOf(fen));

/** "Sicilian Defense" covers "Sicilian Defense: Najdorf Variation" and everything below it. */
export const covers = (choice: string, name: string) =>
  name === choice || name.startsWith(`${choice}:`) || name.startsWith(`${choice},`);

export const familyOf = (name: string) => name.split(":")[0]!;
const variationOf = (name: string) => name.split(",")[0]!;

export interface Choice {
  name: string;
  /** Shortest move order that reaches it. */
  pgn: string;
}

function distinct(nameOf: (o: Opening) => string): Choice[] {
  const shortest = new Map<string, string>();
  for (const o of openings) {
    const name = nameOf(o);
    const known = shortest.get(name);
    if (known === undefined || o.pgn.length < known.length) shortest.set(name, o.pgn);
  }
  return [...shortest].map(([name, pgn]) => ({ name, pgn })).sort((a, b) => a.name.localeCompare(b.name));
}

export const families = distinct((o) => familyOf(o.name));
const variations = distinct((o) => (o.name.includes(":") ? variationOf(o.name) : o.name));
const fullNames = distinct((o) => o.name);
const isFullName = new Set(fullNames.map((c) => c.name));
/** Some variations only appear in the data as the start of longer names. */
export const allNames = [...fullNames, ...variations.filter((v) => !isFullName.has(v.name))].sort((a, b) =>
  a.name.localeCompare(b.name),
);
export const variationsOf = (family: string) =>
  variations.filter((v) => v.name !== family && familyOf(v.name) === family);

/** The moves that lead towards an opening, and the positions that complete it. */
export interface Route {
  name: string;
  goals: Set<string>;
  /** Position -> moves (UCI) that stay on course for the opening. */
  moves: Map<string, Set<string>>;
}

const routes = new Map<string, Route>();

// Openings share most of their early moves, so each distinct sequence is played once.
const START = new Chess().fen();
const steps = new Map<string, { before: string; after: string; lan: string }>();

function stepsOf(pgn: string) {
  let sequence = "";
  let fen = START;
  return pgn
    .split(" ")
    .filter((token) => !token.endsWith("."))
    .map((san) => {
      sequence += ` ${san}`;
      let step = steps.get(sequence);
      if (!step) {
        const move = new Chess(fen).move(san);
        steps.set(sequence, (step = { before: fen, after: move.after, lan: move.lan }));
      }
      fen = step.after;
      return step;
    });
}

export function routeTo(name: string): Route {
  const known = routes.get(name);
  if (known) return known;
  const route: Route = { name, goals: new Set(), moves: new Map() };
  for (const line of openings) {
    if (!covers(name, line.name)) continue;
    route.goals.add(line.epd);
    for (const move of stepsOf(line.pgn)) {
      const from = epdOf(move.before);
      let next = route.moves.get(from);
      if (!next) route.moves.set(from, (next = new Set()));
      next.add(move.lan);
    }
  }
  if (!route.goals.size) throw new Error(`Unknown opening: ${name}`);
  routes.set(name, route);
  return route;
}
