import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { account, type AccountState } from "./account";

/** Runs something that can fail with a message worth showing. */
export function useAttempt() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const attempt = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setProblem(null);
    try {
      await action();
      return true;
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, problem, attempt };
}

export function AccountMenu({ state, onSignIn, onHistory }: { state: AccountState; onSignIn: () => void; onHistory: () => void }) {
  const { busy, problem, attempt } = useAttempt();
  const [added, setAdded] = useState(false);
  if (state.status === "loading") return <div className="account" />;
  if (state.status === "offline") {
    return (
      <div className="account">
        <span className="problem">Can’t reach your account.</span>
        <button onClick={account.load}>Try again</button>
      </div>
    );
  }
  if (state.status === "out") {
    return (
      <div className="account">
        <button onClick={onSignIn}>Sign in</button>
      </div>
    );
  }
  return (
    <details className="account">
      <summary>{state.username}</summary>
      <div className="account-menu">
        <button onClick={onHistory}>Your games</button>
        <button disabled={busy} onClick={async () => setAdded(await attempt(account.addPasskey))}>
          Add a passkey on this device
        </button>
        <button disabled={busy} onClick={() => attempt(account.signOut)}>
          Sign out
        </button>
        {added && <p className="hint">Added. You can sign in with it from now on.</p>}
        {problem && <p className="problem">{problem}</p>}
      </div>
    </details>
  );
}

export function SignIn({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [joining, setJoining] = useState(false);
  const [username, setUsername] = useState("");
  const [code, setCode] = useState("");
  const { busy, problem, attempt } = useAttempt();
  const id = useId();
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const finish = async (action: () => Promise<unknown>) => {
    if (await attempt(action)) dialog.current?.close();
  };
  const join = (e: FormEvent) => {
    e.preventDefault();
    void finish(() => account.addPasskey({ username, code }));
  };

  return (
    <dialog ref={dialog} className="sign-in" aria-labelledby={id} onClose={onClose}>
      <h2 id={id}>{joining ? "Create an account" : "Sign in"}</h2>
      {joining ? (
        <form onSubmit={join}>
          <label>
            Name
            <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" maxLength={24} required />
          </label>
          <label>
            Invite code
            <input value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} required />
          </label>
          <p className="hint">Your device will save a passkey, so you sign in with Face ID, Touch ID or your screen lock.</p>
          <button className="primary" disabled={busy}>
            Create account
          </button>
        </form>
      ) : (
        <button className="primary" disabled={busy} onClick={() => finish(account.signIn)}>
          Sign in with a passkey
        </button>
      )}
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      <div className="actions">
        <button disabled={busy} onClick={() => setJoining(!joining)}>
          {joining ? "I have an account" : "Create an account"}
        </button>
        <button onClick={() => dialog.current?.close()}>Cancel</button>
      </div>
    </dialog>
  );
}
