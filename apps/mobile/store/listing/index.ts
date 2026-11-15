// Every store listing, one per locale. Add a locale by writing its module and
// listing it here; the listing test checks the set. Spec 0057.
import { en } from "./en";
import type { StoreListing } from "./types";

export const STORE_LISTINGS: readonly StoreListing[] = [en];

export { BANNED_RANKING_WORDS } from "./banned";
export { findListingIssues, formatIssue, joinKeywords } from "./rules";
export * from "./types";
