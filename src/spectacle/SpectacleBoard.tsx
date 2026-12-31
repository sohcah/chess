import { useEffect, useRef } from "react";
import type { GameState } from "../game";
import { usePromotion } from "../Promotion";
import { SpectacleScene } from "./scene";
import "./spectacle.css";

interface Props {
  state: GameState;
  onMove: (uci: string) => void;
  sound: boolean;
}

export default function SpectacleBoard({ state, onMove, sound }: Props) {
  const stage = useRef<HTMLDivElement>(null);
  const slot = useRef<HTMLDivElement>(null);
  const scene = useRef<SpectacleScene>(null);
  const { submit, dialog } = usePromotion(state.fen, onMove);
  const latest = useRef({ submit, sound });
  latest.current = { submit, sound };

  useEffect(() => {
    const created = new SpectacleScene({
      stage: stage.current!,
      slot: slot.current!,
      onMove: (move) => latest.current.submit(move),
      sound: latest.current.sound,
      calm: matchMedia("(prefers-reduced-motion: reduce)").matches,
    });
    scene.current = created;
    return () => {
      created.dispose();
      scene.current = null;
    };
  }, []);
  useEffect(() => scene.current?.update(state), [state]);
  useEffect(() => scene.current?.setSound(sound), [sound]);

  const opening = state.reached.at(-1);
  const [family, variation] = opening?.name.split(/: (.*)/) ?? [];
  return (
    <>
      <div ref={stage} className="stage" aria-hidden="true" />
      <div ref={slot} className="slot">
        {opening && (
          // The panel announces the opening to screen readers.
          <div key={opening.name} className="arrival" aria-hidden="true">
            <strong>{family}</strong>
            {variation && <span>{variation}</span>}
          </div>
        )}
        {dialog}
      </div>
    </>
  );
}
