# 0076. Make it a mocktail

**Date**: 2026-12-01
**Status**: In Progress

## Summary

An alcoholic recipe page on web and mobile gets a "Make it a mocktail" switch whenever at least one of its alcoholic lines has a reviewed non alcoholic swap. Turning it on rewrites the ingredient list in place: each spirit, liqueur, wine, or beer line shows its best non alcoholic swap at the adjusted amount, and any line with no good swap is named plainly. If anything alcoholic is left, the page calls the result a "lower alcohol version" and lists what still has alcohol, never a mocktail. The swaps come from the existing substitutes table (spec 0065), extended with 12 new generic non alcoholic ingredients (like "Non alcoholic gin") and a Haiku seed you review, and they arrive inside the recipe detail call that already exists.

## Requirements

**User stories**:
- As someone who isn't drinking tonight, I want to turn a cocktail I like into a non alcoholic version, so I can still make the drink.
- As that person, I want the page to tell me plainly which lines still contain alcohol, so I never think a drink is alcohol free when it isn't.
- As a home bartender, I want the shopping list, pantry buttons, batch panel, and print to follow the mocktail version, so I buy and make the right thing.
- As the catalog owner, I want the swaps seeded by Haiku and reviewed by me, so suggestions are sensible and claims of "no good swap" are honest.

**Acceptance criteria**:

- **AC-1 (eligibility)**: On the recipe detail page (web `apps/web/src/app/[locale]/recipes/[slug]/page.tsx`, mobile `apps/mobile/src/app/recipe/[id]/index.tsx`), a "Make it a mocktail" switch shows above the ingredient list only when the recipe is **eligible**: `mocktailSafe` is false **and** at least one line is an **alcoholic line** (its `category` counts as alcoholic under `isAlcoholicCategory`, which includes null) with one or more entries in `naSwaps`. Mocktail safe recipes and recipes with no swappable line show no switch. While recipe detail is loading or has failed, no switch shows.
- **AC-2 (state)**: The switch starts off. On web, on is `?mocktail=1` on the recipe URL. The server page reads it and renders the mocktail version on first paint. Toggling updates the URL with `router.replace` (no new history entry, no scroll). The slug redirect (`page.tsx`, non canonical slug) and the hidden duplicate redirect (`resolveRecipe`) keep `mocktail=1`: the page passes the query into `resolveRecipe` and both redirect `href`s, carrying only `mocktail=1` and dropping any other query. Any other value, or `mocktail=1` on an ineligible recipe, is ignored and the original renders. On mobile, on is the route param `mocktail=1` (so a deep link opens it), updated with `router.setParams`. The state is never stored on the device or the account and never carries over to another recipe.
- **AC-3 (swapped line)**: With the switch on, each alcoholic line with swaps shows the **selected swap** (by default the first `naSwaps` entry, lowest rank): its localized name, and under it the original name in a "replaces {ingredient}" line. Its amount is the original amount times `ratio` (both ends of a range), in the original unit, shown through the page's unit toggle exactly like any other line. Every unit, dashes and counts included, scales through `formatAmountInUnit` the same way spec 0065 AC-3 does, and a parseable amount never shows a ratio phrase. The swap's localized note shows when present. Lines that aren't alcoholic, staples included, are unchanged.
- **AC-4 (unparseable amount)**: When the original line's `amountValue` or `amountUnit` is null ("top up", "a splash"), the swapped line keeps the original measure text and, when `ratio` is not 1, adds the spec 0065 ratio phrase (`SUBSTITUTE_RATIO_PHRASE_KEYS`, nearest step with "about" outside ±0.01). With `ratio` 1, it shows the measure text only.
- **AC-5 (alternatives)**: A swapped line with more than one entry in `naSwaps` shows an "Other options" control listing all of that line's swaps (up to 3) in rank order with name, adjusted amount, and note, the selected one marked, so you can always switch back. Picking one makes it that line's selected swap, and the list, batch panel, allergens, and line actions update. Picks are kept per line (by `lineKey`), so two lines of the same ingredient pick independently. Picks live only in the page's state: they reset when the switch goes off or the page reloads, and they are not in the URL.
- **AC-6 (lines without a swap)**: With the switch on, an alcoholic line with no `naSwaps` keeps its original name and amount and shows one of two labels. "No good swap" appears when its category is not null and `swapsReviewed` is true. "Not checked yet" appears when its category is null or `swapsReviewed` is false. A line is never left unlabeled, and "No good swap" never shows for an unreviewed or unclassified ingredient.
- **AC-7 (result label)**: With the switch on, a header above the list says "Mocktail version" only when every alcoholic line is swapped. Otherwise it says "Lower alcohol version" and "Still contains alcohol: {names}", listing every alcoholic line left without a swap (AC-6), in recipe order, by localized name. Dash sized lines (bitters) count like any other line. The words "mocktail" or "alcohol free" never describe a version that still has an alcoholic line.
- **AC-8 (allergens)**: A selected swap that adds allergens shows the spec 0065 tag naming each allergen in its `allergens` that the original line's `allergens` lacks (a null original counts as none). A swap whose `allergens` is null shows "check allergens". While the switch is on, the page's Allergen section (`AllergenSection`, spec 0043) is computed from the mocktail lines, not the original ones.
- **AC-9 (overlap)**: A selected swap whose ingredient id matches the original ingredient id of another line of the recipe (not counting the line itself) shows the spec 0065 "already in this drink" label. Lines are never merged: two lines that swap to the same ingredient stay two lines, and that alone gives neither of them the label.
- **AC-10 (the page follows the switch)**: With the switch on, each swapped line's pantry and shopping list actions (spec 0036) act on the selected swap's ingredient id, never the original. The batch panel (spec 0035, 0054) scales the mocktail lines. Print (spec 0071) prints the mocktail version with its header and labels, while the switch itself is hidden in print (`print:hidden`). The share action (spec 0071) shares the URL with `?mocktail=1`. Everything else on the page (title, image, rating, comments, recommendations, "Add to party", collections) is unchanged.
- **AC-11 (instructions)**: With the switch on, a one line note shows directly above the instructions: "These steps name the original ingredients. Use your swaps in their place." The instruction text itself is unchanged.
- **AC-12 (mocktails only mode and search engines)**: Mocktails only mode (spec 0063) is unchanged: a recipe that isn't mocktail safe still shows only the notice, so the switch and the mocktail version are never reachable in the mode, with or without `?mocktail=1`. On web, `?mocktail=1` pages keep the original title, metadata, Open Graph card, JSON-LD, and canonical URL (the plain recipe URL, which already carries no query), and the sitemap is unchanged.
- **AC-13 (catalog data)**: Twelve generic non alcoholic ingredients exist as ordinary `ingredients` rows with category `other`, `is_staple` false, and `allergens` null: Non alcoholic gin, Non alcoholic whiskey, Non alcoholic white rum, Non alcoholic dark rum, Non alcoholic tequila, Non alcoholic bitter aperitif, Non alcoholic sweet vermouth, Non alcoholic dry vermouth, Non alcoholic orange liqueur, Non alcoholic sparkling wine, Non alcoholic beer, Non alcoholic aromatic bitters. No brand names. Their names are translated into every supported locale by `translate-catalog`. Before seeding, every ingredient with a null category that is used by a recipe has been run through `classify-ingredients` and reviewed. Every alcoholic ingredient that had `substitutes_reviewed_at` set and no swap rows is reset to null. Then the seed pipeline (spec 0065 AC-13 scripts) proposes, you review, and the apply SQL writes, for each alcoholic ingredient, up to 5 ranked bar swaps plus up to 3 non alcoholic swaps (8 rows at most), and sets `substitutes_reviewed_at`. Notes are translated as in spec 0065 AC-14.
- **AC-14 (database rules)**: `ingredient_substitutes.rank` accepts 1 to 8, unique per ingredient (was 1 to 5). Every other spec 0065 AC-15 rule holds unchanged: no self swap, ratio 0.25 to 4, trimmed notes of 1 to 120 characters, read only for `anon` and `authenticated`. `fetch_recipe_detail` returns, for each line whose category is alcoholic under `public.is_alcoholic_category` (null included), `na_swaps` (up to 3 swaps whose substitute is not alcoholic under the same helper, ascending rank) and `swaps_reviewed`. Lines that aren't alcoholic get `na_swaps` as an empty array and `swaps_reviewed` false. An alcoholic substitute is never returned in `na_swaps`, and the client checks again with `isAlcoholicCategory`.
- **AC-15 (analytics)**: When the user flips the switch (not when the page opens with `?mocktail=1`), the app sends `mocktail_toggled` with `recipe_id`, `enabled` (boolean), `fully_alcohol_free` (boolean), `swapped_count`, `no_swap_count` (lines under AC-6), and `platform`. The counts always describe the mocktail version with the current picks, also when `enabled` is false. Picking an alternative (AC-5) sends `mocktail_alternative_picked` with `recipe_id`, `ingredient_id` (the original), `substitute_ingredient_id`, and `platform`. Both go through the existing PostHog clients (`apps/web/src/analytics/posthog-client.ts`, `apps/mobile/src/analytics/posthog-client.ts`), are skipped when analytics are disabled (`isAnalyticsDisabled` on mobile, the web consent state), and carry nothing else about the user.
- **AC-16 (strings and accessibility)**: Every new string (switch label, header lines, "replaces", "Other options", "No good swap", "Not checked yet", instructions note) exists in all 9 supported locales on both apps. The switch is a real switch with an accessible name and on/off state (web `role="switch"` with `aria-checked`, mobile `accessibilityRole="switch"`). A swapped line reads to a screen reader as "{swap}, replaces {original}, {amount}". The header change is announced politely (`aria-live="polite"` on web, `AccessibilityInfo.announceForAccessibility` on mobile).
- **AC-17 (Quick Build unchanged)**: The Quick Build 86'd banner (spec 0065) keeps its behaviour. Bar swaps take ranks 1 to 5 and non alcoholic swaps ranks 6 to 8, so the banner's top 3 stay like for like, and a non alcoholic swap shows there only when the ingredient has fewer than 3 usable bar swaps. Its 3 item limit, stock filter, and alcohol rule are unchanged. Accepted interim effect: an alcoholic ingredient whose review date the migration resets (AC-13) shows only its 86'd heading, not "No good substitute", until the seed reviews it again.

## Decision

**Chosen option**: Option 1: Reviewed non alcoholic swaps in the existing substitutes table, delivered inside `fetch_recipe_detail`, turned into a mocktail version by one pure function in `packages/shared`.

The recipe detail RPC ships up to 3 ranked non alcoholic swaps per alcoholic line. `buildMocktailVersion` in `packages/shared/src/mocktailVersion.ts` turns the recipe's lines plus the user's picks into mocktail lines, which both apps feed to their existing ingredient list, batch panel, and allergen section.

**Implementation skills**: `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`) · `nextjs-app-router-patterns` (`wshobson/agents`, `.agents/skills/nextjs-app-router-patterns/`) · `react-native-best-practices` (`callstackincubator/agent-skills`, `.agents/skills/react-native-best-practices/`) · `vitest` (`antfu/skills`, `.agents/skills/vitest/`) · `posthog-instrumentation` (`posthog/posthog-for-claude`, `.agents/skills/posthog-instrumentation/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch** (no new tables; the mocktail version is computed at read time, never stored):

| Table | Change | Column / rows | Detail |
|---|---|---|---|
| `ingredients` | 12 seed rows | the 12 names in AC-13 | `category = 'other'`, `is_staple = false`, `allergens = null` (generic products vary by brand, so the honest state is "check allergens"), `substitutes_reviewed_at = null`. Inserted with `on conflict` on the normalized name doing nothing, so the seed can be rerun |
| `ingredients` | data reset | `substitutes_reviewed_at` | set to null where `public.is_alcoholic_category(category)` and the ingredient has no `ingredient_substitutes` rows (a review done before non alcoholic options existed is not a review of them) |
| `ingredients` | data, via script | `category` | null rows used by any recipe are classified by `classify-ingredients` and reviewed before the seed |
| `ingredient_substitutes` | check changed | `rank` | `check (rank between 1 and 8)`, still unique (`ingredient_id`, `rank`) |
| `ingredient_substitutes` | data, via seed | rows | per alcoholic ingredient: up to 5 bar swaps at ranks 1 to 5, then up to 3 swaps to non alcoholic ingredients at ranks 6 to 8 (the apply script tells them apart by the substitute's category). The few hand written thread rows (Build plan step 2) do not set `substitutes_reviewed_at`; the seed replaces them |
| `ingredient_substitute_translations` | unchanged | | notes translated as in spec 0065 |

Relationships are unchanged from spec 0065: an ingredient has 0 to 8 one way swaps (1:N), and each swap has 0 to 8 note translations (1:N). A **non alcoholic swap** is a swap row whose substitute ingredient is not alcoholic under `public.is_alcoholic_category`. There is no flag, so a reclassified ingredient moves in or out automatically.

**State transitions**: none stored. Page state per recipe view: `off` → `on` (switch, or the URL/route param at load) → `off`. Within `on`, each swapped line's selection moves between its `naSwaps` entries (AC-5).

**API surface**:

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `fetch_recipe_detail` (changed RPC, same signature `p_id`, `p_locale`; it `returns table`, and the new keys go inside the existing `ingredients` jsonb column, so the return type is unchanged, `create or replace` works, and the grants stay) | `rpc` | `p_id` uuid (req), `p_locale` text (opt) | existing fields, plus per `ingredients[]` item, ordered by `rank` and limited to 3 in SQL: `swaps_reviewed` boolean and `na_swaps` jsonb array of `{ substitute_ingredient_id, name (localized, English fallback), ratio, note (localized when its translation's `source_note_hash` equals `note_hash`, else English, null when none), category, allergens (text[] or null) }` | unchanged (`anon`, `authenticated`) | unchanged (no row for a missing or hidden recipe) |
| `fetchRecipeDetail(client, id, locale)` (`packages/shared/src/recipes.ts`) | function | unchanged | `RecipeIngredientDetail` gains `swapsReviewed: boolean` and `naSwaps: readonly NaSwap[]` (a missing field reads as `false` and `[]`, failing closed to "no switch"; a swap with a missing or null `category` counts as alcoholic and is dropped) | caller's session | throws the RPC error, as today |
| `isMocktailEligible(recipe)` (new, `packages/shared/src/mocktailVersion.ts`) | pure function | `mocktailSafe`, `ingredients` | boolean (AC-1) | none | none |
| `buildMocktailVersion(input)` (new, same file) | pure function | `ingredients: RecipeIngredientDetail[]`, `picks: Readonly<Record<string, string>>` (`lineKey` → chosen substitute id; unknown ids fall back to the first swap) | `{ fullyAlcoholFree, remainingAlcoholic: { ingredientId, name }[], lines: MocktailLine[] }`. Each `MocktailLine` is a `RecipeIngredientDetail` (for the list, batch, and allergen section) plus `lineKey` (the original line's `sortOrder` as a string, stable and unique per line; used for React keys in the list and batch panel and for picks), `originalIngredientId`, `kind: 'unchanged' \| 'swapped' \| 'no_swap' \| 'not_checked'`, `original` (name, id) when swapped, `alternatives` (the other `NaSwap`s with scaled amounts), `ratioPhrase` (`{ key, approximate } \| null`), `note`, `addedAllergens`, `allergensUnknown`, `alreadyInDrink` | none | none, never throws |
| Web recipe page | server component + client | `searchParams.mocktail` | `initialMocktail` boolean to the client measures component | public | ineligible or other value → original |
| Mobile recipe screen | route | `mocktail` route param | same | public | same |

A swapped `MocktailLine` takes `ingredientId`, `name`, `category`, and `allergens` from the selected swap and sets `isStaple` false; it keeps the original's `sortOrder`, `measure`, and `amountUnit`; `amountValue` and `amountMaxValue` are the original's times `ratio`. Lines of every other kind are the original line unchanged plus the extra fields.

Web state wiring: a page level client `MocktailProvider` (in `apps/web/src/recipes/`) holds on/off and picks, initialized from `initialMocktail`, and wraps `RecipeMeasures`, `AllergenSection`, and the share action in `RecipeDetailHeader`. `RecipeMeasures` renders the switch, header, list, and batch panel, and renders the instructions note (AC-11) right before the `instructions` slot. `AllergenSection` reads the mocktail lines when on. The share action appends `?mocktail=1` on the client when on. Mobile does the same with one screen level state, and the recipe screen is keyed by recipe id so state never carries over; `router.setParams` updates the param without remounting, so picks survive.

The ratio phrase uses the nearest step logic already inside `formatSubstituteAmount` in `packages/shared/src/substitutes.ts`. Export that step helper rather than copying it.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Show switch | Recipe is mocktail safe | `RecipeDetail.mocktailSafe` (spec 0063, from `fetch_recipe_detail.mocktail_safe`) |
| Show switch | Line is alcoholic | `RecipeIngredientDetail.category` through `isAlcoholicCategory` (spec 0066), null counts as alcoholic |
| Show switch | Line has swaps | `RecipeIngredientDetail.naSwaps.length > 0` |
| Initial state | On or off | web `searchParams.mocktail === "1"` read in `page.tsx`; mobile `useLocalSearchParams().mocktail === "1"` |
| Swapped line | Swap name | `naSwaps[i].name`, localized by the RPC from `ingredient_translations` for `p_locale` |
| Swapped line | Original name ("replaces") | the original line's `name` (already localized) |
| Swapped line | Selected swap | `picks[lineKey]` when it matches an entry, else `naSwaps[0]` |
| Swapped line | Amount | original `amountValue` and `amountMaxValue` times `naSwaps[i].ratio`, original `amountUnit`, rendered by the page's existing unit toggle (`RecipeMeasures` toggle unit, `formatAmountInUnit`) |
| Swapped line | Measure text when unparseable | original `measure`, plus the ratio phrase key from the exported 0065 step helper |
| Swapped line | Note | `naSwaps[i].note`, localized and hash checked by the RPC |
| Swapped line | Allergen tag | `naSwaps[i].allergens` minus the original line's `allergens` (null original = none); null swap allergens → "check allergens" |
| Swapped line | Already in drink | selected swap id is in the set of the other lines' original ingredient ids (this line excluded) |
| Line label | "No good swap" or "Not checked yet" | `category` (null → not checked) and `swapsReviewed` (from `ingredients.substitutes_reviewed_at is not null`) |
| Header | Fully alcohol free | every alcoholic line is `swapped` |
| Header | Still contains list | `remainingAlcoholic` from `buildMocktailVersion`, recipe order, localized names |
| Line actions | Ingredient id acted on | the mocktail line's `ingredientId` (the selected swap's) |
| Batch panel | Lines | `buildMocktailVersion(...).lines` passed instead of `recipe.ingredients` |
| Allergen section | Allergens | the mocktail lines' `allergens` |
| Share | URL | `buildRecipeShareUrl` plus `?mocktail=1` when on |
| Analytics | `swapped_count`, `no_swap_count`, `fully_alcohol_free` | counts over `lines` by `kind` (`no_swap` and `not_checked` both count as no swap) |
| Analytics | Platform | the app (`web` or `mobile`) |
| Seed | Non alcoholic candidates for Haiku | the 12 seeded ingredients plus every ingredient whose category is not alcoholic, passed by id in the propose prompt |
| Seed | Swap row cap and ranks | bar swaps at ranks 1 to 5, non alcoholic swaps (substitute category not alcoholic) at ranks 6 to 8, checked by the apply script; rank 1 to 8 in the DB |

**Key invariants**:
- An alcoholic substitute is never offered as a mocktail swap (filtered in SQL, checked again on the client).
- "Mocktail version" and "alcohol free" only describe a result where every alcoholic line is swapped. Null category lines count as alcoholic.
- "No good swap" only shows for a classified ingredient whose swaps were reviewed after the non alcoholic options existed.
- The mocktail transform exists once, in `buildMocktailVersion`, used by both apps for the list, batch panel, allergen section, and analytics counts.
- The mocktail version is computed, never stored. No new table, no user data.

**Security model**:
- Swaps and the new ingredients are public catalog data under the existing RLS: `select` for `anon` and `authenticated`, client writes revoked (spec 0065). Seed, reset, and swap writes only come from SQL you run in the SQL editor.
- `fetch_recipe_detail` keeps its grants, `security` mode, and pinned `search_path`. The new fields expose only catalog data.
- Guests can use the switch, since it's read only. Pantry and shopping list actions keep their current sign in rules.
- Mocktails only mode keeps hiding every recipe that isn't mocktail safe (AC-12). No personal data is involved, so there's no compliance scope. Analytics carry no identifiers beyond PostHog's own distinct id.

**Configuration required**: none new. The seed reuses `ANTHROPIC_API_KEY` and the Haiku 5.5 constant (`claude-haiku-5-5`) already in `propose-ingredient-substitutes.ts`.

**Critical test scenarios**:
- Happy path: a Negroni (gin, sweet vermouth, Campari style aperitif) with reviewed swaps shows the switch. On shows "Mocktail version" with three swapped lines at the adjusted amounts in ml after toggling ml, and the URL gains `?mocktail=1`, verifies **AC-1**, **AC-2**, **AC-3**, **AC-7**.
- Partial: a Manhattan whose aromatic bitters has no reviewed swap shows "Lower alcohol version" and "Still contains alcohol: Angostura bitters", and that line says "No good swap", verifies **AC-6**, **AC-7**.
- Not checked: a line with a null category, or an alcoholic ingredient whose review was reset, says "Not checked yet" and is listed as still containing alcohol, never "No good swap", verifies **AC-6**, **AC-13**.
- Ineligible: a mocktail safe recipe, and an alcoholic recipe with no swaps at all, show no switch, and `?mocktail=1` on them renders the original, verifies **AC-1**, **AC-2**.
- Alternatives: picking the second gin swap updates the line, the batch panel, and the allergen section, and sends `mocktail_alternative_picked`. Reloading resets to the first, verifies **AC-5**, **AC-15**.
- Follows: the shopping list button on a swapped gin line adds Non alcoholic gin, not gin. Print shows the mocktail header. Share includes `?mocktail=1`, verifies **AC-10**.
- Unparseable: "top up" Champagne swapped to Non alcoholic sparkling wine at ratio 1 shows "top up", and at ratio 0.5 adds "half the amount", verifies **AC-4**.
- Allergens and overlap: a swap with null allergens shows "check allergens"; white rum and dark rum swapping to the same ingredient stay two lines with distinct keys, no "already in this drink" label, and independent picks, verifies **AC-5**, **AC-8**, **AC-9**.
- Redirect: an old slug with `?mocktail=1` lands on the canonical slug with `?mocktail=1` kept, and the page's canonical link has no query, verifies **AC-2**, **AC-12**.
- Mocktails only mode: an under age session opening `/recipes/negroni-...?mocktail=1` sees only the notice, verifies **AC-12**.
- Database: inserting rank 9 is rejected, an authenticated client insert into `ingredient_substitutes` is rejected, and `fetch_recipe_detail` never returns an alcoholic substitute in `na_swaps` (SQL check over the whole catalog returns no rows), verifies **AC-14**.
- Quick Build: an 86'd gin with 3 or more usable bar swaps shows those 3 and no non alcoholic swap; with only one usable bar swap, Non alcoholic gin (rank 6) fills a slot, verifies **AC-17**.
- Analytics: opening with `?mocktail=1` sends nothing; flipping on sends one `mocktail_toggled`, verifies **AC-15**.

## Build plan

Tracer Bullet: the first slice runs one real recipe (a Negroni) from hand written swap rows in the database to the switch on the web recipe page, then later slices thicken each piece.

1. Classify the catalog's null category ingredients that recipes use: run `classify-ingredients` on them, review its output, apply. This must land before any "still contains alcohol" list ships, since 113 of these appear in 43 alcoholic recipes, satisfies **AC-13**, **AC-6**.
2. Migration (a file you run in the SQL editor, with a rollback file): insert the 12 non alcoholic ingredients; change the `rank` check to 1 to 8; reset `substitutes_reviewed_at` on alcoholic ingredients with no swap rows; `create or replace` `fetch_recipe_detail` with the same signature, adding `swaps_reviewed` and `na_swaps` (localized, hash checked, alcoholic substitutes filtered by `public.is_alcoholic_category`, up to 3 by rank). In the same apply file, hand write a few swap rows (gin, sweet vermouth, Campari to their non alcoholic counterparts) so the thread has real data. Add a SQL check under `supabase/tests/` that no `na_swaps` entry is alcoholic. Regenerate `database.types.ts`, satisfies **AC-13**, **AC-14**.
3. `packages/shared`: map `naSwaps` and `swapsReviewed` in `fetchRecipeDetail`; new `mocktailVersion.ts` with `isMocktailEligible` and `buildMocktailVersion`, plus types; export the ratio step helper from `substitutes.ts`; unit tests beside the source covering every line kind, picks, ranges, unparseable amounts, allergens, overlap, and the fail closed paths, satisfies **AC-1**, **AC-3** to **AC-9**.
4. Web thin thread: `page.tsx` reads `searchParams.mocktail` and passes `initialMocktail` to a new `MocktailProvider` around the recipe body; `RecipeMeasures` renders the switch, calls `buildMocktailVersion`, and passes the mocktail lines to `IngredientList` (swapped line display, labels, header, `lineKey` keys) and `BatchPanel` (`lineKey` keys). Both redirects keep `mocktail=1`. Add the instructions note. English strings first, satisfies **AC-1** to **AC-4**, **AC-6**, **AC-7**, **AC-11**, **AC-12**.
5. Web thickening: "Other options" control; line actions on the swap id; `AllergenSection` reads the mocktail lines from `MocktailProvider`; allergen and overlap tags; print styling of the header and labels; share URL with the param, satisfies **AC-5**, **AC-8**, **AC-9**, **AC-10**.
6. Mobile parity in `apps/mobile/src/app/recipe/[id]/index.tsx` and `apps/mobile/src/recipes/` (`recipe-measures.tsx`, `ingredient-list.tsx`, `batch-panel.tsx`, `allergen-section.tsx`, `recipe-share-button.tsx`): route param, switch, lines, alternatives, labels, header, instructions note, line actions, batch, allergens, share, satisfies **AC-1** to **AC-11** (mobile).
7. Seed pipeline: extend `propose-ingredient-substitutes.ts` so, for alcoholic ingredients, the prompt also offers non alcoholic candidates and asks for up to 5 bar swaps plus up to 3 non alcoholic swaps; extend `apply-ingredient-substitutes.ts` to accept rank 1 to 8, place bar swaps at ranks 1 to 5 and non alcoholic swaps (by substitute category) at 6 to 8, and reject anything else. You run propose for the ingredients whose `substitutes_reviewed_at` is null, review, and apply. Then run `translate-catalog` for the new ingredient names and swap notes, satisfies **AC-13**, **AC-17**.
8. Finish: `mocktail_toggled` and `mocktail_alternative_picked` on both apps; every new string in all 9 locales on both apps; switch and line accessibility; a check that mocktails only mode still shows only the notice with `?mocktail=1`, satisfies **AC-12**, **AC-15**, **AC-16**.

## Consequences

**Positive**:
- One fetch, no new tables, no new endpoint: the switch is decided on first paint, works for guests, and on web renders on the server.
- Reuses the spec 0065 table, scripts, translations, allergen tags, and ratio phrases, so the review workflow you already know covers it.
- Honest by construction: the alcohol rule fails closed, and "no good swap" is only claimed after a real review.
- The new non alcoholic swaps also help Quick Build bartenders with an 86'd spirit at no extra cost.

**Negative / tradeoffs**:
- Coverage depends on your review: until the seed runs, almost no recipe is eligible, and many lines will read "Not checked yet". The scope's "done when" isn't met by code alone.
- Generic ingredients ("Non alcoholic gin") are less precise than real products, and their allergens are unknown, so every such swap shows "check allergens".
- The recipe detail payload grows for every view (up to 3 small objects per alcoholic line), including for people who never use the switch.
- Instructions still name the original spirits; the note is a workaround, not a rewrite.
- Raising the rank cap to 8 is a schema change to a spec 0065 table, and the apply script's per ingredient delete and insert now replaces both kinds of swap together.
- Lines can show "Not checked yet" for herbs or garnishes that `classify-ingredients` leaves null, until you review them.

**Neutral**:
- `?mocktail=1` pages are views, not new pages: no SEO gain, and no duplicate content.
- Pantry matching, drink ideas, search, the party planner, and collections are untouched. Each could follow later as its own feature.
- The 12 new ingredients become searchable in pantry and shopping list like any other.

## Follow-up

- [ ] Scope candidates kept out of this spec: a search chip for "has a mocktail version", drink ideas that count a non alcoholic swap you own as covering a spirit line, and a mocktail option in the party planner.
- [ ] Revisit generic ingredient allergens if you later add specific non alcoholic products.
- [ ] Feature 97 (drink strength estimate) should show 0 for a fully swapped mocktail version and an estimate for a lower alcohol one, once both exist.
