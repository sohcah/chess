import { Chessground } from "@lichess-org/chessground";
import type { Api } from "@lichess-org/chessground/api";
import type { DrawShape } from "@lichess-org/chessground/draw";
import type { Key } from "@lichess-org/chessground/types";
import { Chess } from "chess.js";
import { useEffect, useRef, useState } from "react";

interface Props {
  fen: string;
  side: "white" | "black";
  lastMove: string | null;
  canMove: boolean;
  wrongMove: string | null;
  answer: string | null;
  onMove: (uci: string) => void;
}

const squares = (uci: string) => [uci.slice(0, 2), uci.slice(2, 4)] as [Key, Key];

const PROMOTIONS = [
  ["q", "Queen"],
  ["r", "Rook"],
  ["b", "Bishop"],
  ["n", "Knight"],
] as const;

export function Board({ fen, side, lastMove, canMove, wrongMove, answer, onMove }: Props) {
  const element = useRef<HTMLDivElement>(null);
  const board = useRef<Api>(null);
  const [promoting, setPromoting] = useState<{ fen: string; move: string } | null>(null);

  useEffect(() => {
    const api = Chessground(element.current!, {
      animation: { duration: 200 },
      premovable: { enabled: false },
      draggable: { showGhost: true },
      movable: { free: false, showDests: true, rookCastle: false },
    });
    board.current = api;
    const resize = new ResizeObserver(() => api.redrawAll());
    resize.observe(element.current!);
    return () => {
      resize.disconnect();
      api.destroy();
    };
  }, []);

  useEffect(() => {
    const chess = new Chess(fen);
    const turn = chess.turn() === "w" ? "white" : "black";
    const legal = chess.moves({ verbose: true });
    const dests = new Map<Key, Key[]>();
    for (const m of legal) {
      const to = dests.get(m.from) ?? [];
      if (!to.includes(m.to)) to.push(m.to);
      dests.set(m.from, to);
    }
    const shapes: DrawShape[] = [];
    if (wrongMove) shapes.push(arrow(wrongMove, "red"));
    if (answer) shapes.push(arrow(answer, "green"));

    board.current!.set({
      fen,
      orientation: side,
      turnColor: turn,
      check: chess.inCheck(),
      lastMove: lastMove ? squares(lastMove) : [],
      movable: {
        color: canMove ? side : undefined,
        dests: canMove ? dests : new Map(),
        events: {
          after: (from, to) => {
            const move = from + to;
            if (legal.some((m) => m.promotion && m.lan.startsWith(move))) setPromoting({ fen, move });
            else onMove(move);
          },
        },
      },
      drawable: { autoShapes: shapes },
    });
  }, [fen, side, lastMove, canMove, wrongMove, answer, onMove]);

  return (
    <div className="board-frame">
      <div ref={element} className="board" />
      {promoting?.fen === fen && (
        <div className="promotion" role="dialog" aria-label="Promote to">
          <p>Promote to</p>
          {PROMOTIONS.map(([piece, name]) => (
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
      )}
    </div>
  );
}

function arrow(uci: string, brush: string): DrawShape {
  const [orig, dest] = squares(uci);
  return { orig, dest, brush };
}
