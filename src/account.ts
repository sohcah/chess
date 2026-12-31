import { startAuthentication, startRegistration, WebAuthnError } from "@simplewebauthn/browser";
import { MAX_RECAP, type Account, type FullGame, type PlayedGame, type RecapGame } from "./records";

export type AccountState =
  | { status: "loading" }
  | { status: "out" }
  /** The server can't be reached, so we don't know who this is. */
  | { status: "offline" }
  | ({ status: "in" } & Account);

/** Games that haven't reached the server yet, kept here so closing the page doesn't lose them. */
const UNSENT = "chess-openings-unsent";

class Problem extends Error {
  constructor(
    message: string,
    readonly status = 0,
  ) {
    super(message);
  }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/${path}`, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Problem("Can’t reach the server. Check your connection and try again.");
  }
  const answer = (await response.json().catch(() => null)) as ({ error?: string } & T) | null;
  if (!response.ok || !answer) throw new Problem(answer?.error ?? "Something went wrong. Try again in a moment.", response.status);
  return answer;
}

class AccountStore {
  state: AccountState = { status: "loading" };
  private listeners = new Set<() => void>();
  /** The latest game of someone who isn't signed in, saved if they then sign in. */
  private visitorGame: FullGame | null = null;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  getState = () => this.state;

  load = async () => {
    this.set({ status: "loading" });
    try {
      const { account } = await call<{ account: Account | null }>("GET", "account");
      this.set(account ? { status: "in", ...account } : { status: "out" });
      if (account) await this.sendUnsent();
    } catch (error) {
      console.warn(error);
      this.set({ status: "offline" });
    }
  };

  signIn = async () => {
    const optionsJSON = await call<Parameters<typeof startAuthentication>[0]["optionsJSON"]>("POST", "sign-in/start", {});
    const answer = await prompt(() => startAuthentication({ optionsJSON }), "No passkey was used. If you’re new here, create an account first.");
    this.welcome(await call<{ account: Account }>("POST", "sign-in/finish", answer));
  };

  /** Makes a passkey, for a new account or for another device when already signed in. */
  addPasskey = async (details: { username: string; code: string } | Record<string, never> = {}) => {
    const optionsJSON = await call<Parameters<typeof startRegistration>[0]["optionsJSON"]>("POST", "passkeys/start", details);
    const answer = await prompt(() => startRegistration({ optionsJSON }), "No passkey was saved. Try again when you’re ready.");
    this.welcome(await call<{ account: Account }>("POST", "passkeys/finish", answer));
  };

  signOut = async () => {
    await call("POST", "sign-out", {});
    this.visitorGame = null;
    this.set({ status: "out" });
  };

  record(game: FullGame) {
    const { state } = this;
    if (state.status !== "in") {
      this.visitorGame = game;
      return;
    }
    this.set({ ...state, games: [game, ...state.games] });
    keep([...unsent(), { username: state.username, game }]);
    void this.sendUnsent();
  }

  /** A game's moves and mistakes, which aren't part of the list. */
  fullGame = async ({ id }: PlayedGame): Promise<FullGame> => {
    const waiting = unsent().find((u) => u.game.id === id);
    if (waiting) return waiting.game;
    let game: FullGame | undefined;
    await this.checked(async () => ({ game } = await call<{ game: FullGame }>("GET", `games/${id}`)));
    return game!;
  };

  addToRecap = async (game: RecapGame) => {
    const { state } = this;
    if (state.status !== "in") return;
    if (state.recap.length >= MAX_RECAP && !state.recap.some((g) => g.id === game.id)) throw new Problem(`Your recap list is full at ${MAX_RECAP} games. Take some off first.`);
    await this.checked(() => call("PUT", `recap/${game.id}`, game));
    if (this.state.status === "in") {
      this.set({ ...this.state, recap: [game, ...this.state.recap.filter((g) => g.id !== game.id)] });
    }
  };

  /** After playing a recap game again: keeps the latest score, and the furthest line. */
  updateRecap = async (id: string, latest: RecapGame) => {
    const old = this.state.status === "in" && this.state.recap.find((g) => g.id === id);
    if (!old) return;
    const line = latest.score > old.score ? latest : old;
    // Only a nicety, so not worth interrupting anyone over.
    await this.addToRecap({ ...line, id, score: latest.score }).catch(console.warn);
  };

  removeFromRecap = async (id: string) => {
    await this.checked(() => call("DELETE", `recap/${id}`));
    if (this.state.status === "in") this.set({ ...this.state, recap: this.state.recap.filter((g) => g.id !== id) });
  };

  private welcome({ account }: { account: Account }) {
    this.set({ status: "in", ...account });
    if (this.visitorGame) this.record(this.visitorGame);
    this.visitorGame = null;
    void this.sendUnsent();
  }

  private sending = false;
  private async sendUnsent() {
    if (this.sending) return;
    this.sending = true;
    try {
      for (;;) {
        const { state } = this;
        const next = state.status === "in" && unsent().find((u) => u.username === state.username);
        if (!next) break;
        try {
          await this.checked(() => call("POST", "games", next.game));
        } catch (error) {
          // One the server won't ever take mustn't block the rest.
          if (!(error instanceof Problem) || error.status !== 400) throw error;
          console.error(error);
        }
        keep(unsent().filter((u) => u.game.id !== next.game.id));
        // A page opened with games still to send didn't get them from the server.
        const now = this.state;
        if (now.status === "in" && !now.games.some((g) => g.id === next.game.id)) this.set({ ...now, games: [next.game, ...now.games] });
      }
    } catch (error) {
      // They stay in the browser, and go with the next game or visit.
      console.warn(error);
    } finally {
      this.sending = false;
    }
  }

  private async checked(request: () => Promise<unknown>) {
    try {
      await request();
    } catch (error) {
      if (error instanceof Problem && error.status === 401) this.set({ status: "out" });
      throw error;
    }
  }

  private set(state: AccountState) {
    this.state = state;
    for (const listener of this.listeners) listener();
  }
}

/** Shows the device's passkey prompt. */
async function prompt<T>(show: () => Promise<T>, dismissed: string) {
  try {
    return await show();
  } catch (error) {
    console.warn(error);
    if (error instanceof WebAuthnError && error.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED") {
      throw new Problem("This device already has a passkey for your account.");
    }
    if (error instanceof Error && error.name === "NotAllowedError") throw new Problem(dismissed);
    throw new Problem("This browser couldn’t use a passkey. Check that a screen lock, Face ID or Touch ID is set up.");
  }
}

interface Unsent {
  username: string;
  game: FullGame;
}
let memory: Unsent[] = [];
function unsent(): Unsent[] {
  try {
    return JSON.parse(localStorage.getItem(UNSENT) ?? "[]") as Unsent[];
  } catch {
    return memory;
  }
}
function keep(games: Unsent[]) {
  memory = games;
  try {
    localStorage.setItem(UNSENT, JSON.stringify(games));
  } catch {
    // Private browsing: they last as long as the page does.
  }
}

export const account = new AccountStore();
