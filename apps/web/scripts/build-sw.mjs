// Bundles the offline service worker (spec 0086) into public/sw.js, which is
// gitignored and rebuilt before every production build. `next dev` never
// registers a worker (AC-1), so dev skips this.
//
// With NEXT_PUBLIC_OFFLINE_ENABLED set to "true" it bundles the real worker
// (src/offline/sw.ts). Otherwise it bundles the kill switch stub
// (src/offline/sw-stub.ts), which clears the offline caches and unregisters
// itself in every browser that still has the worker (AC-19).
//
// The worker's cache version is the commit SHA on Vercel, else a timestamp,
// so every deploy installs a new worker that clears the old page caches.

import { build } from "esbuild";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OFFLINE_FLAG = "NEXT_PUBLIC_OFFLINE_ENABLED";

/**
 * This runs before `next build`, so Next hasn't loaded the .env files yet.
 * Read the flag in Next's own order (a real environment variable wins), so
 * the worker this emits always matches what the built app registers.
 */
function readOfflineFlag() {
  if (process.env[OFFLINE_FLAG] !== undefined) return process.env[OFFLINE_FLAG];
  const files = [".env.production.local", ".env.local", ".env.production", ".env"];
  for (const file of files) {
    const path = resolve(root, file);
    if (!existsSync(path)) continue;
    const value = parseEnv(readFileSync(path, "utf8"))[OFFLINE_FLAG];
    if (value !== undefined) return value;
  }
  return undefined;
}

const enabled = readOfflineFlag() === "true";
const version = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) || Date.now().toString(36);

await build({
  entryPoints: [resolve(root, enabled ? "src/offline/sw.ts" : "src/offline/sw-stub.ts")],
  outfile: resolve(root, "public/sw.js"),
  bundle: true,
  format: "iife",
  target: "es2020",
  minify: true,
  tsconfig: resolve(root, "tsconfig.sw.json"),
  define: { __SW_VERSION__: JSON.stringify(version) },
  logLevel: "warning",
});

console.log(
  enabled
    ? `Built public/sw.js (offline worker, version ${version})`
    : `Built public/sw.js (kill switch stub: ${OFFLINE_FLAG} is not "true")`,
);
