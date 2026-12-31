import { useMemo, useState } from "react";
import { Marks } from "./Marks";
import { allNames, covers, families, variationsOf, type Choice } from "./openings";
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

const MAX_RESULTS = 60;
/** Lets "grunfeld" find "Grünfeld" and "kings gambit" find "King's Gambit". */
const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .toLowerCase()
    .replace(/defence/g, "defense");
const searchable = allNames.map((choice) => ({ choice, text: plain(choice.name) }));

interface Props {
  chosen: string[];
  strengths: Strengths | null;
  onChange: (chosen: string[]) => void;
}

export function OpeningPicker({ chosen, strengths, onChange }: Props) {
  const [query, setQuery] = useState("");
  const words = plain(query).split(/\s+/).filter(Boolean);
  const results = useMemo(
    () =>
      searchable
        .filter(({ text }) => words.every((w) => text.includes(w)))
        .map(({ choice }) => choice)
        .sort((a, b) => a.name.length - b.name.length),
    [words.join(" ")],
  );

  const toggle = (name: string) =>
    onChange(
      chosen.includes(name)
        ? chosen.filter((c) => c !== name)
        : // Choosing a whole opening replaces any of its variations.
          [...chosen.filter((c) => !covers(name, c)), name],
    );
  const row = (choice: Choice) => <Row key={choice.name} choice={choice} chosen={chosen} strengths={strengths} onToggle={toggle} />;
  const group = (choice: Choice) => <Family key={choice.name} choice={choice} chosen={chosen} strengths={strengths} onToggle={toggle} />;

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
          The two pawns show how many you get right as White and as Black, averaged over your last three games. {STRONG} or more is
          green.
        </p>
      )}

      {words.length ? (
        <>
          <div className="rows">{results.slice(0, MAX_RESULTS).map(row)}</div>
          {!results.length && <p className="hint">Nothing called “{query}”. Try part of the name.</p>}
          {results.length > MAX_RESULTS && (
            <p className="hint">
              Showing {MAX_RESULTS} of {results.length}. Type more to narrow it down.
            </p>
          )}
        </>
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

function Family(props: RowProps) {
  const [open, setOpen] = useState(false);
  const { name } = props.choice;
  const variations = useMemo(() => variationsOf(name), [name]);
  return (
    <div className="family">
      <div className="family-head">
        <Row {...props} />
        {variations.length > 0 && (
          <button aria-expanded={open} aria-label={`Variations of ${name}`} onClick={() => setOpen(!open)}>
            {variations.length} <span className="word">{variations.length === 1 ? "variation" : "variations"}</span>
            <svg viewBox="0 0 12 12" aria-hidden="true">
              <path d="M2.500 4.500 6 8l3.500-3.500" fill="none" stroke="currentColor" strokeWidth="1.600" />
            </svg>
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
