import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";
import { getPlatformProxy } from "wrangler";
import type { Account } from "../src/records";
import worker from "./index";

const SITE = "https://chess.test";
const proxy = await getPlatformProxy({ persist: false });
const env = { ...proxy.env, INVITE_CODE: "Four Knights" } as never as Parameters<typeof worker.fetch>[1];

beforeAll(async () => {
  const sql = readFileSync("migrations/0001_accounts.sql", "utf8").replace(/^--.*$/gm, "");
  for (const statement of sql.split(";").filter((s) => s.trim())) await env.DB.prepare(statement).run();
  for (const [id, name] of [[1, "ann"], [2, "bob"]] as const) {
    await env.DB.prepare("INSERT INTO users (id, username, created_at) VALUES (?, ?, 0)").bind(id, name).run();
    await session(id, tokenFor(id), Date.now() + 1e9);
  }
});
afterAll(() => proxy.dispose());

const tokenFor = (id: number) => String(id).repeat(64);
const session = (id: number, token: string, expires: number) =>
  env.DB.prepare("INSERT INTO sessions VALUES (?, ?, ?)").bind(createHash("sha256").update(token).digest("hex"), id, expires).run();

async function call(method: string, path: string, body?: unknown, token?: string, origin = SITE) {
  const headers = new Headers({ Origin: origin });
  if (token) headers.set("Cookie", `__Host-session=${token}`);
  const request = new Request(`${SITE}/api/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const response = await (worker.fetch as unknown as (r: Request, e: unknown) => Promise<Response>)(request, env);
  return { status: response.status, body: (await response.json()) as Record<string, never> };
}
const accountOf = async (id: number) => (await call("GET", "account", undefined, tokenFor(id))).body.account as Account;

const game = { id: "g1", playedAt: 5, side: "white", target: null, completed: false, reached: "Ruy Lopez", score: 7, finished: true, moves: "e4 e5", mistakes: [] };
const entry = { side: "black", target: null, reached: "Ruy Lopez", score: 7, moves: "e4 e5" };

it("keeps each person's games and recap list to themselves", async () => {
  for (let i = 0; i < 2; i++) expect((await call("POST", "games", game, tokenFor(1))).status).toBe(200);
  await call("PUT", "recap/r1", entry, tokenFor(1));
  await call("DELETE", "recap/r1", undefined, tokenFor(2));
  const { playedAt, moves, mistakes, ...rest } = game;
  expect(await accountOf(1)).toMatchObject({ username: "ann", games: [rest], recap: [{ id: "r1", ...entry }] });
  expect((await call("GET", "games/g1", undefined, tokenFor(1))).body).toEqual({ game });
  expect((await call("GET", "games/g1", undefined, tokenFor(2))).status).toBe(404);
  expect((await call("GET", "games/g1")).status).toBe(401);
  expect(await accountOf(2)).toEqual({ username: "bob", games: [], recap: [] });
  await call("DELETE", "recap/r1", undefined, tokenFor(1));
  expect((await accountOf(1)).recap).toEqual([]);
});

it("refuses visitors, old sessions, other sites and nonsense", async () => {
  await session(1, "f".repeat(64), Date.now() - 1);
  expect((await call("GET", "account")).body).toEqual({ account: null });
  expect((await call("POST", "games", game)).status).toBe(401);
  expect((await call("POST", "games", game, "f".repeat(64))).status).toBe(401);
  expect((await call("POST", "games", game, tokenFor(1), "https://evil.test")).status).toBe(403);
  expect((await call("POST", "games", { ...game, id: "g2", side: "purple" }, tokenFor(1))).status).toBe(400);
  expect((await call("POST", "games", { ...game, id: "g2", score: -1 }, tokenFor(1))).status).toBe(400);
});

it("only starts an account with the invite code and a free name", async () => {
  expect((await call("POST", "passkeys/start", { username: "cat", code: "wrong" })).status).toBe(403);
  expect((await call("POST", "passkeys/start", { username: "ANN", code: "four-knights" })).status).toBe(409);
  expect((await call("POST", "passkeys/start", { username: "cat", code: "four knights" })).body).toHaveProperty("challenge");
});

it("takes a recovery code in place of the invite, for the account it was made for", async () => {
  const hash = createHash("sha256").update("abcd2345efgh").digest("hex");
  await env.DB.prepare("INSERT INTO recovery_codes VALUES (?, 2, ?)").bind(hash, Date.now() + 1e6).run();
  const { body } = await call("POST", "passkeys/start", { username: "whoever", code: "abcd-2345-efgh" });
  expect(body).toMatchObject({ user: { name: "bob" } });
});

it("won't accept a passkey answer it didn't ask for", async () => {
  const clientDataJSON = Buffer.from(JSON.stringify({ challenge: "made-up" })).toString("base64url");
  expect((await call("POST", "sign-in/finish", { id: "x", response: { clientDataJSON } })).status).toBe(400);
});
