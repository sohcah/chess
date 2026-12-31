import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { account } from "./account";
import { SignIn } from "./AccountMenu";
import { unlockAudio } from "./audio";
import { createEngine } from "./engine";
import { ENDED, Game, repliesIn } from "./game";
import { GameScreen } from "./GameScreen";
import { HistoryScreen } from "./HistoryScreen";
import { loadCommonMoves } from "./popularity";
import type { FullGame, RecapGame } from "./records";
import { loadSettings, saveSettings, type Settings } from "./settings";
import { SetupScreen } from "./SetupScreen";
import { Strengths } from "./strength";

const analyse = createEngine(new URL("engine/stockfish.js", document.baseURI).href);
const commonMoves = loadCommonMoves();

/** A game, and what it's a repeat of. */
export interface Round {
  game: Game;
  id: string;
  /** How many were right last time, when playing a game again. */
  lastScore: number | null;
  /** Its place on the recap list, if that's where it came from. */
  recapId: string | null;
}

export function App() {
  const [settings, setSettings] = useState(loadSettings);
  const [round, setRound] = useState<Round | null>(null);
  const [failed, setFailed] = useState(false);
  const [inHistory, setInHistory] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const user = useSyncExternalStore(account.subscribe, account.getState);
  useEffect(() => void account.load(), []);

  const games = user.status === "in" ? user.games : null;
  const strengths = useMemo(() => (games ? new Strengths(games) : null), [games]);
  const recap = user.status === "in" ? user.recap : [];
  /** Ids still to come in this run through the recap list. */
  const queue = useRef<string[]>([]);
  const [recapLeft, setRecapLeft] = useState(0);

  const change = (next: Settings) => {
    setSettings(next);
    saveSettings(next);
  };

  const begin = async (
    changes: Partial<Settings> = {},
    replies?: ReadonlyMap<string, string>,
    from: Pick<Round, "lastScore" | "recapId"> = { lastScore: null, recapId: null },
  ) => {
    // Has to come first, while the browser still counts this as the user's tap.
    if (settings.visuals === "spectacular" && settings.sound) unlockAudio();
    try {
      const deps = { analyse, commonMoves: await commonMoves, pauseMs: 500 };
      const game = new Game({ ...settings, ...changes }, deps, new Map(replies));
      const id = crypto.randomUUID();
      round?.game.dispose();
      const stop = game.subscribe(() => {
        if (game.state.phase !== "over") return;
        stop();
        const summary = summaryOf(game, id);
        account.record({ ...summary, playedAt: Date.now(), mistakes: game.state.mistakes });
        if (from.recapId) void account.updateRecap(from.recapId, summary);
      });
      setFailed(false);
      setRound({ game, id, ...from });
      window.scrollTo(0, 0);
      void game.start();
    } catch (error) {
      console.error(error);
      setFailed(true);
    }
  };

  const playRecap = (fresh: boolean) => {
    const waiting = fresh ? [] : queue.current.filter((id) => recap.some((g) => g.id === id));
    const order = waiting.length ? waiting : shuffled(recap.map((g) => g.id));
    // A new shuffle shouldn't open with the game just played.
    if (order.length > 1 && order[0] === round?.recapId) order.push(order.shift()!);
    const next = recap.find((g) => g.id === order[0])!;
    queue.current = order.slice(1);
    setRecapLeft(queue.current.length);
    return begin({ side: next.side, openings: next.target ? [next.target] : [] }, repliesIn(next.moves, next.side), {
      lastScore: next.score,
      recapId: next.id,
    });
  };

  /** The next game, from wherever the settings say. */
  const play = (fresh: boolean) => {
    const { practice, side } = settings;
    if (practice === "recap" && recap.length) return playRecap(fresh);
    if (practice === "weakest" || practice === "strongest") {
      const choices = strengths?.extremes(practice, side) ?? [];
      const last = round?.game.state;
      const others = choices.filter((c) => c.name !== last?.target?.name || c.side !== last.side);
      const pool = others.length ? others : choices;
      const pick = pool[Math.floor(Math.random() * pool.length)];
      if (pick) return begin({ side: pick.side, openings: [pick.name] });
    }
    return begin();
  };

  const again = ({ game, id, recapId }: Round) =>
    begin({ side: game.state.side, openings: game.state.target ? [game.state.target.name] : [] }, game.getReplies(), {
      lastScore: game.state.score,
      recapId: recapId ?? (recap.some((g) => g.id === id) ? id : null),
    });

  const replay = (game: FullGame) => {
    setInHistory(false);
    return begin({ side: game.side, openings: game.target ? [game.target] : [] }, repliesIn(game.moves, game.side), {
      lastScore: game.score,
      recapId: recap.some((g) => g.id === game.id) ? game.id : null,
    });
  };

  const leave = () => {
    round?.game.dispose();
    setRound(null);
  };

  return (
    <>
      {round ? (
        <GameScreen
          key={round.id}
          round={round}
          settings={settings}
          user={user}
          recapLeft={settings.practice === "recap" && recap.length ? recapLeft : null}
          onChange={change}
          onNext={() => play(false)}
          onAgain={() => again(round)}
          onLeave={leave}
          onSignIn={() => setSigningIn(true)}
        />
      ) : inHistory && user.status === "in" ? (
        <HistoryScreen user={user} onAgain={replay} onLeave={() => setInHistory(false)} />
      ) : (
        <SetupScreen
          settings={settings}
          user={user}
          strengths={strengths}
          onChange={change}
          onPlay={() => play(true)}
          onSignIn={() => setSigningIn(true)}
          onHistory={() => setInHistory(true)}
          failed={failed}
        />
      )}
      {signingIn && <SignIn onClose={() => setSigningIn(false)} />}
    </>
  );
}

export function summaryOf({ state }: Game, id: string): RecapGame & { completed: boolean; finished: boolean } {
  return {
    id,
    side: state.side,
    target: state.target?.name ?? null,
    completed: state.target?.complete ?? false,
    reached: state.reached.at(-1)?.name ?? null,
    score: state.score,
    finished: state.result !== ENDED,
    moves: state.history.join(" "),
  };
}

function shuffled<T>(items: T[]) {
  const list = [...items];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j]!, list[i]!];
  }
  return list;
}
