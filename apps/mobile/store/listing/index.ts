// Every store listing locale, in App Store order (English is the primary).
// Spec 0057.
import { en } from "./en";
import { es } from "./es";
import { fr } from "./fr";
import { ja } from "./ja";
import { pt } from "./pt";
import { zh } from "./zh";
import type { StoreListing } from "./types";

export const STORE_LISTINGS: readonly StoreListing[] = [en, es, pt, fr, ja, zh];

export type { AppStoreLocale, ListingLocale, PlayLocale, StoreListing } from "./types";
export { STORE_LIMITS, findListingProblems, formatProblem, joinKeywords } from "./rules";
