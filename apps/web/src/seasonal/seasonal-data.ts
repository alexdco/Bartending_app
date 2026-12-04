import { cache } from "react";
import {
  fetchSeasonalCollectionRecipes,
  fetchSeasonalCollections,
  type Locale,
} from "@bartendingapp/shared";
import { supabasePublic } from "@/lib/supabase-public";

// Server only reads for the /seasonal pages (spec 0080 AC-9, AC-10). One
// fetch per locale (and slug) per request: generateMetadata and the page
// share it, since the Supabase RPC is a POST that Next doesn't memoize. Both
// throw on a Supabase error, so a failed background rebuild keeps the last
// good page instead of caching an empty one.

/** Every listed collection on the server's UTC date, full catalog counts. */
export const getSeasonalCollections = cache((locale: Locale) =>
  fetchSeasonalCollections(supabasePublic, { locale }),
);

/** The first page of a collection's drinks, full catalog. */
export const getSeasonalFirstPage = cache((slug: string, locale: Locale) =>
  fetchSeasonalCollectionRecipes(supabasePublic, { slug, locale }),
);
