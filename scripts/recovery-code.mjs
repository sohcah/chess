// Lets someone who has lost their passkey back into their account.
// Usage: yarn recovery-code <name> [--local]
import { execFileSync } from "node:child_process";
import { createHash, randomInt } from "node:crypto";

const [name, where = "--remote"] = process.argv.slice(2);
if (!name || !/^[\p{L}\p{N}_.-]{2,24}$/u.test(name) || !["--remote", "--local"].includes(where)) {
  console.error("Usage: yarn recovery-code <name> [--local]");
  process.exit(1);
}
const letters = "abcdefghjkmnpqrstuvwxyz23456789"; // none that look alike
const code = Array.from({ length: 12 }, () => letters[randomInt(letters.length)]).join("");
const hash = createHash("sha256").update(code).digest("hex");
const expires = Date.now() + 24 * 60 * 60 * 1000;
const sql = `INSERT INTO recovery_codes (code_hash, user_id, expires_at) SELECT '${hash}', id, ${expires} FROM users WHERE username = '${name}' RETURNING user_id`;
const output = execFileSync("npx", ["wrangler", "d1", "execute", "DB", where, "--json", "--command", sql], { encoding: "utf8" });
if (!JSON.parse(output)[0].results.length) {
  console.error(`Nobody is called ${name}.`);
  process.exit(1);
}
console.log(`Recovery code for ${name}: ${code.match(/.{4}/g).join("-")}`);
console.log("Enter it as the invite code under “Create an account”, within 24 hours. It works once.");
