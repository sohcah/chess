import { useId, type ReactNode } from "react";
import { OpeningPicker } from "./OpeningPicker";
import { LIMITS, type Settings } from "./settings";

interface Props {
  settings: Settings;
  onChange: (settings: Settings) => void;
  onPlay: () => void;
  failed: boolean;
}

export function SetupScreen({ settings, onChange, onPlay, failed }: Props) {
  const set = (changes: Partial<Settings>) => onChange({ ...settings, ...changes });
  const { opponent } = settings;

  return (
    <main className="setup">
      <header>
        <h1>Chess openings practice</h1>
        <p>Find the right move each time. A wrong move costs a life, then you try again.</p>
      </header>

      <div className="options">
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
        <Stepper label="Lives" limits={LIMITS.lives} value={settings.lives} onChange={(lives) => set({ lives })} />
        <Choice
          label="Opponent plays"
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
            label="Best moves to choose from"
            limits={LIMITS.bestCount}
            value={settings.bestCount}
            onChange={(bestCount) => set({ bestCount })}
          />
        )}
        {opponent !== "best" && (
          <Stepper
            label="Commonest moves to choose from"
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
              ? "A move that’s nearly as good as the best is accepted, and you’re told what the best was."
              : "A move that’s nearly as good still costs a life, but you’re told it was close."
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
        <div className="play">
          <button className="primary" onClick={onPlay}>
            Play
          </button>
          {failed && <p className="problem">The game data didn’t load. Reload the page to try again.</p>}
        </div>
      </div>

      <OpeningPicker chosen={settings.openings} onChange={(openings) => set({ openings })} />
    </main>
  );
}

interface ChoiceProps<T> {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (value: T) => void;
  hint?: ReactNode;
}

function Choice<T extends string | number>({ label, value, options, onChange, hint }: ChoiceProps<T>) {
  const name = useId();
  return (
    <fieldset className="choice">
      <legend>{label}</legend>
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
