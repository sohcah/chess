import { useEffect, useRef, useSyncExternalStore } from "react";
import { Board } from "./Board";
import { EvaluationBar } from "./EvaluationBar";
import type { Game, GameState } from "./game";
import type { Settings } from "./settings";
import { SpectacleOrClassic } from "./SpectacleOrClassic";

interface Props {
  game: Game;
  settings: Settings;
  onChange: (settings: Settings) => void;
  onAgain: () => void;
  onLeave: () => void;
}

export function GameScreen({ game, settings, onChange, onAgain, onLeave }: Props) {
  const state = useSyncExternalStore(game.subscribe, game.getState);
  const opening = state.reached.at(-1);
  const actions = useRef<HTMLDivElement>(null);
  const over = state.phase === "over";
  useEffect(() => {
    // On small screens the result can push "Play again" off the bottom.
    if (over) actions.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [over]);
  const spectacular = settings.visuals === "spectacular";
  const classic = (
    <Board
      fen={state.fen}
      side={state.side}
      lastMove={state.lastMove}
      canMove={state.phase === "you"}
      wrongMove={state.wrongMove}
      answer={state.answer}
      onMove={game.play}
    />
  );

  return (
    <main className={spectacular ? "game spectacular" : "game"}>
      <div className="table">
        <EvaluationBar evaluation={state.evaluation} side={state.side} />
        {spectacular ? (
          // Keyed by game, so playing again starts the show afresh.
          <SpectacleOrClassic
            key={game.id}
            state={state}
            onMove={game.play}
            sound={settings.sound}
            fallback={classic}
          />
        ) : (
          classic
        )}
      </div>

      <div className="panel">
        <div className="tally">
          <Lives left={state.lives} lost={state.mistakes.length} />
          <p className="score">
            <strong>{state.score}</strong> right
          </p>
        </div>

        <section className="opening" aria-live="polite">
          {opening ? (
            <h1 key={opening.name}>{opening.name}</h1>
          ) : (
            <h1 className="unnamed">No opening yet</h1>
          )}
          {state.target ? (
            <p className={state.target.complete ? "target done" : "target"}>
              {state.target.complete ? "Completed" : "Aim for"}: {state.target.name}
            </p>
          ) : (
            opening && <p className="target">{opening.eco}</p>
          )}
        </section>

        <Status state={state} />

        <div className="actions" ref={actions}>
          {over ? (
            <button className="primary" onClick={onAgain}>
              Play again
            </button>
          ) : state.phase === "error" ? (
            <button className="primary" onClick={game.resume}>
              Try again
            </button>
          ) : (
            state.canReveal && <button onClick={game.reveal}>Show me the move</button>
          )}
          <button onClick={onLeave}>{state.phase === "over" ? "Change settings" : "End game"}</button>
        </div>

        {spectacular && (
          <div className="actions">
            <button onClick={() => onChange({ ...settings, sound: !settings.sound })}>
              {settings.sound ? "Turn sound off" : "Turn sound on"}
            </button>
            <button onClick={() => onChange({ ...settings, visuals: "classic" })}>Classic view</button>
          </div>
        )}

        {state.phase === "over" && state.mistakes.length > 0 && <Review state={state} />}
        <Moves state={state} />
      </div>
    </main>
  );
}

function Lives({ left, lost }: { left: number; lost: number }) {
  return (
    <div className="lives" role="img" aria-label={`${left} of ${left + lost} lives left`}>
      {Array.from({ length: left + lost }, (_, i) => (
        <svg key={i} viewBox="0 0 24 24" className={i < left ? "life" : "life spent"} aria-hidden="true">
          <path d="M12 2.500a4 4 0 0 0-2.700 6.900L7.200 11v1.500h2.700c-.2 2.900-1.300 4.800-3.700 6.500V21.500h11.600V19c-2.400-1.700-3.500-3.600-3.700-6.500h2.700V11l-2.100-1.600A4 4 0 0 0 12 2.500z" />
        </svg>
      ))}
    </div>
  );
}

function Status({ state }: { state: GameState }) {
  const { phase, feedback } = state;
  const prompt = {
    you: feedback?.tone === "bad" ? "Try again." : "Your move.",
    checking: "Checking your move…",
    opponent: "Opponent is thinking…",
    over: state.result!,
    error: "Stockfish stopped working. Check your connection and try again.",
  }[phase];

  return (
    <section className={`status ${phase === "error" ? "bad" : (feedback?.tone ?? "")}`} aria-live="polite">
      {phase === "over" && <h2>{state.result}</h2>}
      {feedback && <p className="verdict">{feedback.title}</p>}
      {feedback?.detail && <p>{feedback.detail}</p>}
      {phase !== "over" && <p className="prompt">{prompt}</p>}
    </section>
  );
}

function Review({ state }: { state: GameState }) {
  return (
    <section>
      <h2>Your mistakes</h2>
      <table className="review">
        <thead>
          <tr>
            <th>You played</th>
            <th>Better</th>
          </tr>
        </thead>
        <tbody>
          {state.mistakes.map((m, i) => (
            <tr key={i}>
              <td>{m.move}</td>
              <td>{m.answer}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Moves({ state }: { state: GameState }) {
  const list = useRef<HTMLOListElement>(null);
  const { history, reached } = state;
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [history.length]);
  if (!history.length) return null;

  const names = new Map(reached.map((r) => [r.ply, r.name]));
  return (
    <section className="move-list">
      <h2>Moves</h2>
      <ol className="moves" ref={list}>
        {Array.from({ length: Math.ceil(history.length / 2) }, (_, i) => {
          const name = names.get(i * 2 + 2) ?? names.get(i * 2 + 1);
          return (
            <li key={i}>
              <span className="number">{i + 1}.</span>
              <span>{history[i * 2]}</span>
              <span>{history[i * 2 + 1]}</span>
              {name && <span className="name">{name}</span>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
