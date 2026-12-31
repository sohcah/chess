import { useState } from "react";
import { unlockAudio } from "./audio";
import { createEngine } from "./engine";
import { Game } from "./game";
import { GameScreen } from "./GameScreen";
import { loadCommonMoves } from "./popularity";
import { loadSettings, saveSettings, type Settings } from "./settings";
import { SetupScreen } from "./SetupScreen";

const analyse = createEngine(new URL("engine/stockfish.js", document.baseURI).href);
const commonMoves = loadCommonMoves();

export function App() {
  const [settings, setSettings] = useState(loadSettings);
  const [game, setGame] = useState<Game | null>(null);
  const [failed, setFailed] = useState(false);

  const change = (next: Settings) => {
    setSettings(next);
    saveSettings(next);
  };

  const play = async () => {
    // Has to come first, while the browser still counts this as the user's tap.
    if (settings.visuals === "spectacular" && settings.sound) unlockAudio();
    try {
      const next = new Game(settings, { analyse, commonMoves: await commonMoves, pauseMs: 500 });
      game?.dispose();
      setGame(next);
      window.scrollTo(0, 0);
      void next.start();
    } catch (error) {
      console.error(error);
      setFailed(true);
    }
  };

  const leave = () => {
    game?.dispose();
    setGame(null);
  };

  if (game) return <GameScreen game={game} settings={settings} onChange={change} onAgain={play} onLeave={leave} />;
  return <SetupScreen settings={settings} onChange={change} onPlay={play} failed={failed} />;
}
