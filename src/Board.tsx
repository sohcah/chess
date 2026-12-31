import { Chessground } from "@lichess-org/chessground";
import type { Api } from "@lichess-org/chessground/api";
import type { DrawShape } from "@lichess-org/chessground/draw";
import type { Key } from "@lichess-org/chessground/types";
import { Chess } from "chess.js";
import { useEffect, useRef } from "react";
import { usePromotion } from "./Promotion";

interface Props {
  fen: string;
  side: "white" | "black";
  lastMove: string | null;
  canMove: boolean;
  wrongMove: string | string[] | null;
  answer: string | null;
  onMove: (uci: string) => void;
}

const squares = (uci: string) => [uci.slice(0, 2), uci.slice(2, 4)] as [Key, Key];

export function Board({ fen, side, lastMove, canMove, wrongMove, answer, onMove }: Props) {
  const element = useRef<HTMLDivElement>(null);
  const board = useRef<Api>(null);
  const { submit, dialog } = usePromotion(fen, onMove);
  const submitLatest = useRef(submit);
  submitLatest.current = submit;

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
    for (const move of [wrongMove ?? []].flat()) shapes.push(arrow(move, "red"));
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
          after: (from, to) => submitLatest.current(from + to),
        },
      },
      drawable: { autoShapes: shapes },
    });
  }, [fen, side, lastMove, canMove, wrongMove, answer]);

  return (
    <div className="board-frame">
      <div ref={element} className="board" />
      {dialog}
    </div>
  );
}

function arrow(uci: string, brush: string): DrawShape {
  const [orig, dest] = squares(uci);
  return { orig, dest, brush };
}
