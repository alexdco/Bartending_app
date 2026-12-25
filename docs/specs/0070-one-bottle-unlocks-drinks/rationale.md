# 0070. Rationale: rank missing ingredients by the drinks they unlock

## Context

Home bartenders build a pantry over time, and the hardest question is what to buy next. Today the pantry page answers what you can make now, plus drinks that are close (drink ideas, specs 0007 and 0038). It never says which single purchase would open up the most. Users have to infer that by reading many drink idea cards and noticing the same missing ingredient repeated. Feature 93 in the scope (from the Nov 2026 review, N-01) asks for that answer directly, with a one tap path to the shopping list.

The forces at play. Matching already lives in Postgres (`match_recipes_to_pantry`), not in the `pantryMatching.ts` pure function the scope row mentions; that function is a small legacy helper. The catalog is large enough that shipping every recipe's ingredient ids to a phone is wasteful. Every visitor, guest or signed in, has a database pantry through an anonymous session, so a server side read works for everyone. Mocktails only mode (spec 0063) and the adult mocktails filter must hold everywhere, including here: this section must never push alcohol to someone in the mode. The app runs on web (Next.js) and mobile (Expo), and both read through `packages/shared`.

Whatever number the section shows, users will compare it with drink ideas just below it. If "Campari makes 7 more drinks" and drink ideas disagree, the feature loses trust. So the counting rule has to be the same as matching's, and honest: a drink only counts if this one ingredient finishes it.

## Options considered

### Option 1: A dedicated ranking function in Postgres

A new `rank_unlock_ingredients` RPC that reuses `match_recipes_to_pantry`'s structure (staple rule, deleted recipes, locale, mocktails conditions), groups the recipes missing exactly one ingredient by that ingredient, and returns the top 20 with a 3 drink preview.

**Pros**:
- Only the top 20 rows go over the wire; it uses the same data and rules as drink ideas.
- One shared wrapper serves both apps; the mocktails and RLS posture match existing reads.

**Cons**:
- The matching rules now exist in two SQL functions that must change together.
- SQL is harder to unit test than a pure TypeScript function.

### Option 2: A pure shared function over the whole catalog

Fetch every recipe's ingredient ids once (cached), and rank on the client with a pure function beside `pantryMatching.ts`, as the scope row first sketched.

**Pros**:
- Trivial to unit test, and it fits the "pure functions in shared" rule exactly.
- Re-ranks instantly on a pantry change with no round trip.

**Cons**:
- Ships the whole catalog's ingredient graph to every device and keeps it fresh (deleted recipes, new submissions).
- Reimplements staples, mocktails safety, and visibility rules in TypeScript, a second copy of rules that SQL owns today; drift is likely and a mocktails leak is the worst case.

### Option 3: Extend `match_recipes_to_pantry` with a ranking mode

Add a parameter that switches the existing RPC to return ingredient rows instead of recipe rows.

**Pros**:
- One function holds all matching rules, so nothing can drift.

**Cons**:
- Two unrelated return shapes behind one signature, which Postgres return types cannot express cleanly; drink ideas, recommendations, and the homepage carousel all depend on that signature, and every change to it is a drop and recreate.

## Rationale

Option 1 wins on the forces that matter most. The strongest is agreement with drink ideas: building the ranking from the same SQL structure, over the same tables and mocktails views, means every counted recipe satisfies drink ideas' own "one missing" rule by construction (the two copy the same `recipe_missing` CTE, including its per row counting of duplicate ingredient lines). Option 2 would put mocktails safety logic into a second language, and a bug there promotes alcohol to minors, the one failure this app treats as unacceptable. It also ships the catalog to phones for a 20 row answer.

Option 3 removes duplication but couples a new feature to a function three surfaces depend on, for a return shape that does not fit. The duplication Option 1 accepts is contained: the shared logic is a short CTE, the same tradeoff spec 0063 already made across five read functions, and the Follow-up flags that future matching changes touch both.

Within Option 1, the engineer settled these rules: count only recipes where the ingredient is the last one missing (an honest "makes N more" number), rank any non staple ingredient (a lime unlocking 12 drinks is worth showing), keep exact ingredient matching (substitutes do not count, matching drink ideas), keep rows that are already on the list but mark them, offer both "Add to shopping list" and "I have it" (reusing `buy_shopping_list_item` so a list row never outlives ownership), show 5 rows with "Show more" up to 20, preview the 3 most famous unlocked drinks, hide the section when nothing qualifies, and track the two actions in PostHog. Storing dismissed ingredients was considered and left out; the ranking stays fully derived on read.
