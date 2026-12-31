import type { Side } from "./records";
import { STRONG, type Strengths } from "./strength";

export const PAWN =
  "M12 2.5a4 4 0 0 0-2.7 6.900L7.200 11v1.500h2.700c-.2 2.900-1.300 4.800-3.700 6.500V21.500h11.600V19c-2.400-1.700-3.500-3.600-3.700-6.500h2.700V11l-2.100-1.600A4 4 0 0 0 12 2.500z";

/** How you do with an opening as each colour: blank if untried, then red through amber to green. */
export function Marks({ name, strengths }: { name: string; strengths: Strengths }) {
  return (
    <span className="marks">
      <Mark name={name} side="white" strengths={strengths} />
      <Mark name={name} side="black" strengths={strengths} />
    </span>
  );
}

export function Mark({ name, side, strengths }: { name: string; side: Side; strengths: Strengths }) {
  const strength = strengths.of(name, side);
  const as = side === "white" ? "White" : "Black";
  const label = strength
    ? `As ${as}: ${tidy(strength.average)} right on average, ${strength.games} ${strength.games === 1 ? "game" : "games"} played`
    : `As ${as}: not played`;
  return (
    <span
      className={strength ? `mark ${side}` : `mark ${side} untried`}
      style={strength ? { background: colourFor(strength.average) } : undefined}
      role="img"
      aria-label={label}
      title={label}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={PAWN} />
      </svg>
      {strength && Math.round(strength.average)}
    </span>
  );
}

const tidy = (n: number) => String(Math.round(n * 10) / 10);

/** Red at none right, amber half way, green at ten. */
export function colourFor(average: number) {
  const share = Math.min(1, average / STRONG);
  return `oklch(${0.7 + 0.1 * Math.sin(share * Math.PI)} 0.155 ${25 + 125 * share})`;
}
