import { account } from "./account";
import { useAttempt } from "./AccountMenu";
import { Mark } from "./Marks";
import type { RecapGame } from "./records";
import type { Settings } from "./settings";
import type { Strengths } from "./strength";

interface ExtremesProps {
  which: "weakest" | "strongest";
  side: Settings["side"];
  strengths: Strengths;
}

/** What "weakest" or "strongest" will choose from. */
export function Extremes({ which, side, strengths }: ExtremesProps) {
  const list = strengths.extremes(which, side);
  if (!list.length) {
    return <p>You haven’t finished any games{side === "random" ? "" : ` as ${side === "white" ? "White" : "Black"}`} yet, so any opening can come up.</p>;
  }
  return (
    <>
      <p>{list.length === 1 ? "Every game heads for this opening." : "Each game picks one of these."}</p>
      <ul className="rows">
        {list.map(({ name, side }) => (
          <li key={side + name} className="entry">
            <span className="row-name">{name}</span>
            <Mark name={name} side={side} strengths={strengths} />
          </li>
        ))}
      </ul>
    </>
  );
}

export function RecapList({ recap }: { recap: RecapGame[] }) {
  const { busy, problem, attempt } = useAttempt();
  if (!recap.length) return <p>Nothing here yet. When a game ends, choose “Add to recap” to keep it for later.</p>;
  return (
    <>
      <p>These come up in a shuffled order. The opponent plays the same moves as before.</p>
      {problem && <p className="problem">{problem}</p>}
      <ul className="rows">
        {recap.map((game) => (
          <li key={game.id} className="entry">
            <div>
              <span className="row-name">{game.reached ?? game.target ?? "No opening reached"}</span>
              <span className="row-moves">
                As {game.side === "white" ? "White" : "Black"}, {game.score} right. {numbered(game.moves)}
              </span>
            </div>
            <button disabled={busy} onClick={() => attempt(() => account.removeFromRecap(game.id))}>
              Remove
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function numbered(moves: string) {
  const list = moves.split(" ").filter(Boolean);
  const shown = list.slice(0, 8).map((san, i) => (i % 2 ? san : `${i / 2 + 1}. ${san}`));
  return shown.join(" ") + (list.length > 8 ? "…" : "");
}
