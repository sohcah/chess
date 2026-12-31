import { useMemo, useState } from "react";
import { Marks } from "./Marks";
import { covers, families, variationsOf, type Choice } from "./openings";
import { search } from "./search";
import { STRONG, type Strengths } from "./strength";

const POPULAR = [
  "Italian Game",
  "Ruy Lopez",
  "Scotch Game",
  "Vienna Game",
  "King's Gambit",
  "King's Gambit Accepted",
  "Four Knights Game",
  "Petrov's Defense",
  "Sicilian Defense",
  "French Defense",
  "Caro-Kann Defense",
  "Scandinavian Defense",
  "Pirc Defense",
  "Queen's Gambit",
  "Queen's Gambit Accepted",
  "Queen's Gambit Declined",
  "Slav Defense",
  "King's Indian Defense",
  "Nimzo-Indian Defense",
  "Dutch Defense",
  "English Opening",
];
const popular = POPULAR.flatMap((name) => families.find((f) => f.name === name) ?? []);
const others = families.filter((f) => !POPULAR.includes(f.name));

/** With more found than this, they stay folded away under their openings. */
const MAX_OPEN = 60;

interface Props {
  chosen: string[];
  strengths: Strengths | null;
  onChange: (chosen: string[]) => void;
}

export function OpeningPicker({ chosen, strengths, onChange }: Props) {
  const [query, setQuery] = useState("");
  const searching = !!query.trim();
  const results = useMemo(() => (searching ? search(query) : []), [query]);
  const matches = results.reduce((sum, g) => sum + (g.whole ? 0 : g.variations.length), 0);

  const toggle = (name: string) =>
    onChange(
      chosen.includes(name)
        ? chosen.filter((c) => c !== name)
        : // Choosing a whole opening replaces any of its variations.
          [...chosen.filter((c) => !covers(name, c)), name],
    );
  const shared = { chosen, strengths, onToggle: toggle };
  const group = (choice: Choice) => <Family key={choice.name} choice={choice} {...shared} />;

  return (
    <>
      {chosen.length ? (
        <>
          <p>
            {chosen.length === 1
              ? "Every game heads for this opening. Leaving it costs a life."
              : "Each game picks one of these. Leaving it costs a life."}
          </p>
          <ul className="chosen">
            {chosen.map((name) => (
              <li key={name}>
                <button onClick={() => toggle(name)} aria-label={`Remove ${name}`}>
                  {name} <span aria-hidden="true">×</span>
                </button>
              </li>
            ))}
            {chosen.length > 1 && (
              <li>
                <button className="clear" onClick={() => onChange([])}>
                  Clear all
                </button>
              </li>
            )}
          </ul>
        </>
      ) : (
        <p>None chosen, so any opening can come up. Tick one or more to practise just those.</p>
      )}

      <input
        type="search"
        placeholder="Search openings and defences"
        aria-label="Search openings and defences"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />

      {strengths && (
        <p className="hint">
          Pawns show your average over the last three games as White and Black. Green starts at {STRONG}.
        </p>
      )}

      {searching ? (
        results.length ? (
          <div className="rows">
            {results.map(({ family, variations, whole }) =>
              whole ? (
                group(family)
              ) : (
                // Starts afresh with each search, so what was found is always on show.
                <Family key={`${family.name} ${query}`} choice={family} found={variations} startOpen={matches <= MAX_OPEN} {...shared} />
              ),
            )}
          </div>
        ) : (
          <p className="hint">Nothing called “{query}”. Try part of the name.</p>
        )
      ) : (
        <>
          <h3>Popular</h3>
          <div className="rows">{popular.map(group)}</div>
          <h3>Everything else</h3>
          <div className="rows">{others.map(group)}</div>
        </>
      )}
    </>
  );
}

interface RowProps {
  choice: Choice;
  chosen: string[];
  strengths: Strengths | null;
  onToggle: (name: string) => void;
}

function Row({ choice: { name, pgn }, chosen, strengths, onToggle }: RowProps) {
  const included = chosen.some((c) => c !== name && covers(c, name));
  return (
    <label className="row">
      <input
        type="checkbox"
        checked={included || chosen.includes(name)}
        disabled={included}
        onChange={() => onToggle(name)}
      />
      <span className="row-name">{name}</span>
      <span className="row-moves">{pgn}</span>
      {strengths && <Marks name={name} strengths={strengths} />}
    </label>
  );
}

export const Chevron = () => (
  <svg className="chevron" viewBox="0 0 12 12" aria-hidden="true">
    <path d="M2.500 4.500 6 8l3.500-3.500" fill="none" stroke="currentColor" strokeWidth="1.600" />
  </svg>
);

interface FamilyProps extends RowProps {
  /** Just the variations a search found, rather than all of them. */
  found?: Choice[];
  startOpen?: boolean;
}

function Family({ found, startOpen = false, ...props }: FamilyProps) {
  const [open, setOpen] = useState(startOpen);
  const { name } = props.choice;
  const variations = useMemo(() => found ?? variationsOf(name), [name, found]);
  const word = found ? "match" : "variation";
  const words = found ? "matches" : "variations";
  return (
    <div className="family">
      <div className="family-head">
        <Row {...props} />
        {variations.length > 0 && (
          <button aria-expanded={open} aria-label={`${found ? "Matching variations" : "Variations"} of ${name}`} onClick={() => setOpen(!open)}>
            {variations.length} <span className="word">{variations.length === 1 ? word : words}</span>
            <Chevron />
          </button>
        )}
      </div>
      {open && (
        <div className="variations">
          {variations.map((v) => (
            <Row key={v.name} {...props} choice={v} />
          ))}
        </div>
      )}
    </div>
  );
}
