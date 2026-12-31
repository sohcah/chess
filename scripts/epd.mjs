/** Position without move counters, so different move orders compare equal. */
export const epdOf = (chess) => chess.fen().split(" ").slice(0, 4).join(" ");
