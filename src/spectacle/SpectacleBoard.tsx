import { useEffect, useRef, useState } from "react";
import type { GameState } from "../game";
import { usePromotion } from "../Promotion";
import { SpectacleScene, ZONE_AT } from "./scene";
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
  const [streak, setStreak] = useState(0);
  const [calm] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  const { submit, dialog } = usePromotion(state.fen, onMove);
  const latest = useRef({ submit, sound });
  latest.current = { submit, sound };

  useEffect(() => {
    const created = new SpectacleScene({
      stage: stage.current!,
      slot: slot.current!,
      onMove: (move) => latest.current.submit(move),
      onStreak: setStreak,
      sound: latest.current.sound,
      calm,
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
            {/* Otherwise the scene writes it in particles. */}
            {calm && <strong>{family}</strong>}
            {variation && <span>{variation}</span>}
          </div>
        )}
        {streak > 1 && (
          <div key={streak} className={streak >= ZONE_AT ? "streak zone" : "streak"} aria-hidden="true">
            <strong>×{streak}</strong>
            <span>{praise(streak)}</span>
          </div>
        )}
        {dialog}
      </div>
    </>
  );
}

function praise(streak: number) {
  if (streak === ZONE_AT) return "You’re in the Zone";
  if (streak < ZONE_AT) return ["", "", "Nice", "Lovely", "On fire"][streak];
  return ["Unstoppable", "Brilliant", "Magnificent", "Grandmaster", "Outrageous"][streak % 5];
}
