import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransport,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { isoBase64URL } from "@simplewebauthn/server/helpers";
import { MAX_RECAP, USERNAME, type Account, type FullGame, type PlayedGame, type RecapGame } from "../src/records";

export interface Env {
  DB: D1Database;
  /** Needed to create an account. Without one set, nobody can. */
  INVITE_CODE?: string;
  LOGIN_LIMIT: RateLimit;
}

const COOKIE = "__Host-session";
const DAY = 86_400_000;
const SESSION_DAYS = 180;
const MAX_BODY = 20_000;
/** How long a passkey prompt can be left open. */
const PROMPT = 5 * 60_000;

class Refusal extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export default {
  async fetch(request, env) {
    try {
      return await route(request, env);
    } catch (error) {
      if (error instanceof Refusal) return json({ error: error.message }, error.status);
      console.error(error);
      return json({ error: "Something went wrong. Try again in a moment." }, 500);
    }
  },
} satisfies ExportedHandler<Env>;

async function route(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const { method } = request;
  const path = url.pathname;
  // Browsers always send Origin with these, so other sites can't act for a signed-in user.
  if (method !== "GET" && request.headers.get("Origin") !== url.origin) throw new Refusal(403, "Wrong site.");

  if (method === "POST" && path === "/api/sign-in/start") return startSignIn(request, env);
  if (method === "POST" && path === "/api/sign-in/finish") return finishSignIn(request, env);
  if (method === "POST" && path === "/api/passkeys/start") return startPasskey(request, env);
  if (method === "POST" && path === "/api/passkeys/finish") return finishPasskey(request, env);
  if (method === "POST" && path === "/api/sign-out") return signOut(request, env);

  const session = await sessionOf(request, env);
  if (method === "GET" && path === "/api/account") {
    if (!session) return json({ account: null });
    const headers = await renew(request, env, session.expires_at);
    return json({ account: await accountOf(env, session.user_id, session.username) }, 200, headers);
  }
  const recapId = path.match(/^\/api\/recap\/([\w-]{1,40})$/)?.[1];
  const gameId = method === "GET" && path.match(/^\/api\/games\/([\w-]{1,40})$/)?.[1];
  if (!gameId && !(path === "/api/games" && method === "POST") && !(recapId && ["PUT", "DELETE"].includes(method))) {
    throw new Refusal(404, "Not found.");
  }
  if (!session) throw new Refusal(401, "You’ve been signed out. Sign in again.");
  if (gameId) return readGame(env, session.user_id, gameId);
  if (!recapId) return saveGame(env, session.user_id, await bodyOf(request));
  if (method === "PUT") return addToRecap(env, session.user_id, recapId, await bodyOf(request));
  await env.DB.prepare("DELETE FROM recap WHERE user_id = ? AND id = ?").bind(session.user_id, recapId).run();
  return json({});
}

// ---- Accounts ---------------------------------------------------------------

/** Passkeys only work on the site they were made for, so there can only be one. */
function siteOf(request: Request) {
  const { hostname, origin } = new URL(request.url);
  if (hostname.endsWith(".workers.dev")) throw new Refusal(403, "Accounts only work at chess.bedfordmathstutor.co.uk.");
  return { id: hostname, origin };
}

async function startSignIn(request: Request, env: Env) {
  await limit(request, env);
  // No list of passkeys: the device offers whichever it has for this site.
  const options = await generateAuthenticationOptions({ rpID: siteOf(request).id, userVerification: "preferred" });
  await remember(env, options.challenge, "sign-in", null, null);
  return json(options);
}

async function finishSignIn(request: Request, env: Env) {
  const site = siteOf(request);
  const response = (await bodyOf(request)) as unknown as AuthenticationResponseJSON;
  const { challenge } = await recall(env, response, ["sign-in"]);
  const passkey = await env.DB.prepare(
    `SELECT passkeys.id, user_id, username, public_key, counter, transports
     FROM passkeys JOIN users ON users.id = user_id WHERE passkeys.id = ?`,
  )
    .bind(text(response.id, 2000))
    .first<{ id: string; user_id: number; username: string; public_key: string; counter: number; transports: string }>();
  if (!passkey) throw new Refusal(401, "That passkey doesn’t belong to an account here.");
  const { verified, authenticationInfo } = await verifyAuthenticationResponse({
    response,
    expectedChallenge: challenge,
    expectedOrigin: site.origin,
    expectedRPID: site.id,
    requireUserVerification: false,
    credential: {
      id: passkey.id,
      publicKey: isoBase64URL.toBuffer(passkey.public_key),
      counter: passkey.counter,
      transports: JSON.parse(passkey.transports) as AuthenticatorTransport[],
    },
  }).catch(refused);
  if (!verified) refused();
  await env.DB.prepare("UPDATE passkeys SET counter = ? WHERE id = ?").bind(authenticationInfo.newCounter, passkey.id).run();
  return signedIn(env, passkey.user_id, passkey.username);
}

/** For a new account, another device of a signed-in user, or someone with a recovery code. */
async function startPasskey(request: Request, env: Env) {
  await limit(request, env);
  const site = siteOf(request);
  const session = await sessionOf(request, env);
  const body = await bodyOf(request);
  let userId = session?.user_id ?? null;
  let username = session?.username ?? "";
  if (!session) {
    const code = tidy(text(body.code, 100));
    const recovery = await env.DB.prepare(
      "SELECT user_id, username FROM recovery_codes JOIN users ON users.id = user_id WHERE code_hash = ? AND expires_at > ?",
    )
      .bind(await digest(code), Date.now())
      .first<{ user_id: number; username: string }>();
    if (recovery) {
      userId = recovery.user_id;
      username = recovery.username;
    } else {
      if (!env.INVITE_CODE || !(await same(code, tidy(env.INVITE_CODE)))) throw new Refusal(403, "That invite code isn’t right.");
      username = text(body.username, 100).normalize("NFKC").trim();
      if (!USERNAME.test(username)) throw new Refusal(400, "Use 2 to 24 letters or numbers for your name, with no spaces.");
      const taken = await env.DB.prepare("SELECT 1 FROM users WHERE username = ?").bind(username).first();
      if (taken) throw new Refusal(409, "Someone already has that name. If it’s you, sign in instead.");
    }
  }
  const existing = userId
    ? (await env.DB.prepare("SELECT id FROM passkeys WHERE user_id = ?").bind(userId).all<{ id: string }>()).results
    : [];
  const options = await generateRegistrationOptions({
    rpName: "Chess openings practice",
    rpID: site.id,
    userName: username,
    userDisplayName: username,
    excludeCredentials: existing,
    authenticatorSelection: { residentKey: "required", userVerification: "preferred" },
  });
  await remember(env, options.challenge, userId ? "add" : "sign-up", username, userId);
  return json(options);
}

async function finishPasskey(request: Request, env: Env) {
  const site = siteOf(request);
  const response = (await bodyOf(request)) as unknown as RegistrationResponseJSON;
  const asked = await recall(env, response, ["sign-up", "add"]);
  const { verified, registrationInfo } = await verifyRegistrationResponse({
    response,
    expectedChallenge: asked.challenge,
    expectedOrigin: site.origin,
    expectedRPID: site.id,
    requireUserVerification: false,
  }).catch(refused);
  if (!verified) refused();
  const { credential } = registrationInfo;
  const now = Date.now();
  const username = asked.username!;
  let userId = asked.user_id;
  if (!userId) {
    const user = await env.DB.prepare("INSERT INTO users (username, created_at) VALUES (?, ?) ON CONFLICT DO NOTHING RETURNING id")
      .bind(username, now)
      .first<{ id: number }>();
    if (!user) throw new Refusal(409, "Someone just took that name. Try another.");
    userId = user.id;
  }
  await env.DB.batch([
    env.DB.prepare("INSERT INTO passkeys (id, user_id, public_key, counter, transports, created_at) VALUES (?, ?, ?, ?, ?, ?)").bind(
      credential.id,
      userId,
      isoBase64URL.fromBuffer(credential.publicKey),
      credential.counter,
      JSON.stringify(credential.transports ?? []),
      now,
    ),
    // Recovery codes work once.
    env.DB.prepare("DELETE FROM recovery_codes WHERE user_id = ?").bind(userId),
  ]);
  return signedIn(env, userId, username);
}

async function signOut(request: Request, env: Env) {
  const token = tokenOf(request);
  if (token) await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await digest(token)).run();
  return json({}, 200, { "Set-Cookie": cookie("", 0) });
}

function refused(error?: unknown): never {
  if (error) console.warn(error);
  throw new Refusal(401, "That passkey couldn’t be checked. Try again.");
}

async function limit(request: Request, env: Env) {
  const { success } = await env.LOGIN_LIMIT.limit({ key: request.headers.get("CF-Connecting-IP") ?? "local" });
  if (!success) throw new Refusal(429, "Too many tries. Wait a minute, then try again.");
}

type Purpose = "sign-in" | "sign-up" | "add";

async function remember(env: Env, challenge: string, purpose: Purpose, username: string | null, userId: number | null) {
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM challenges WHERE expires_at < ?").bind(now),
    env.DB.prepare("INSERT INTO challenges (challenge, purpose, username, user_id, expires_at) VALUES (?, ?, ?, ?, ?)").bind(
      challenge,
      purpose,
      username,
      userId,
      now + PROMPT,
    ),
  ]);
}

/** Finds the request this answers, and makes sure it can't be answered twice. */
async function recall(env: Env, answer: { response?: { clientDataJSON?: unknown } }, purposes: Purpose[]) {
  let challenge: string;
  try {
    const client = JSON.parse(isoBase64URL.toUTF8String(text(answer.response?.clientDataJSON, 5000))) as { challenge?: unknown };
    challenge = text(client.challenge, 200);
  } catch {
    throw new Refusal(400, "That didn’t arrive properly.");
  }
  const asked = await env.DB.prepare("DELETE FROM challenges WHERE challenge = ? AND expires_at > ? RETURNING *")
    .bind(challenge, Date.now())
    .first<{ challenge: string; purpose: Purpose; username: string | null; user_id: number | null }>();
  if (!asked || !purposes.includes(asked.purpose)) throw new Refusal(400, "That took too long. Try again.");
  return asked;
}

async function signedIn(env: Env, userId: number, username: string) {
  const token = randomHex(32);
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(now),
    env.DB.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").bind(
      await digest(token),
      userId,
      now + SESSION_DAYS * DAY,
    ),
  ]);
  return json({ account: await accountOf(env, userId, username) }, 200, { "Set-Cookie": cookie(token, SESSION_DAYS) });
}

async function sessionOf(request: Request, env: Env) {
  const token = tokenOf(request);
  if (!token) return null;
  return env.DB.prepare(
    "SELECT user_id, username, expires_at FROM sessions JOIN users ON users.id = user_id WHERE token_hash = ? AND expires_at > ?",
  )
    .bind(await digest(token), Date.now())
    .first<{ user_id: number; username: string; expires_at: number }>();
}

/** Regular players stay signed in: a session part-way through its life starts again. */
async function renew(request: Request, env: Env, expiresAt: number): Promise<Record<string, string>> {
  const token = tokenOf(request)!;
  if (expiresAt - Date.now() > (SESSION_DAYS - 7) * DAY) return {};
  await env.DB.prepare("UPDATE sessions SET expires_at = ? WHERE token_hash = ?")
    .bind(Date.now() + SESSION_DAYS * DAY, await digest(token))
    .run();
  return { "Set-Cookie": cookie(token, SESSION_DAYS) };
}

async function accountOf(env: Env, userId: number, username: string): Promise<Account> {
  const [games, recap] = await env.DB.batch([
    env.DB.prepare(
      `SELECT id, played_at AS playedAt, side, target, completed, reached, score, finished
       FROM games WHERE user_id = ? ORDER BY played_at DESC LIMIT 3000`,
    ).bind(userId),
    env.DB.prepare("SELECT id, side, target, reached, score, moves FROM recap WHERE user_id = ? ORDER BY added_at DESC").bind(userId),
  ]);
  return {
    username,
    games: (games!.results as PlayedGame[]).map((g) => ({ ...g, completed: !!g.completed, finished: !!g.finished })),
    recap: recap!.results as RecapGame[],
  };
}

// ---- Games ------------------------------------------------------------------

async function readGame(env: Env, userId: number, id: string) {
  const game = await env.DB.prepare(
    `SELECT id, played_at AS playedAt, side, target, completed, reached, score, finished, moves, mistakes
     FROM games WHERE user_id = ? AND id = ?`,
  )
    .bind(userId, id)
    .first<Omit<FullGame, "mistakes"> & { mistakes: string }>();
  if (!game) throw new Refusal(404, "That game isn’t here any more.");
  return json({
    game: { ...game, completed: !!game.completed, finished: !!game.finished, mistakes: JSON.parse(game.mistakes) as FullGame["mistakes"] },
  });
}

async function saveGame(env: Env, userId: number, body: Body) {
  const game = body as Partial<FullGame>;
  if (!Array.isArray(game.mistakes) || game.mistakes.length > 20) throw new Refusal(400, "That game can’t be saved.");
  const mistakes = game.mistakes.map((m) => ({ move: text(m?.move, 20), answer: text(m?.answer, 20) }));
  await env.DB.prepare(
    `INSERT INTO games (user_id, id, played_at, side, target, completed, reached, score, finished, moves, mistakes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
  )
    .bind(
      userId,
      idOf(game.id),
      Math.min(count(game.playedAt, Number.MAX_SAFE_INTEGER), Date.now()),
      sideOf(game.side),
      name(game.target),
      game.completed === true ? 1 : 0,
      name(game.reached),
      count(game.score, 1000),
      game.finished === true ? 1 : 0,
      text(game.moves, 6000),
      JSON.stringify(mistakes),
    )
    .run();
  return json({});
}

async function addToRecap(env: Env, userId: number, id: string, body: Body) {
  const game = body as Partial<RecapGame>;
  const { meta } = await env.DB.prepare(
    `INSERT INTO recap (user_id, id, added_at, side, target, reached, score, moves)
     SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8 WHERE (SELECT COUNT(*) FROM recap WHERE user_id = ?1 AND id <> ?2) < ?9
     ON CONFLICT DO UPDATE SET score = excluded.score, moves = excluded.moves, reached = excluded.reached`,
  )
    .bind(userId, id, Date.now(), sideOf(game.side), name(game.target), name(game.reached), count(game.score, 1000), text(game.moves, 6000), MAX_RECAP)
    .run();
  if (!meta.changes) throw new Refusal(409, `Your recap list is full at ${MAX_RECAP} games. Take some off first.`);
  return json({});
}

// ---- Checking what arrives --------------------------------------------------

type Body = Record<string, unknown>;

async function bodyOf(request: Request): Promise<Body> {
  if (Number(request.headers.get("Content-Length") ?? 0) > MAX_BODY) throw new Refusal(413, "Too big.");
  const body = await request.text();
  if (body.length > MAX_BODY) throw new Refusal(413, "Too big.");
  try {
    const parsed: unknown = JSON.parse(body);
    if (parsed && typeof parsed === "object") return parsed as Body;
  } catch {
    // Falls through to the refusal.
  }
  throw new Refusal(400, "That didn’t arrive properly.");
}

function text(value: unknown, max: number) {
  if (typeof value !== "string" || value.length > max) throw new Refusal(400, "That didn’t arrive properly.");
  return value;
}
const name = (value: unknown) => (value == null ? null : text(value, 200));
function count(value: unknown, max: number) {
  if (!Number.isInteger(value) || (value as number) < 0 || (value as number) > max) throw new Refusal(400, "That didn’t arrive properly.");
  return value as number;
}
function sideOf(value: unknown) {
  if (value !== "white" && value !== "black") throw new Refusal(400, "That didn’t arrive properly.");
  return value;
}
function idOf(value: unknown) {
  if (typeof value !== "string" || !/^[\w-]{1,40}$/.test(value)) throw new Refusal(400, "That didn’t arrive properly.");
  return value;
}

// ---- Odds and ends ----------------------------------------------------------

/** Invite codes are read out and typed in, so case and spacing don't count. */
const tidy = (code: string) => code.replace(/[\s-]/g, "").toLowerCase();
const randomHex = (bytes: number) => toHex(crypto.getRandomValues(new Uint8Array(bytes)));
const toHex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
const digest = async (value: string) => toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))));

/** Compares hashes, so the time it takes gives nothing away. */
async function same(a: string, b: string) {
  return (await digest(a)) === (await digest(b));
}

const tokenOf = (request: Request) =>
  request.headers.get("Cookie")?.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([0-9a-f]{64})(?:;|$)`))?.[1];
const cookie = (token: string, days: number) =>
  `${COOKIE}=${token}; Path=/; Max-Age=${days * 86_400}; HttpOnly; Secure; SameSite=Lax`;

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
