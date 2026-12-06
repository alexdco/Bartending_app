// Bundles the offline service worker (spec 0086) from src/offline/sw.ts into
// public/sw.js, which is gitignored and rebuilt before every production
// build. `next dev` never registers a worker (AC-1), so dev skips this.
//
// The worker's cache version is the commit SHA on Vercel, else a timestamp,
// so every deploy installs a new worker that clears the old page caches.

import { build } from "esbuild";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const version = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) || Date.now().toString(36);

await build({
  entryPoints: [resolve(root, "src/offline/sw.ts")],
  outfile: resolve(root, "public/sw.js"),
  bundle: true,
  format: "iife",
  target: "es2020",
  minify: true,
  tsconfig: resolve(root, "tsconfig.sw.json"),
  define: { __SW_VERSION__: JSON.stringify(version) },
  logLevel: "warning",
});

console.log(`Built public/sw.js (version ${version})`);
