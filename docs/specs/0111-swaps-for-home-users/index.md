# 0111. Ingredient swaps for home users

**Date**: 2026-12-29
**Status**: In Progress

## Summary

Home users now see ingredient swaps in two places. On a recipe page, each ingredient you don't have shows up to three reviewed swaps, with the ones already in your pantry listed first. In drink ideas, a missing ingredient you can swap for one you own reads like "Lime Juice (you have Lemon Juice)". Both reuse the existing swap table (spec 0065) through payloads the apps already load: no new table, no new request. Matching and ranking stay exactly as they are. The swap table is nearly empty today (6 of 1,091 ingredients reviewed), so this feature also seeds and reviews the 100 most used ingredients, after the pending mocktail seed (spec 0076).

## Requirements

**User stories**:
- As a home user on a recipe page, I want to see what I can use instead of an ingredient I don't have, so I can still make the drink tonight.
- As a home user, I want swaps already in my pantry to stand out, so I know I can make the drink without shopping.
- As a home user browsing drink ideas, I want to see when a missing ingredient can be replaced by something I own, so I pick drinks I can really make.
- As a home user making a mocktail, I want swaps that never add alcohol.
- As the catalog owner, I want the most used ingredients reviewed, so swaps show up on most recipes.

**Acceptance criteria**:
- **AC-1**: `fetch_recipe_detail` gives every ingredient line a new `swaps` array. When the line's ingredient has `substitutes_reviewed_at` set, it holds every `ingredient_substitutes` row for that ingredient in ascending `rank` (up to 5). Each item has `substitute_ingredient_id`, `name` (localized to the call's locale, English fallback), `ratio`, `note` (the translation when its `source_note_hash` matches `note_hash`, else English, null when none), `category`, and `allergens`. An unreviewed ingredient and a staple line get `[]`. Every existing field, `na_swaps` included, is unchanged. The function keeps its signature.
- **AC-2**: A line counts as **lacking** when the pantry has loaded with at least one item, the line is not a staple, and its ingredient is not in the pantry, using the same pantry list the line's "In pantry" button reads. A lacking line with at least one displayable swap (AC-3) shows an open swap block under the line with up to 3 swaps. Swaps in your pantry come first, in rank order, then the rest in rank order. Each owned swap is marked "In your pantry". A line in your pantry shows no swap block.
- **AC-3**: A swap is displayable unless the alcohol rule removes it. The rule applies on a catalog recipe with `alcoholic_status = 'non_alcoholic'`, and on any line while mocktail mode is on. Under the rule, swaps whose category is `spirit`, `liqueur`, or null are dropped (`isAlcoholicCategory`, the spec 0065 AC-6 rule). A line with reviewed swaps but none displayable shows nothing. A reviewed ingredient with zero swaps also shows nothing: home users never see a "no good substitute" line.
- **AC-4**: Each listed swap shows its localized name, its adjusted amount, its note when there is one, allergen tags, and the "already in this drink" label. The adjusted amount comes from `formatSubstituteAmount` with the recipe page's single serving unit toggle, under the same rules as spec 0065 AC-3 and AC-4 (ranges, other units, ratio phrases for unparseable amounts). The allergen tags name the allergens the swap adds over the original, or show "check allergens" when the swap's allergens are null (spec 0065 AC-7, `addedAllergens`). The "already in this drink" label shows when the swap is an ingredient of the same recipe (spec 0065 AC-8). Strings the Quick Build banner already has are reused.
- **AC-5**: While the pantry query is still loading (including before the session is ready, and the server render on web), no swap block or toggle shows. When the pantry has loaded empty, or its query failed, every non staple line with at least one displayable swap shows a closed "Swaps (N)" toggle, where N is the number that would be listed (up to 3). Opening it shows the AC-2 block, with no "In your pantry" marks when the pantry failed. The open or closed state is not saved. Once the pantry loads with at least one item, the page follows AC-2. The recipe never waits on the pantry or on swaps to render. The recipe page uses `usePantry()` exactly as it is, so in mocktails only mode (spec 0063) it reads the same visible rows the "In pantry" button reads.
- **AC-6**: "Mocktail mode on" means the recipe page's mocktail version is on: `useMocktail()?.version !== null` (enabled and eligible, spec 0076), with no provider counting as off, on both apps. While it is on, an alcoholic line shows only its existing non alcoholic picker and no home swap block, and a non alcoholic line still follows AC-2 and AC-5 under the alcohol rule. While it is off, AC-2 and AC-5 apply to every line, alcoholic lines included.
- **AC-7**: Swaps are information only. They never change the line's name or amount, the batch panel, the shopping list and pantry buttons, Make it mode, party plans, the JSON-LD, or the strength estimate. The swap block and toggles are hidden when printing. Recipe version lines (specs 0083, 0097) get no swap block.
- **AC-8**: In `match_recipes_to_pantry`, each item of `missing_ingredients` gains an optional `owned_swap` `{ id, name }`, in both the original list (`recipe_missing`) and the mocktail list (`mock_missing_ingredients`), whichever the row's chosen version returns. It is the lowest ranked swap of that missing ingredient (ranks are 1 to 5 by the table's own check, so it is always one the recipe page could list) that meets every rule below:
  - it is in the caller's pantry, and the pantry row counts under the function's existing visibility rule for mocktails only mode;
  - the missing ingredient has `substitutes_reviewed_at` set;
  - it is not itself an ingredient of the same recipe, because owning a bottle the drink already needs does not free another line;
  - it is never a `spirit`, `liqueur`, or null category ingredient when the row's `version` is `mocktail`, the recipe is `non_alcoholic`, or `mocktails_only` is on. On the mocktail list this is decided per missing line, independent of the existing owned swap defaults that cover alcoholic lines.

  `name` is localized with the `locale` argument, English fallback. With no such swap the key is absent. For the same pantry, gear, taste profile, and arguments, the rows returned, their order, `missing_ratio`, `missing_tools`, `missing_glass_family`, `hidden_by_gear`, and paging are identical to today.
- **AC-9**: On the web drink ideas page, the web homepage ideas carousel, the web pantry page's drink ideas, the mobile drink ideas section, and the mobile homepage carousel, a missing ingredient with an `owned_swap` reads as the localized "{missing} (you have {swap})". The existing cap (`MISSING_INGREDIENTS_DISPLAY_CAP`, 3, in `packages/shared/src/drinkIdeas.ts`, reused and not copied) counts ingredients, so a label never pushes another name into "+N more". Missing ingredients with no `owned_swap` read as today. The mobile `recipe-card`'s hardcoded English "Missing: " prefix becomes a localized string in this feature, so the whole line reads in one language.
- **AC-10**: Every new string (the block heading, the "Swaps (N)" toggle, "In your pantry", "{missing} (you have {swap})", and the mobile "Missing: {names}" line) exists in all 9 supported locales on both apps, covered by the existing key coverage tests.
- **AC-11**: The recipe page sends `home_swaps_shown` once per mounted recipe page per recipe, the first time at least one open swap block renders. It carries `lines_with_swaps` (lines rendering an open block at that moment), `owned_swap_lines` (of those, lines listing at least one owned swap), `mocktail_mode` (boolean, AC-6), and `platform` (the same values `substitutes_shown` sends). The counts are frozen when it fires: later unit toggles, mocktail toggles, refetches, locale changes, and pantry changes never send it again. Opening a closed toggle sends `home_swaps_opened` with `ingredient_id` and `platform`, once per line per mount, deduped by the line key (the line's `sortOrder`), because one ingredient can appear on two lines. Both events go through the existing PostHog clients and are registered in `packages/shared/src/analytics.ts`. They are skipped when analytics are disabled (mobile `isAnalyticsDisabled`, the web consent state), and they carry nothing about the user or their pantry beyond PostHog's own distinct id.
- **AC-12**: `propose-ingredient-substitutes` gains `--top n`. It first drops staples, reviewed ingredients (`substitutes_reviewed_at` set), and admin edited ingredients. It then proposes for the `n` remaining ingredients used in the most catalog recipes, so `--top 100` always yields 100 when that many remain. The count is distinct `recipe_id` in `recipe_ingredients` over `recipes` with `deleted_at is null` (the same filter `match_recipes_to_pantry` uses), ties broken by `ingredients.name`. `--top` cannot be combined with `--all`, `--include-admin`, or `--limit`; the script exits with a message if it is. The run happens only after the spec 0076 mocktail seed is applied, so no ingredient is reviewed twice. That order is a manual checklist step, not enforced by the script. You run `--top 100`, review the file, apply it with the existing apply script in the SQL editor, then run `translate-catalog` for the new notes. The feature is done when that apply and translation have run.
- **AC-13**: Quick Build, the Service menu hint, the mocktail picker and mocktail version, the swap admin page, and `fetchQuickBuildRecipeDetail` behave exactly as before. The persisted Quick Build cache keeps working with no persister buster change, because the new field is additive and older cached payloads map to `swaps: []`.

## Decision

**Chosen option**: Option 1: Extend the two existing read paths, with labels only.

`fetch_recipe_detail` ships each line's reviewed swaps, and `match_recipes_to_pantry` names an owned swap per missing ingredient. One pure function in `packages/shared` decides what each recipe line shows. Nothing changes which drinks match or how they rank.

**Implementation skills**: `supabase-postgres-best-practices` (`supabase/agent-skills`, `.claude/skills/supabase-postgres-best-practices/`) · `react-native-best-practices` (`callstackincubator/agent-skills`, `.claude/skills/react-native-best-practices/`) · `nextjs-app-router-patterns` (`wshobson/agents`, `.claude/skills/nextjs-app-router-patterns/`) · `vitest` (`antfu/skills`, `.claude/skills/vitest/`) · `posthog-instrumentation` (`posthog/posthog-for-claude`, `.claude/skills/posthog-instrumentation/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch**: no new table, column, or constraint. The feature reads the existing spec 0065 tables:

| Table | Used for |
|---|---|
| `ingredient_substitutes` | swap rows (`rank`, `ratio`, `note`, `note_hash`) |
| `ingredient_substitute_translations` | note translations, shown only while `source_note_hash = note_hash` |
| `ingredients` | `substitutes_reviewed_at` (reviewed gate), `category` (alcohol rule), `allergens`, `is_staple` |
| `ingredient_translations` | swap names |
| `pantry_items` | owned swaps (the caller's rows, as today) |

The changes are output shapes only: one new key per recipe line (`swaps`) and one optional key per missing ingredient (`owned_swap`). Both are `jsonb`, so `database.types.ts` does not change shape. Regenerate it anyway to confirm.

**State transitions**: none. A recipe line's display state is derived on each render (below), never stored.

**Recipe line display state** (derived by `homeSwapDisplay`, in order, first match wins):

| Condition | Shows |
|---|---|
| staple line, or a version line | nothing |
| mocktail version on and the line is alcoholic | the existing 0076 picker only |
| no displayable swaps | nothing |
| pantry loading | nothing (AC-5) |
| pantry loaded with ≥1 item and the ingredient is in it | nothing |
| pantry loaded with ≥1 item and the ingredient is not in it | open block (AC-2) |
| pantry loaded empty, or failed | closed "Swaps (N)" toggle (AC-5) |

**API surface**:

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `fetch_recipe_detail` (changed, `create or replace`, same signature) | `rpc` | `p_id` uuid, `p_locale` text (unchanged) | unchanged plus per line `swaps` jsonb (AC-1) | unchanged (anon and authenticated read) | unchanged |
| `match_recipes_to_pantry` (changed, `create or replace`, same signature) | `rpc` | unchanged (`max_ratio`, `page_limit`, `page_offset`, `locale`, `mocktails_only`, `use_gear`) | unchanged plus optional `owned_swap` `{id, name}` in each `missing_ingredients` item (AC-8) | unchanged (caller's own pantry) | unchanged |
| `fetchRecipeDetail` (changed, `packages/shared/src/recipes.ts`) | function | unchanged | `RecipeIngredientDetail.swaps: readonly HomeSwap[]`, mapped by a new `toHomeSwaps` that fails closed (malformed → `[]`) | caller's session | throws as today |
| `fetchDrinkIdeaMatches` (changed, `drinkIdeas.ts`) | function | unchanged | `MissingIngredient.ownedSwap: { id, name } \| null` | unchanged | unchanged |
| `pickHomeSwaps(input)` (new, `substitutes.ts`) | pure | `swaps`, `ownedIds` (set, or null when the pantry is unknown), `recipeIngredientIds`, `excludeAlcoholic`, `originalAllergens`, `limit` (3) | `PickedHomeSwap[]`: name, note, ratio, `owned`, `addedAllergens`, `allergensUnknown`, `alreadyInDrink`, in AC-2 order | none | never throws |
| `homeSwapDisplay(input)` (new, same file) | pure | `isStaple`, `isVersionLine`, `mocktailAlcoholicLine`, `displayableCount`, `pantryState` (`loading` \| `empty` \| `failed` \| `loaded`), `inPantry` | `'none' \| 'mocktail_picker' \| 'open' \| 'collapsed'` | none | never throws |
| `missingIngredientParts(items)` (new, `drinkIdeas.ts`) | pure | `MissingIngredient[]` | the capped list split (`shown`, `remaining`), each shown entry `{ name, ownedSwapName }` | none | none |

`HomeSwap` is `{ substituteIngredientId, name, ratio, note, category, allergens }`, the same shape as `NaSwap` except that `category` may be null or alcoholic. The `pickHomeSwaps` items are built with the existing `addedAllergens` helper, so Quick Build, the admin page, and home swaps agree on allergen tags.

**Recipe card wiring**: each app's `recipe-card` takes `missingIngredients: readonly MissingIngredient[]` in place of `missingIngredientNames`. It formats each entry through `missingIngredientParts` and the new localized `missingWithSwap` string. The five callers that pass missing names today (AC-9) are exactly the ones listed there, and each passes the match's `missingIngredients` straight through. A card rendered with no missing list passes nothing, as today.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Recipe line swaps | Candidate swaps, rank order | `swaps` on the line from `fetch_recipe_detail` (`ingredient_substitutes.rank`) |
| Recipe line swaps | Reviewed gate | `ingredients.substitutes_reviewed_at is not null`, applied in the RPC |
| Recipe line swaps | Swap name, note | localized in the RPC from `p_locale` (`ingredient_translations`, `ingredient_substitute_translations` with the hash check), same as `na_swaps` |
| Lacking state | Pantry contents and load state | `usePantry()` (web `apps/web/src/pantry/use-pantry.ts`, mobile equivalent), the list the "In pantry" button reads |
| Lacking state | Staple | `RecipeIngredientDetail.isStaple` |
| Owned mark, order | Owned swaps | `substituteIngredientId` in the `usePantry()` ingredient ids |
| Alcohol rule | Recipe is alcohol free | `RecipeDetail.alcoholicStatus === 'non_alcoholic'` |
| Alcohol rule | Mocktail mode, line alcoholic | `useMocktail()?.version != null` (null or no provider = off) and `isAlcoholicCategory(line.category)` |
| Pantry state | `loading` / `empty` / `failed` / `loaded` | the `usePantry()` query: pending (or disabled before the session is ready), success with 0 items, error, success with ≥1 item |
| Alcohol rule | Swap is alcoholic | `HomeSwap.category` through `isAlcoholicCategory` (null counts as alcoholic) |
| Adjusted amount | Original amount and unit | `RecipeIngredientDetail.amountValue`, `amountMaxValue`, `amountUnit` |
| Adjusted amount | Display unit | the recipe page's single serving `unit` prop (spec 0035 AC-6) |
| Adjusted amount | Text | `formatSubstituteAmount` then each app's `useSubstituteAmountText` |
| Allergen tags | Added or unknown | `addedAllergens(line.allergens, swap.allergens)` |
| Already in drink | Label | `substituteIngredientId` among the recipe's line ingredient ids |
| Toggle count N | Number listed | `pickHomeSwaps(...).length` (≤ 3) |
| Drink idea label | Owned swap | `missing_ingredients[].owned_swap` from `match_recipes_to_pantry`, computed from the caller's `pantry_items` |
| Drink idea label | Swap name | `ingredient_translations` for the `locale` argument, else `ingredients.name` |
| Drink idea label | Mocktail exclusion | the row's chosen `version`, `recipes.alcoholic_status`, and `mocktails_only`, all already in the function |
| Drink idea label | Recipe line exclusion | the recipe's own `recipe_ingredients` ingredient ids, already joined in the function |
| Drink idea label | Name cap | `MISSING_INGREDIENTS_DISPLAY_CAP` in `drinkIdeas.ts` |
| Drink idea label | Wording | the new `missingWithSwap` string, 9 locales |
| `home_swaps_shown` | Counts | derived from the `homeSwapDisplay` and `pickHomeSwaps` outputs of the rendered lines |
| `home_swaps_shown` | Dedupe key | `recipeId`, held in a ref for the page's mount |
| `home_swaps_opened` | Dedupe key | `recipeId + line sortOrder`, held in a ref for the page's mount |
| Analytics | `platform` | the same constant each app passes for `substitutes_shown` |
| Seed `--top n` | Ingredient ranking | after dropping staples, reviewed, and admin edited ingredients: count of distinct `recipe_id` in `recipe_ingredients` joined to `recipes` with `deleted_at is null`, descending, ties by `ingredients.name` |

**Key invariants**:
- Matching never changes: `owned_swap` is computed after the missing list is final and is never read by the ratio, filter, order, or paging.
- Home users only ever see swaps for reviewed ingredients.
- An alcoholic or unclassified swap never shows on an alcohol free recipe, on any line in mocktail mode, or as a drink idea label for a mocktail match.
- Which swaps show, and in what order, is decided once in `pickHomeSwaps` and `homeSwapDisplay`, used by both apps.
- Swaps are read only. No swap ever rewrites a line or feeds the batch, shopping, party, or strength math.
- The persisted Quick Build payload stays compatible: a missing `swaps` maps to `[]`, and a missing `owned_swap` maps to null.
- Cache behavior is unchanged: `owned_swap` depends on the pantry exactly as matching already does, so the existing pantry mutations' invalidation covers it. No drink ideas query is persisted, and no query key changes.

**Security model**:
- No new grants or policies. `fetch_recipe_detail` reads public catalog tables, as `na_swaps` already does.
- `match_recipes_to_pantry` already reads only the caller's `pantry_items` under its existing `auth.uid()` scoping. `owned_swap` joins the same caller scoped rows, so one user's pantry never shapes another's labels. Keep the function's current `security` mode and pinned `search_path` exactly.
- No personal data leaves the client in analytics beyond counts and an ingredient id. There is no compliance scope.

**Configuration required**: none new. The seed run uses the existing `ANTHROPIC_API_KEY` and the model constant already in `propose-ingredient-substitutes.ts`.

**Critical test scenarios**:
- Happy path: the test account lacks Lime Juice and owns Lemon Juice. A Daiquiri page shows an open block under Lime Juice with Lemon Juice first, marked "In your pantry", at the adjusted amount, and the amount follows the oz/ml toggle. Verifies **AC-1**, **AC-2**, **AC-4**.
- Owned line: the same page shows no block under an ingredient you own. Verifies **AC-2**.
- Empty pantry: a fresh guest sees nothing while the pantry loads, then closed "Swaps (N)" toggles on lines with swaps. Opening one shows the block and sends `home_swaps_opened`. Adding a pantry item switches the page to open blocks. On web, the server rendered HTML has no swap UI at all. Verifies **AC-5**, **AC-11**.
- Recipe line exclusion: you own Lemon Juice, and a drink uses Lemon Juice and is missing Lime Juice. Its drink idea shows no "(you have Lemon Juice)" label. Verifies **AC-8**.
- Alcohol rule: a `non_alcoholic` recipe never lists a liqueur swap. With mocktail mode on, an alcoholic line shows only the 0076 picker, and a non alcoholic lacking line shows no alcoholic swap. Verifies **AC-3**, **AC-6**.
- Reviewed gate: an ingredient with swap rows but null `substitutes_reviewed_at` gets `swaps: []`. A reviewed ingredient with zero rows shows nothing. Verifies **AC-1**, **AC-3**.
- Read only: with a block open, the batch panel, shopping list button, Make it mode, and print preview are unchanged, and the block is not printed. Verifies **AC-7**.
- Drink ideas label: the test account sees "Lime Juice (you have Lemon Juice)" on a drink missing only lime. A mocktail match never labels with a spirit. Verifies **AC-8**, **AC-9**.
- Match parity: for the test account, compare the full `match_recipes_to_pantry` output before and after the migration, with `owned_swap` stripped, for default, `mocktails_only`, and `use_gear` calls. They must be identical. Verifies **AC-8**.
- Name cap: a drink missing 4 ingredients, one with a swap, still shows 3 names plus "+1 more". Verifies **AC-9**.
- Locale: in `es`, swap names, notes, and the label read in Spanish, and a stale note translation falls back to English. Verifies **AC-1**, **AC-10**.
- Analytics: toggling units and refetching the pantry never send a second `home_swaps_shown`, and nothing is sent when analytics are disabled. Verifies **AC-11**.
- Regression: Quick Build's 86'd banner, the Service hint, the mocktail picker, and the admin swap editor behave as before, and an old persisted Quick Build payload with no `swaps` still renders. Verifies **AC-13**.
- Seed: `--top 5` on a fixture DB picks the 5 most used non staple, unreviewed, non admin ingredients in count order. Verifies **AC-12**.

## Build plan

Tracer Bullet: the first slice takes one real reviewed swap from the database to a lacking line on the web recipe page. Later slices widen it to every state, then drink ideas, then mobile, then the seed.

1. **Thin thread, web recipe page.** Write a migration (a file plus a rollback file, which you run in the SQL editor) that does a `create or replace` of `fetch_recipe_detail` from its latest body (`20261228140000_creator_pages.sql`), adding `swaps` per line. Then regenerate the types. In `packages/shared`, add `HomeSwap`, `toHomeSwaps` (fail closed), `swaps` on `RecipeIngredientDetail` (`[]` in `recipeVersions.ts` version lines and for a missing key), and `pickHomeSwaps` with unit tests. In `apps/web/src/recipes/ingredient-list.tsx`, render an English open block for a lacking line. Prove it with the test account on a Lime Juice recipe. Satisfies **AC-1**, **AC-2**, **AC-4**, **AC-13** (old payload mapping).
2. **Web recipe page, every state.** Add `homeSwapDisplay` with unit tests, the closed toggle for an unknown pantry, the alcohol rule for alcohol free recipes and mocktail mode (mocktail wins its alcoholic lines), allergen tags, the "already in this drink" label, `print:hidden`, and no block on version lines. Satisfies **AC-3**, **AC-5**, **AC-6**, **AC-7**.
3. **Drink ideas labels, web.** Write a second migration (file plus rollback, run in the SQL editor) that does a `create or replace` of `match_recipes_to_pantry` from its latest body (`20261226120000_strainer_muddler_gear_drink_ideas.sql`), adding `owned_swap` to both the original and mocktail missing lists. Check in the parity query as `docs/specs/0111-swaps-for-home-users/parity-check.sql` (default, `mocktails_only`, and `use_gear` calls for a given user, `owned_swap` stripped), and run it before and after. Map `ownedSwap` in `fetchDrinkIdeaMatches`, add `missingIngredientParts`, and move the web `recipe-card` to `missingIngredients`, wiring the drink ideas page, the homepage carousel, and the pantry page. Satisfies **AC-8**, **AC-9**.
4. **Mobile parity.** Bring the recipe page block, toggle, and states to `apps/mobile/src/recipes/ingredient-list.tsx` and the recipe screen. Bring the labels to the mobile `recipe-card` (also localizing its "Missing: " prefix), the drink ideas section, and the homepage carousel. Satisfies **AC-2** to **AC-7**, **AC-9**.
5. **Strings and analytics.** Add every new string in all 9 locales on both apps with key coverage tests. Register `home_swaps_shown` and `home_swaps_opened` in `analytics.ts`, sent through both PostHog clients, gated and deduped per mount. Satisfies **AC-10**, **AC-11**.
6. **Regression pass.** Check Quick Build banner, Service hint, mocktail picker and version, admin swap editor, and the persisted Quick Build cache on both apps. Satisfies **AC-13**.
7. **Seed the top 100.** Add `--top n` to `propose-ingredient-substitutes.ts` with tests on the ranking query. Then, once the spec 0076 mocktail seed is applied (a prerequisite you control), you run `--top 100`, review the file, apply it in the SQL editor, and run `translate-catalog` for the new notes. Recheck a few top recipes on both apps. Satisfies **AC-12**.

## Consequences

**Positive**:
- Home users get swaps with no new request and no new table. The data rides on payloads the recipe page and drink ideas already load.
- Matching, ranking, and the unlock ranking parity (feature 123) are untouched, so nothing that works today can drift.
- The same selection and allergen logic as Quick Build keeps swaps reading the same everywhere.
- The top 100 seed also improves Quick Build's 86'd banner and the mocktail picker, which read the same table.

**Negative / tradeoffs**:
- Swaps stay per ingredient, not per recipe, so a swap that suits a sour may read oddly in a stirred drink. The note has to carry that nuance, as in spec 0065.
- Coverage outside the top 100 stays thin, so less common recipes mostly show no swaps.
- The feature cannot finish until you have reviewed both the pending 0076 mocktail seed and the new top 100 file. That is real review time on your side.
- On web, the server render has no pantry, so swap blocks appear only after the pantry loads. That causes a small layout shift on lacking lines, but no flash of toggles that then disappear.
- New users with an empty pantry get toggles on every line that has swaps, the busiest version of the page, for the users with the least data.
- Each recipe payload grows by up to 5 swaps per line (a few hundred bytes). `match_recipes_to_pantry` gains one small lookup per missing ingredient, which is bounded because `max_ratio` keeps the missing lists short.
- A label only design means a drink you could make with a swap still sits lower in drink ideas than one you can make outright.
- Changing `recipe-card` from names to `MissingIngredient` items touches every caller on both apps.

**Neutral**:
- Two `create or replace` migrations, applied by you in the SQL editor, with no schema change.
- No persister buster bump.
- Recipe version pages and recommendation rows show no swaps yet.

## Migration plan

**Strategy**: no data migration. Two function replacements with the same signatures, each with a rollback file that restores the previous body.
**Phases**:
1. `fetch_recipe_detail` replacement (slice 1). Old clients ignore the new key.
2. `match_recipes_to_pantry` replacement (slice 3), with the parity check run before and after.
**Rollback**: run the matching rollback file in the SQL editor. Clients map a missing `swaps` to `[]` and a missing `owned_swap` to null, so they keep working on the old functions.
**Risks**: these functions have been replaced by many later specs. Building from anything but the latest body would silently undo a later feature (gear, mocktail versions, creator pages). Copy from the migrations named in the Build plan, and diff before you run.

## Follow-up

- [ ] Prerequisite: review and apply the spec 0076 mocktail seed before the top 100 run (AC-12).
- [ ] Swap aware matching ("drinks I can make with swaps"), if users ask for it. It needs the shared matching CTE (feature 123) first.
- [ ] Swaps on recipe version pages and in taste recommendations rows, as separate features.
- [ ] Grow the seed past the top 100 if `home_swaps_shown` shows people use swaps.
- [ ] The import job could flag new ingredients with null `substitutes_reviewed_at` (already a spec 0065 follow up).
