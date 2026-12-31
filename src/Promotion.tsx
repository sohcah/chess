import { Chess } from "chess.js";
import { useState } from "react";

const PIECES = [
  ["q", "Queen"],
  ["r", "Rook"],
  ["b", "Bishop"],
  ["n", "Knight"],
] as const;

/** Passes moves on, first asking what to promote to when a pawn reaches the end. */
export function usePromotion(fen: string, onMove: (uci: string) => void) {
  const [promoting, setPromoting] = useState<{ fen: string; move: string } | null>(null);

  const submit = (move: string) => {
    const promotes = new Chess(fen).moves({ verbose: true }).some((m) => m.promotion && m.lan.startsWith(move));
    if (promotes) setPromoting({ fen, move });
    else onMove(move);
  };

  const dialog = promoting?.fen === fen && (
    <div className="promotion" role="dialog" aria-label="Promote to">
      <p>Promote to</p>
      {PIECES.map(([piece, name]) => (
        <button
          key={piece}
          onClick={() => {
            setPromoting(null);
            onMove(promoting.move + piece);
          }}
        >
          {name}
        </button>
      ))}
    </div>
  );
  return { submit, dialog };
}
