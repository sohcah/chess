import { useEffect, useRef, useSyncExternalStore } from "react";
import { account, type AccountState } from "./account";
import { useAttempt } from "./AccountMenu";
import { summaryOf, type Round } from "./App";
import { Board } from "./Board";
import { EvaluationBar } from "./EvaluationBar";
import type { GameState } from "./game";
import { PAWN } from "./Marks";
import type { Settings } from "./settings";
import { SpectacleOrClassic } from "./SpectacleOrClassic";

interface Props {
  round: Round;
  settings: Settings;
  user: AccountState;
  /** Games to come in this run through the recap list, if that is being played. */
  recapLeft: number | null;
  onChange: (settings: Settings) => void;
  onNext: () => void;
  onAgain: () => void;
  onLeave: () => void;
  onSignIn: () => void;
}

export function GameScreen(props: Props) {
  const { round, settings, user, recapLeft, onChange, onNext, onAgain, onLeave, onSignIn } = props;
  const { game } = round;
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
            <strong>{state.score}</strong> right{round.lastScore !== null && <span className="last-time">, {round.lastScore} last time</span>}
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
            <>
              <button className="primary" onClick={onNext}>
                {recapLeft === null ? "Next game" : recapLeft ? `Next recap (${recapLeft} left)` : "Recap again"}
              </button>
              <button onClick={onAgain}>Same again</button>
            </>
          ) : state.phase === "error" ? (
            <button className="primary" onClick={game.resume}>
              Try again
            </button>
          ) : (
            state.canReveal && <button onClick={game.reveal}>Show me the move</button>
          )}
          {over && <Recap round={round} user={user} onSignIn={onSignIn} />}
          {over ? (
            <button onClick={onLeave}>Change settings</button>
          ) : (
            // Nothing to look back on if no move has been tried.
            <button onClick={state.score || state.mistakes.length ? game.end : onLeave}>End game</button>
          )}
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
          <path d={PAWN} />
        </svg>
      ))}
    </div>
  );
}

/** Puts the game on the recap list, or takes it off. */
function Recap({ round, user, onSignIn }: { round: Round; user: AccountState; onSignIn: () => void }) {
  const { busy, problem, attempt } = useAttempt();
  if (user.status !== "in") return user.status === "out" && <button onClick={onSignIn}>Sign in to save this game</button>;
  const id = round.recapId ?? round.id;
  const listed = user.recap.some((g) => g.id === id);
  const { completed, finished, ...entry } = summaryOf(round.game, id);
  return (
    <>
      <button disabled={busy} onClick={() => attempt(() => (listed ? account.removeFromRecap(id) : account.addToRecap(entry)))}>
        {listed ? "Remove from recap" : "Add to recap"}
      </button>
      {problem && <p className="problem">{problem}</p>}
    </>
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
      {phase === "over" && state.answer && <p className="instead">Play {state.mistakes.at(-1)!.answer} instead.</p>}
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
