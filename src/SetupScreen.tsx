import { useId, type ReactNode } from "react";
import type { AccountState } from "./account";
import { AccountMenu } from "./AccountMenu";
import { Chevron, OpeningPicker } from "./OpeningPicker";
import { Extremes, RecapList } from "./PracticePanel";
import { LIMITS, type Settings } from "./settings";
import type { Strengths } from "./strength";

interface Props {
  settings: Settings;
  user: AccountState;
  /** Null when nobody is signed in. */
  strengths: Strengths | null;
  onChange: (settings: Settings) => void;
  onPlay: () => void;
  onSignIn: () => void;
  onHistory: () => void;
  failed: boolean;
}

export function SetupScreen({ settings, user, strengths, onChange, onPlay, onSignIn, onHistory, failed }: Props) {
  const set = (changes: Partial<Settings>) => onChange({ ...settings, ...changes });
  const { opponent } = settings;
  const practice = user.status === "in" ? settings.practice : "chosen";
  const emptyRecap = practice === "recap" && user.status === "in" && !user.recap.length;

  return (
    <main className="setup">
      <header>
        <div>
          <h1>Chess openings practice</h1>
          {user.status === "out" && <p>Find the right move each time. A wrong move costs a life, then you try again.</p>}
        </div>
        <AccountMenu state={user} onSignIn={onSignIn} onHistory={onHistory} />
      </header>

      <div className="options">
        {practice !== "recap" && (
          <Choice
            label="You play"
            value={settings.side}
            onChange={(side) => set({ side })}
            options={[
              ["white", "White"],
              ["black", "Black"],
              ["random", "Either"],
            ]}
          />
        )}
        <Stepper label="Lives" limits={LIMITS.lives} value={settings.lives} onChange={(lives) => set({ lives })} />
        {/* Only on narrow screens, where the openings would otherwise be a long way down. */}
        <button
          className="show-all"
          aria-expanded={settings.showAll}
          aria-controls="more-settings"
          onClick={() => set({ showAll: !settings.showAll })}
        >
          <span>
            <span className="row-name">Game settings</span>
            <span className="row-moves">{inBrief(settings)}</span>
          </span>
          <Chevron />
        </button>
        <div id="more-settings" className={settings.showAll ? "more-settings" : "more-settings closed"}>
          <Choice
            label={practice === "recap" ? "After the saved moves, opponent plays" : "Opponent plays"}
            value={opponent}
            onChange={(value) => set({ opponent: value })}
            options={[
              ["best", "Best moves"],
              ["common", "Commonest"],
              ["mixed", "A mix"],
            ]}
          />
          {opponent !== "common" && (
            <Stepper
              label="Best moves: up to"
              limits={LIMITS.bestCount}
              value={settings.bestCount}
              onChange={(bestCount) => set({ bestCount })}
            />
          )}
          {opponent !== "best" && (
            <Stepper
              label="Common moves: up to"
              limits={LIMITS.commonCount}
              value={settings.commonCount}
              onChange={(commonCount) => set({ commonCount })}
            />
          )}
          <Choice
            label="Marking"
            value={settings.generous ? "generous" : "exact"}
            onChange={(value) => set({ generous: value === "generous" })}
            options={[
              ["exact", "Best move only"],
              ["generous", "Generous"],
            ]}
            hint={
              settings.generous
                ? "A move nearly as good as the best counts."
                : "A nearly-as-good move still costs a life."
            }
          />
          <Choice
            label="Visuals"
            value={settings.visuals}
            onChange={(visuals) => set({ visuals })}
            options={[
              ["classic", "Classic"],
              ["spectacular", "Spectacular"],
            ]}
            hint={
              settings.visuals === "spectacular" &&
              "3D with particles, flashing effects and music. It needs a fairly quick computer or phone."
            }
          />
        </div>
        <div className="play">
          <button className="primary" onClick={onPlay} disabled={emptyRecap}>
            Play
          </button>
          {failed && <p className="problem">The game data didn’t load. Reload the page to try again.</p>}
        </div>
      </div>

      <section className="picker">
        <h2>Openings to practise</h2>
        {user.status === "in" ? (
          <Choice
            label="Practise"
            hideLabel
            value={practice}
            onChange={(practice) => set({ practice })}
            options={[
              ["chosen", "My choice"],
              ["weakest", "Weakest"],
              ["strongest", "Strongest"],
              ["recap", `Recap (${user.recap.length})`],
            ]}
          />
        ) : (
          user.status === "out" && (
            <p>
              <button className="link" onClick={onSignIn}>
                Sign in
              </button>{" "}
              to keep your scores, see your strongest and weakest openings, and save games to recap.
            </p>
          )
        )}
        {practice === "recap" && user.status === "in" ? (
          <RecapList recap={user.recap} />
        ) : (practice === "weakest" || practice === "strongest") && strengths ? (
          <Extremes which={practice} side={settings.side} strengths={strengths} />
        ) : (
          <OpeningPicker chosen={settings.openings} strengths={strengths} onChange={(openings) => set({ openings })} />
        )}
      </section>
    </main>
  );
}

/** The settings that can be tucked away, in a line. */
const inBrief = ({ opponent, generous, visuals }: Settings) =>
  [
    { best: "Opponent plays best moves", common: "Opponent plays commonest moves", mixed: "Opponent plays a mix" }[opponent],
    generous ? "generous marking" : "best move only",
    `${visuals} visuals`,
  ].join(", ");

interface ChoiceProps<T> {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (value: T) => void;
  hint?: ReactNode;
  /** When a heading already says it. */
  hideLabel?: boolean;
}

function Choice<T extends string | number>({ label, value, options, onChange, hint, hideLabel }: ChoiceProps<T>) {
  const name = useId();
  return (
    <fieldset className="choice">
      <legend className={hideLabel ? "unseen" : undefined}>{label}</legend>
      <div className="segments">
        {options.map(([option, text]) => (
          <label key={option}>
            <input type="radio" name={name} checked={option === value} onChange={() => onChange(option)} />
            <span>{text}</span>
          </label>
        ))}
      </div>
      {hint && <p className="hint">{hint}</p>}
    </fieldset>
  );
}

interface StepperProps {
  label: string;
  value: number;
  limits: readonly [number, number];
  onChange: (value: number) => void;
}

function Stepper({ label, value, limits: [min, max], onChange }: StepperProps) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <span>{label}</span>
      <button aria-label="Fewer" disabled={value <= min} onClick={() => onChange(value - 1)}>
        −
      </button>
      <output>{value}</output>
      <button aria-label="More" disabled={value >= max} onClick={() => onChange(value + 1)}>
        +
      </button>
    </div>
  );
}
