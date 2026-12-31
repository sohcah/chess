import { MATE } from "./engine";

interface Props {
  /** Centipawns, positive for White. */
  evaluation: number | null;
  side: "white" | "black";
}

/** Shows which way the game is leaning, with the user's colour at their end. */
export function EvaluationBar({ evaluation, side }: Props) {
  const score = evaluation ?? 0;
  const label = labelFor(score);
  return (
    <div
      className={`evaluation ${side}`}
      role="img"
      aria-label={evaluation === null ? "Not evaluated yet" : `${describe(score)} (${label})`}
      title={evaluation === null ? undefined : describe(score)}
    >
      <div className="white-share" style={{ flexBasis: `${whiteShare(score)}%` }} />
      {evaluation !== null && <span className={score >= 0 ? "white-ahead" : "black-ahead"}>{label}</span>}
    </div>
  );
}

const isMate = (score: number) => Math.abs(score) > MATE - 1000;

/** Lichess's estimate of White's winning chances, kept off the ends until it's checkmate. */
export function whiteShare(score: number) {
  if (isMate(score)) return score > 0 ? 100 : 0;
  return Math.min(96, Math.max(4, 100 / (1 + Math.exp(-0.00368208 * score))));
}

export function labelFor(score: number) {
  if (isMate(score)) {
    const moves = MATE - Math.abs(score);
    return moves ? `M${moves}` : score > 0 ? "1-0" : "0-1";
  }
  const pawns = (Math.abs(score) / 100).toFixed(1);
  if (pawns === "0.0") return pawns;
  return (score > 0 ? "+" : "−") + pawns;
}

function describe(score: number) {
  const leader = score > 0 ? "White" : "Black";
  const size = Math.abs(score);
  if (isMate(score)) return size === MATE ? `${leader} won` : `${leader} has a forced checkmate`;
  if (size < 50) return "About even";
  return `${leader} is ${size < 100 ? "slightly ahead" : size < 300 ? "ahead" : "winning"}`;
}
