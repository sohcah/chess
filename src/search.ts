import { allNames, families, familyOf, variationsOf, type Choice } from "./openings";

export interface Group {
  family: Choice;
  variations: Choice[];
  /** False when only some variations were found, not the opening itself. */
  whole: boolean;
}

/** Lets "grunfeld" find "Grünfeld" and "kings gambit" find "King's Gambit". */
const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .toLowerCase()
    .replace(/defence/g, "defense");
const wordsOf = (text: string) => plain(text).split(/\s+/).filter(Boolean);

const familyTexts = families.map((family) => ({ family, text: plain(family.name) }));
const nameTexts = allNames.map((choice) => ({ choice, text: plain(choice.name) }));
const vocabulary = [...new Set(nameTexts.flatMap(({ text }) => text.split(/\s+/)))];

/** Finds openings by name, keeping variations under the opening they belong to. */
export function search(query: string): Group[] {
  const words = wordsOf(query).map(spellings);
  const matches = (text: string) => words.every((options) => options.some((word) => text.includes(word)));

  const whole = familyTexts
    .filter(({ text }) => matches(text))
    .map(({ family }): Group => ({ family, variations: variationsOf(family.name), whole: true }))
    .sort((a, b) => a.family.name.length - b.family.name.length);

  const found = new Set(whole.map((g) => g.family.name));
  const partial = new Map<string, Choice[]>();
  for (const { choice, text } of nameTexts) {
    const name = familyOf(choice.name);
    if (!found.has(name) && matches(text)) partial.set(name, [...(partial.get(name) ?? []), choice]);
  }
  const rest = families
    .flatMap((family): Group[] => {
      const variations = partial.get(family.name);
      return variations ? [{ family, variations, whole: false }] : [];
    })
    .sort((a, b) => b.variations.length - a.variations.length);
  return [...whole, ...rest];
}

/** The word itself, or if no opening has it, the nearest words that one does. */
function spellings(word: string): string[] {
  if (word.length < 4 || vocabulary.some((v) => v.includes(word))) return [word];
  const near = vocabulary
    // Compared with the start of longer words too, as the word may be half typed.
    .map((v) => ({ v, typos: Math.min(typos(word, v), typos(word, v.slice(0, word.length))) }))
    .filter(({ typos }) => typos <= (word.length < 7 ? 1 : 2));
  const fewest = Math.min(...near.map((n) => n.typos));
  return near.length ? near.filter((n) => n.typos === fewest).map((n) => n.v) : [word];
}

/** Letters added, missed, changed or swapped with a neighbour. */
function typos(a: string, b: string) {
  const rows = [Array.from({ length: b.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      let least = Math.min(rows[i - 1]![j]! + 1, row[j - 1]! + 1, rows[i - 1]![j - 1]! + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) least = Math.min(least, rows[i - 2]![j - 2]! + 1);
      row.push(least);
    }
    rows.push(row);
  }
  return rows[a.length]![b.length]!;
}
