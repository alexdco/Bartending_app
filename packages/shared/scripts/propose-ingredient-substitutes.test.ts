import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Spec 0111 AC-12: `--top n` refuses a bad value or a clash before any work.
// Runs the real script as a child process. The script loads
// packages/shared/.env itself, but never over a variable already set, so the
// child gets dead keys: if a guard ever breaks, the run fails on a refused
// local connection instead of calling Supabase or Claude.

const script = fileURLToPath(new URL("./propose-ingredient-substitutes.ts", import.meta.url));
const tsxCli = createRequire(import.meta.url).resolve("tsx/cli");
const DEAD_KEYS = {
  SUPABASE_URL: "http://127.0.0.1:9",
  SUPABASE_SERVICE_ROLE_KEY: "dead-key-for-tests",
  ANTHROPIC_API_KEY: "dead-key-for-tests",
  ANTHROPIC_BASE_URL: "http://127.0.0.1:9",
};

function run(...args: string[]) {
  const result = spawnSync(process.execPath, [tsxCli, script, ...args], {
    env: { ...process.env, ...DEAD_KEYS },
    encoding: "utf8",
    timeout: 60_000,
  });
  return { status: result.status, stderr: result.stderr };
}

describe("propose-ingredient-substitutes --top", () => {
  it.each([
    [["--top"], "--top needs a number, for example --top 100."],
    [["--all", "--top"], "--top needs a number, for example --top 100."],
    [["--top", "0"], '--top must be a positive integer, got "0".'],
    [["--top", "2.5"], '--top must be a positive integer, got "2.5".'],
    [["--top", "--all"], '--top must be a positive integer, got "--all".'],
    [["--top", "5", "--limit", "1"], "--top can't be combined with --limit."],
    [["--top", "5", "--all"], "--top can't be combined with --all."],
    [["--top", "5", "--include-admin"], "--top can't be combined with --include-admin."],
  ])(
    "stops on %j with a message",
    (args, message) => {
      const { status, stderr } = run(...args);
      expect(status).toBe(1);
      expect(stderr).toContain(message);
    },
    60_000,
  );

  // Never add a case here that passes the guard: requireEnv loads
  // packages/shared/.env itself, so a valid --top runs a real, paid proposal
  // and replaces the review file.
});
