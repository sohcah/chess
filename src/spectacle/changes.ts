/** Square -> piece letter, as in FEN: upper case is White. */
export type Placement = Map<string, string>;

export function placementOf(fen: string): Placement {
  const placement: Placement = new Map();
  fen
    .split(" ")[0]!
    .split("/")
    .forEach((row, r) => {
      let file = 0;
      for (const ch of row) {
        if (/\d/.test(ch)) file += Number(ch);
        else placement.set("abcdefgh"[file++]! + (8 - r), ch);
      }
    });
  return placement;
}

export interface Changes {
  moved: { from: string; to: string }[];
  /** Pieces that go. When `takenOn` is set, they go as a piece lands there. */
  gone: { square: string; takenOn?: string }[];
  added: { square: string; piece: string }[];
}

const distance = (a: string, b: string) =>
  Math.abs(a.charCodeAt(0) - b.charCodeAt(0)) + Math.abs(Number(a[1]) - Number(b[1]));

/** Works out which pieces travelled between two positions, so they can be animated. */
export function changesBetween(before: Placement, after: Placement): Changes {
  const left = [...before].filter(([square, piece]) => after.get(square) !== piece);
  const added: Changes["added"] = [];
  const moved: Changes["moved"] = [];
  for (const [square, piece] of after) {
    if (before.get(square) === piece) continue;
    const from = left
      .filter(([, p]) => p === piece)
      .sort(([a], [b]) => distance(a, square) - distance(b, square))[0];
    if (from) {
      left.splice(left.indexOf(from), 1);
      moved.push({ from: from[0], to: square });
    } else added.push({ square, piece });
  }
  const gone = left.map(([square]) => ({ square, takenOn: moved.find((m) => m.to === square)?.to }));
  return { moved, gone, added };
}
