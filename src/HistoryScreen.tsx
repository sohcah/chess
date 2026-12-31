import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { account, type AccountState } from "./account";
import { useAttempt } from "./AccountMenu";
import { Board } from "./Board";
import { colourFor, PAWN } from "./Marks";
import { covers } from "./openings";
import type { FullGame, PlayedGame } from "./records";
import { positionsOf } from "./review";

const PAGE = 50;

interface Props {
  user: Extract<AccountState, { status: "in" }>;
  onAgain: (game: FullGame) => void;
  onLeave: () => void;
}

export function HistoryScreen({ user, onAgain, onLeave }: Props) {
  const [chosen, setChosen] = useState<PlayedGame | null>(null);
  const [shown, setShown] = useState(PAGE);
  // Coming back from a game should find the list where it was left.
  const scroll = useRef(0);
  useLayoutEffect(() => {
    window.scrollTo(0, chosen ? 0 : scroll.current);
  }, [chosen]);

  const days = useMemo(() => {
    const groups = new Map<string, PlayedGame[]>();
    for (const game of [...user.games].sort((a, b) => b.playedAt - a.playedAt).slice(0, shown)) {
      const day = dayOf(game.playedAt);
      groups.set(day, [...(groups.get(day) ?? []), game]);
    }
    return [...groups];
  }, [user.games, shown]);

  if (chosen) return <Review key={chosen.id} summary={chosen} user={user} onAgain={onAgain} onBack={() => setChosen(null)} />;

  return (
    <main className="history">
      <header>
        <h1>Your games</h1>
        <button onClick={onLeave}>Back</button>
      </header>
      {!days.length && <p>No games yet. They’re kept here as you finish them.</p>}
      {days.map(([day, games]) => (
        <section key={day}>
          <h2>{day}</h2>
          <ul className="rows">
            {games.map((game) => (
              <li key={game.id}>
                <button
                  className="entry"
                  onClick={() => {
                    scroll.current = window.scrollY;
                    setChosen(game);
                  }}
                >
                  <span>
                    <span className="row-name">{game.reached ?? "No opening reached"}</span>
                    <span className="row-moves">
                      {timeOf(game.playedAt)}
                      {aimOf(game) && `, ${aimOf(game)}`}
                      {!game.finished && ", ended early"}
                    </span>
                  </span>
                  <Score game={game} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {user.games.length > shown && <button onClick={() => setShown(shown + PAGE)}>Show older games</button>}
    </main>
  );
}

function Score({ game }: { game: PlayedGame }) {
  const label = `As ${game.side === "white" ? "White" : "Black"}, ${game.score} right`;
  return (
    <span className={`mark ${game.side}`} style={{ background: colourFor(game.score) }} role="img" aria-label={label} title={label}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={PAWN} />
      </svg>
      {game.score}
    </span>
  );
}

interface ReviewProps {
  summary: PlayedGame;
  user: Props["user"];
  onAgain: (game: FullGame) => void;
  onBack: () => void;
}

function Review({ summary, user, onAgain, onBack }: ReviewProps) {
  const [game, setGame] = useState<FullGame | null>(null);
  const { problem, attempt } = useAttempt();
  const load = () => attempt(async () => setGame(await account.fullGame(summary)));
  useEffect(() => void load(), []);
  if (game) return <Replay game={game} user={user} onAgain={onAgain} onBack={onBack} />;
  return (
    <main className="history">
      <header>
        <h1>{summary.reached ?? "No opening reached"}</h1>
        <button onClick={onBack}>Back</button>
      </header>
      {problem ? (
        <>
          <p className="problem">{problem}</p>
          <button onClick={load}>Try again</button>
        </>
      ) : (
        <p>Loading the moves…</p>
      )}
    </main>
  );
}

const inWords = new Intl.ListFormat("en-GB");

const STEPS = [
  ["First position", "m17 18-6-6 6-6M7 6v12"],
  ["Back a move", "m15 18-6-6 6-6"],
  ["Forward a move", "m9 18 6-6-6-6"],
  ["Last position", "m7 18 6-6-6-6M17 6v12"],
] as const;

function Replay({ game, user, onAgain, onBack }: Omit<ReviewProps, "summary"> & { game: FullGame }) {
  const positions = useMemo(() => positionsOf(game), [game]);
  const last = positions.length - 1;
  const [ply, setPly] = useState(last);
  const recap = useAttempt();
  const position = positions[ply]!;
  const wrong = useMemo(() => position.wrong.map((w) => w.uci), [position]);
  const targets = [0, Math.max(0, ply - 1), Math.min(last, ply + 1), last];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (step) setPly((p) => Math.min(last, Math.max(0, p + step)));
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [last]);

  const mistakes = positions.flatMap((p, i) => (p.better ? [{ ply: i, ...p, better: p.better }] : []));
  const listed = user.recap.some((g) => g.id === game.id);
  const { playedAt, completed, finished, mistakes: _, ...entry } = game;

  return (
    <main className="game replay">
      <div className="table">
        <Board fen={position.fen} side={game.side} lastMove={position.lastMove} canMove={false} wrongMove={wrong} answer={position.better?.uci ?? null} onMove={() => {}} />
      </div>
      <div className="panel">
        <section className="opening">
          <button onClick={onBack}>All games</button>
          <h1>{game.reached ?? "No opening reached"}</h1>
          <p className="target">
            {dayOf(playedAt)} at {timeOf(playedAt)}, as {game.side === "white" ? "White" : "Black"}, {game.score} right
            {aimOf(game) && `, ${aimOf(game)}`}
          </p>
        </section>
        <div className="steps">
          {STEPS.map(([label, path], i) => (
            <button key={label} aria-label={label} title={label} disabled={targets[i] === ply} onClick={() => setPly(targets[i]!)}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d={path} />
              </svg>
            </button>
          ))}
        </div>
        {/* Always here, so the buttons above and below don't jump about. */}
        <p className={position.better ? "status bad" : "status"} aria-live="polite">
          {position.better
            ? `You tried ${inWords.format(position.wrong.map((w) => w.san))}. ${position.better.san} was better.`
            : ply === 0
              ? "The start of the game."
              : `${moveNumber(ply)} ${position.san}`}
        </p>
        {mistakes.length > 0 && (
          <section>
            <h2>Your mistakes</h2>
            <ul className="rows mistakes">
              {mistakes.map((m) => (
                <li key={m.ply}>
                  <button aria-current={m.ply === ply} onClick={() => setPly(m.ply)}>
                    <span>
                      {moveNumber(m.ply + 1)} {m.wrong.map((w) => w.san).join(", ")}
                    </span>
                    <span>Better: {m.better.san}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        <div className="actions">
          <button className="primary" onClick={() => onAgain(game)}>
            Same again
          </button>
          <button
            disabled={recap.busy}
            onClick={() => recap.attempt(() => (listed ? account.removeFromRecap(game.id) : account.addToRecap(entry)))}
          >
            {listed ? "Remove from recap" : "Add to recap"}
          </button>
        </div>
        {recap.problem && <p className="problem">{recap.problem}</p>}
        {last > 0 && (
          <section className="move-list">
            <h2>Moves</h2>
            <ol className="moves">
              {Array.from({ length: Math.ceil(last / 2) }, (_, i) => {
                const pair = [i * 2 + 1, i * 2 + 2].filter((p) => p <= last);
                const name = pair.map((p) => positions[p]!.opening).findLast(Boolean);
                return (
                  <li key={i}>
                    <span className="number">{i + 1}.</span>
                    {pair.map((p) => (
                      <button key={p} aria-current={p === ply} onClick={() => setPly(p)}>
                        {positions[p]!.san}
                      </button>
                    ))}
                    {name && <span className="name">{name}</span>}
                  </li>
                );
              })}
            </ol>
          </section>
        )}
      </div>
    </main>
  );
}

/** "3." or "3..." for the move that leads to a position. */
const moveNumber = (ply: number) => `${Math.ceil(ply / 2)}.${ply % 2 ? "" : ".."}`;

/** Worth saying only when it isn't clear from the opening reached. */
function aimOf(game: PlayedGame) {
  if (!game.target || (game.reached && covers(game.target, game.reached))) return null;
  return game.completed ? `practising ${game.target}` : `aiming for ${game.target}`;
}

const timeOf = (when: number) => new Date(when).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

function dayOf(when: number) {
  const date = new Date(when);
  const today = new Date();
  if (date.toDateString() === today.toDateString()) return "Today";
  today.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return "Yesterday";
  const year = date.getFullYear() === new Date().getFullYear() ? undefined : "numeric";
  return date.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year });
}
