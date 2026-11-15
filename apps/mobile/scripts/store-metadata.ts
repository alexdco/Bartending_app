/// <reference types="node" />
// Writes the App Store listing file EAS Metadata pushes, and paste ready Play
// copy, from the locale modules in `store/listing/`.
//
//   NEXT_PUBLIC_SITE_URL=https://<your domain> pnpm --filter mobile store:metadata
//   ... store:metadata --with-release-notes   (from the second App Store version on)
//
// Exits 1 and writes nothing when the site URL fails the guard or any listing
// breaks a rule. Spec: docs/specs/0057-store-listing-app-icon/index.md (AC-5)
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  BANNED_RANKING_WORDS,
  STORE_LISTINGS,
  findListingIssues,
  formatIssue,
} from "../store/listing";
import { buildPlayCopy, buildStoreConfig, guardSiteUrl } from "../store/metadata";

const fail = (lines: readonly string[]): never => {
  lines.forEach((line) => console.error(line));
  process.exit(1);
};

const site = guardSiteUrl(process.env.NEXT_PUBLIC_SITE_URL);
if (!site.ok) {
  fail([
    `store:metadata: ${site.reason}.`,
    "Set NEXT_PUBLIC_SITE_URL to the production web origin (the Vercel Production value) and run again.",
  ]);
}
const origin = site.ok ? site.origin : "";

const issues = STORE_LISTINGS.flatMap((listing) =>
  findListingIssues(listing, BANNED_RANKING_WORDS[listing.locale]),
);
if (issues.length > 0) {
  fail([
    "store:metadata: listing rules failed:",
    ...issues.map((issue) => `  ${formatIssue(issue)}`),
  ]);
}

const withReleaseNotes = process.argv.includes("--with-release-notes");
const outDir = join(dirname(fileURLToPath(import.meta.url)), "..", "store", ".generated");
mkdirSync(outDir, { recursive: true });

const config = buildStoreConfig(STORE_LISTINGS, origin, { withReleaseNotes });
writeFileSync(join(outDir, "store.config.json"), `${JSON.stringify(config, null, 2)}\n`);
writeFileSync(join(outDir, "play.md"), buildPlayCopy(STORE_LISTINGS));

console.log(
  `store:metadata: wrote ${STORE_LISTINGS.length} locale(s) to store/.generated/ for ${origin}` +
    (withReleaseNotes ? " (with release notes)" : " (no release notes)"),
);
