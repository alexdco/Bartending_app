# 0066. Wine, beer, and sake ingredient category

**Date**: 2026-11-28
**Status**: In Progress

## Summary

The ingredient classifier never names wine, beer, cider, or sake. So those ingredients ended up in random categories, and some features treat red wine or beer as alcohol free. This spec adds one new category, `wine_beer`. It replaces five hard coded "is this alcohol" lists with one rule in `packages/shared` and one matching SQL helper. An unclassified ingredient now counts as alcohol everywhere. The bad rows get fixed through a reviewed list that also protects them from later classifier runs. The code ships before the data changes, so installed apps never misread the new value.

## Requirements

**User stories**:
- As a visitor in mocktails only mode, I want any drink with wine, beer, cider, or sake hidden, so I am never shown alcohol by mistake.
- As a bartender making an alcohol free drink, I want swaps that never suggest wine or beer, so the drink stays alcohol free.
- As a home bartender batching a punch, I want champagne and beer counted as alcohol in the "alcohol only" scope, and a count of beer bottles to scale with servings.
- As the catalog owner, I want my category fixes to stay fixed when the classifier runs again.

**Acceptance criteria**:
- **AC-1**: The `ingredients.category` check constraint allows exactly `spirit`, `liqueur`, `wine_beer`, `citrus`, `other`, or null. `wine_beer` holds unfortified still and sparkling wine (including champagne, prosecco, cava), beer of any style (lager, ale, stout, porter, branded beers like Corona or Guinness), hard cider, sake, and mead. Fortified and aromatized wines (vermouth, sherry, port, Lillet, Madeira, Marsala) and bitters stay `liqueur`.
- **AC-2**: There is one alcohol rule: `spirit`, `liqueur`, `wine_beer`, null (not classified yet), and any unknown string count as alcoholic, while only `citrus` and `other` do not. `isAlcoholicCategory` in `packages/shared/src/ingredientCategory.ts` and `public.is_alcoholic_category(text)` return the same result for each of seven inputs (the five values, null, and one unknown string such as `'unknown_x'`). Both `ingredientCategory.test.ts` and `supabase/tests/alcoholic_category_check.sql` pin the same truth table.
- **AC-3**: No live code, live database definition, or SQL check file keeps its own alcoholic category list. `batch.ts` (alcohol only scope), `substitutes.ts`, `mocktail_safe_recipes`, `mocktail_visible_ingredients`, `fetch_bar_service_data`, `supabase/tests/mocktails_only_check.sql`, and `supabase/tests/mocktails_only_lists_check.sql` all go through the shared rule (TS) or the helper (SQL). The only other category set left is the batch shooter share set (AC-6), named for what it is. Old migration files are history and stay as they are. Neither app has any switch on category (checked 2026-11-28), so no app code changes.
- **AC-4**: `mocktail_safe_recipes` excludes every recipe with any ingredient for which `is_alcoholic_category` is true. A recipe labeled `non_alcoholic` that uses a `wine_beer` ingredient (champagne) is not mocktail safe, and neither is one that uses an unclassified (null) ingredient. The staple branch of `mocktail_visible_ingredients` drops staples for which the helper is true. `fetch_recipe_detail.mocktail_safe` keeps agreeing with the view. `supabase/tests/mocktails_only_check.sql` has the mislabeled champagne case and the null case.
- **AC-5**: In an alcohol free recipe, `pickSubstitutes` never offers a `wine_beer` substitute (shown in `substitutes.test.ts`). In `fetch_bar_service_data`, a house recipe built on a base recipe is `alcohol_free` only when that base recipe is in `mocktail_safe_recipes` (so a base mislabeled `non_alcoholic` that uses champagne is not alcohol free). A standalone house recipe has `alcohol_free = false` when any of its ingredients is `wine_beer`, null, or otherwise alcoholic under the helper. A standalone house recipe with no ingredients stays `alcohol_free = true`, as today.
- **AC-6**: In the batch calculator, the "alcohol only" scope includes `wine_beer` lines (`batch.test.ts` shows champagne counts as alcohol). "Except citrus" is unchanged. A plain count (unit `each`) on a `wine_beer` line scales with servings: 1 Corona for 10 servings gives 10. A `wine_beer` line in oz, ml, or cl (2 oz champagne) scales like any other measured line. The shooter share rule (a plain count stays unscaled) applies to `spirit`, `liqueur`, and null only, as before, at both `isShooterShare` call sites.
- **AC-7**: The classifier prompt names `wine_beer` and its members, says that fortified and aromatized wines and bitters are `liqueur`, and applies the ambiguity rule. Any name that may be alcoholic (bare `Cider`, `Apple Cider`) goes to an alcoholic category. Only names that are clearly soft drinks stay `other`: ginger beer, ginger ale, root beer, and anything marked alcohol free, non alcoholic, or 0.0%. The structured output enum is built from the shared `INGREDIENT_CATEGORIES`.
- **AC-8**: `catalogOverrides.json` has an optional `ingredientCategories` map from `normalized_name` to category, and the overrides schema rejects any value not in `INGREDIENT_CATEGORIES`. `classifyIngredients` sets the override category, with no Haiku call, on every ingredient whose `normalized_name` has an entry and whose current category differs. It does this whatever the source name hash says, `--all` runs included, and it updates `category_source_name_hash` to match.
- **AC-9**: After the reclassification, the read only check in `supabase/tests/alcoholic_category_check.sql` (pattern under *Feature design*) returns no rows. Every row it listed before the fix has an `ingredientCategories` entry, and the fix migration sets exactly those rows.
- **AC-10**: Right after the build plan step 7 classifier run, no ingredient is null. This is a check at one point in time, since later community approvals can add new nulls. Every `classifyIngredients` run ends by printing how many ingredients are still unclassified, with a note that they count as alcohol until classified. If reading that count fails, it logs the error and the run still finishes normally.
- **AC-11**: The rollout happens in this order: the TS change ships first (web on Vercel, mobile through an EAS Update), and only then is the fix migration applied. Before any row carries `wine_beer`, the new TS code behaves exactly like today (substitutes and batch already count null as alcohol). The null change in the two mocktail views and in standalone house recipe `alcohol_free` arrives with the first migration, not with the code.

## Decision

**Chosen option**: Option 2: one shared alcohol rule with a reviewed reclassification

Add a single `wine_beer` category, route every alcohol decision through one TS rule and one SQL helper that fail closed on null, fix the mislabeled rows through a reviewed overrides list that the classifier honors, and ship the code before the data.

**Implementation skills**: `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`) · `vitest` (`antfu/skills`, `.agents/skills/vitest/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch**:

| Object | Change | Detail |
|---|---|---|
| `public.ingredients.category` | check constraint widened | Confirm the live name first (`select conname from pg_constraint where conrelid = 'public.ingredients'::regclass and contype = 'c'`; expected `ingredients_category_check`, since 20260915000000 declared it inline). Drop it, then add `ingredients_category_check` as `category is null or category in ('spirit', 'liqueur', 'wine_beer', 'citrus', 'other')`, validated directly (about 500 rows, no `not valid` step needed). No new column. Update the column comment to list the five values |
| `public.is_alcoholic_category(category text) returns boolean` | new function | `language sql immutable`, `set search_path = ''` (the project rule for every function), body `select category is null or category not in ('citrus', 'other')`. That form fails closed on null and on any unknown string. Grant execute to `anon`, `authenticated`, `service_role` (the `security_invoker` views call it for every visitor). The comment says null and unknown values count as alcoholic on purpose |
| `public.mocktail_safe_recipes` | `create or replace view`, same column | the inner `i.category in ('spirit', 'liqueur')` becomes `public.is_alcoholic_category(i.category)`. Grants and revokes repeated as in 20261119140000 |
| `public.mocktail_visible_ingredients` | `create or replace view`, same column | the staple branch becomes `where i.is_staple and not public.is_alcoholic_category(i.category)` |
| `public.fetch_bar_service_data(uuid)` | `create or replace`, same signature | body copied unchanged from `20261123130000_ingredient_substitutes.sql` (confirm it matches the live function first). Two branches of `alcohol_free` change. The based branch becomes `exists (select 1 from public.mocktail_safe_recipes ms where ms.id = br.base_recipe_id)`, and the standalone branch uses `public.is_alcoholic_category(i.category)`. Existing grants and the anon revoke still apply |
| `packages/shared/src/ingredientCategory.ts` (new, exported from `src/index.ts`) | the one TS source | `INGREDIENT_CATEGORIES = ["spirit", "liqueur", "wine_beer", "citrus", "other"] as const`, `IngredientCategory`, `ALCOHOLIC_INGREDIENT_CATEGORIES: ReadonlySet<IngredientCategory>`, `isAlcoholicCategory(category: string \| null): boolean` (null gives true; an unknown string gives true, fail closed). It takes `string` because `BarSubstituteItem.category` is typed as a string |
| `packages/shared/src/batch.ts` | imports the module | `IngredientCategory` is re exported from the new module, so existing imports still work. `ALCOHOL_CATEGORIES` is deleted, and "alcohol only" uses `isAlcoholicCategory`. A new local `SHOOTER_SHARE_CATEGORIES = new Set(["spirit", "liqueur"])` plus null drives `isShooterShare` at both of its call sites |
| `packages/shared/src/recipes.ts` | import change only | imports `IngredientCategory` from `ingredientCategory.ts`, not from `batch.ts` |
| `packages/shared/src/substitutes.ts` | imports the module | `ALCOHOLIC_CATEGORIES` and `isAlcoholicOrUnknown` give way to `isAlcoholicCategory(item.category)` |
| `packages/shared/src/ingredientClassification.ts` | prompt, enum, overrides | imports `INGREDIENT_CATEGORIES` and `IngredientCategory` from `ingredientCategory.ts`. New option `categoryOverrides: Readonly<Record<string, IngredientCategory>>`. Selects `id, name, normalized_name, category, category_source_name_hash`. Overridden rows are set first and left out of the Haiku batches |
| `packages/import-job/src/catalogOverridesSchema.ts` + `catalogOverrides.json` | new optional key | `ingredientCategories: z.record(normalizedNameKey, z.enum(INGREDIENT_CATEGORIES)).optional()`. A key must already be in `normalized_name` form, which is `lower(btrim(regexp_replace(name, '\s+', ' ', 'g')))` (core data model migration). So the refine rejects uppercase, leading or trailing whitespace, any run of two or more whitespace characters, and any whitespace other than a single space. A key with no matching `normalized_name` is printed as a warning, not an error |

No relationship changes. An ingredient still has zero or one category, and recipes reach it through `recipe_ingredients` and `bar_recipe_ingredients` as today.

**State transitions**: none.

**API surface** (no new client endpoint; changed database objects and shared functions):

| Surface | Kind | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `public.is_alcoholic_category` | SQL function | `category text` (nullable) | boolean | anon, authenticated, service_role | none (pure) |
| `public.mocktail_safe_recipes` / `public.mocktail_visible_ingredients` | views | none | `id` | select for anon, authenticated, service_role; RLS through `security_invoker` | none |
| `public.fetch_bar_service_data` | RPC, unchanged shape | `p_bar_id uuid` | same jsonb; only `house_recipes[].alcohol_free` values change | unchanged | unchanged |
| `isAlcoholicCategory` | shared TS | `string \| null` | boolean | n/a | none |
| `classifyIngredients(supabase, anthropic, { reprocessAll, categoryOverrides })` | shared, service role only | overrides map | rows updated; printed summary with the null count | service role key | throws on read failure (as today); batch failures retried then skipped (as today) |
| `pnpm --filter @bartendingapp/shared classify-ingredients [--all] [--overrides <path>]` | script | `--overrides` defaults to `../import-job/src/catalogOverrides.json` | as above | env keys | prints an error and exits 1 when the overrides file fails the schema |

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Any alcohol decision | is this ingredient alcoholic | `ingredients.category` through `isAlcoholicCategory` / `is_alcoholic_category` (AC-2) |
| Mocktail safe | recipe passes | `recipes.alcoholic_status = 'non_alcoholic'` and no ingredient where the helper is true (AC-4) |
| Substitute filter | substitute category | `fetch_bar_service_data` `substitutes[].category`, already returned (spec 0065) |
| Substitute filter | recipe is alcohol free | catalog: `alcoholic_status`; house: `house_recipes[].alcohol_free` from the snapshot (AC-5) |
| Batch scopes and shooter share | line category | `fetch_recipe_detail` `ingredients[].category`, already returned (spec 0022) |
| Classifier override | the forced category | `catalogOverrides.json` `ingredientCategories[normalized_name]` (AC-8) |
| Fix migration rows | which rows, which category | the reviewed `ingredientCategories` entries; the migration updates by `normalized_name` (AC-9) |
| Read only check | suspect rows | the name pattern below, applied to `ingredients.name` |
| Classifier summary | unclassified count | `count(*) from ingredients where category is null`, read after the run (AC-10) |

**Read only check** (in `supabase/tests/alcoholic_category_check.sql`, after the truth table):

```sql
select id, name, category
from public.ingredients
where name ~* '\m(wine|champagne|prosecco|cava|beer|lager|ale|stout|porter|cider|sake|mead|sherry|port|vermouth|lillet|madeira|marsala|bitters|guinness|corona)\M'
  and name !~* '(ginger beer|ginger ale|root beer|non[ -]?alcoholic|alcohol[ -]free|0\.0|vinegar)'
  and category is not null
  and not public.is_alcoholic_category(category);
```

Null rows are excluded here because they already count as alcohol. AC-10 covers them separately. On 2026-11-28 this pattern (before the fix) listed `Red Wine`, `Wine`, `Beer`, `Lager`, `Corona`, `Cider`, and `Apple Cider, Warmed` as `other`. The build reruns it and also scans every `other` row by eye, since a pattern cannot catch every brand name.

**Key invariants**:
- Fail closed: null or any unknown string counts as alcoholic, in TS and SQL alike.
- The TS rule and the SQL helper agree on all six inputs, and the truth tables in both test files are identical. Each file names the other in a comment.
- An override always wins over Haiku, whatever the hash says.
- Learn's `learn_articles.category` (tools, spirits, wine, beer, other) is a separate enum and is not touched.
- Existing payload shapes are unchanged, so no client cache buster is needed.

**Security model**: no new data and no new write paths. The helper is a pure function with execute granted to every role that reads the views. The views stay `security_invoker` and read only, with the 20261119140000 revoke and grant pattern repeated after `create or replace`. `fetch_bar_service_data` keeps its existing grants and authorization checks. Overrides and the classifier run with the service role key only, and nothing reaches a client bundle (`ingredientClassification.ts` stays out of the barrel; `ingredientCategory.ts` has no server dependency, so it can be in it).

**Configuration required**: none.

**Critical test scenarios**:
- Truth table: the seven inputs (including an unknown string) give the same results in vitest and in the SQL check, verifies **AC-2**
- Mislabeled champagne: inside the check transaction, a recipe set to `non_alcoholic` with a `wine_beer` ingredient is not in `mocktail_safe_recipes`, and `fetch_recipe_detail.mocktail_safe` is false; the same holds with a null ingredient, verifies **AC-4**
- Substitutes: an alcohol free recipe with a `wine_beer` substitute ranked first gets it skipped and the next one shown; a house recipe built on a base recipe marked `non_alcoholic` that uses a `wine_beer` ingredient gets `alcohol_free = false`, verifies **AC-5**
- Batch: champagne is in "alcohol only"; `1 Corona` (each) at 10 servings gives 10; `1/3 Baileys` (each, liqueur) stays unscaled, verifies **AC-6**
- Overrides: a row whose hash matches but whose category differs from its override is updated with no Haiku call; a bad override value fails the schema, verifies **AC-8**
- Classifier failure: a batch that fails all retries leaves its rows null, they count as alcoholic, and the summary prints the count, verifies **AC-10**
- Before the data: with the new code and no `wine_beer` rows, existing batch and substitute tests pass unchanged, verifies **AC-11**

## Build plan

Tracer Bullet: the first two slices carry one real row (Champagne) from the shared rule through the database to every consumer. Then the full reclassification and the classifier get thicker.

1. `packages/shared/src/ingredientCategory.ts` plus `ingredientCategory.test.ts` (the truth table); wire `batch.ts` (alcohol only scope, separate shooter share set, re export `IngredientCategory`) and `substitutes.ts` to it; add the champagne, beer count, and wine swap tests to `batch.test.ts` and `substitutes.test.ts`, satisfies **AC-2**, **AC-3**, **AC-5**, **AC-6**, **AC-11**
2. Ship that code first: deploy web, publish an EAS Update for mobile on the current runtime version, and confirm the update is live before going on, satisfies **AC-11**
3. Migration `<ts>_alcoholic_category.sql` (a file you apply in the dashboard SQL editor, with `supabase/rollbacks/<ts>_alcoholic_category_down.sql`). It runs in one `begin; … commit;`, in this order: widen the constraint, create `is_alcoholic_category`, `create or replace` both views, `create or replace` `fetch_bar_service_data`, then as the tracer row set the ingredient named exactly `Champagne` (by `id`) to `wine_beer`. Add `supabase/tests/alcoholic_category_check.sql` (truth table plus the read only check), add the champagne and null cases to `mocktails_only_check.sql`, and switch the hard coded lists in `mocktails_only_check.sql` and `mocktails_only_lists_check.sql` to the helper. Run the security advisor, regenerate `database.types.ts`, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-5**
4. Classifier: the new prompt and enum, the `categoryOverrides` option (pure helper `applyCategoryOverrides` tested beside the source), the end of run null count, the `ingredientCategories` schema key, and both callers (`packages/import-job/src/index.ts`, `importCustomRecipes.ts`, and the `classify-ingredients.ts` script with `--overrides`) passing the map, satisfies **AC-7**, **AC-8**, **AC-10**
5. Review list: run the read only check and list every `other` row; you mark each row's correct category; record them as `ingredientCategories` entries (Champagne included), satisfies **AC-9**
6. Fix migration `<ts>_wine_beer_reclassify.sql` that updates exactly the reviewed rows, keyed by `id` (looked up from each override's `normalized_name` when the file is written; two different Champagne rows exist). Its rollback file holds the literal `(id, old_category)` pairs captured by a select just before apply. It does not touch `category_source_name_hash` (SQL cannot compute it), so overrides keep those rows correct on later runs. Apply it, then rerun the read only check (no rows), satisfies **AC-9**, **AC-11**
7. Only after step 6 is applied, and only with the step 4 code (override aware), run `classify-ingredients` (the default hash gated run picks up the 110 null rows); review its output against the read only check and add an override for any miss; confirm the null count is 0, satisfies **AC-7**, **AC-10**

## Consequences

**Positive**:
- One place decides "is this alcohol", so the next category or feature (the ABV estimate, feature N-05) cannot forget wine again.
- Mocktails mode, substitutes, and batch now agree on null, in the safe direction.
- Hand fixes survive any classifier run, and they live in reviewed source.

**Negative / tradeoffs**:
- A newly approved community recipe whose ingredients are new is hidden from mocktails mode until the next classifier run, even if it really is alcohol free.
- Fail closed reads `Apple Cider, Warmed` as alcohol, so a US style hot apple cider recipe is not mocktail safe unless you add an override.
- Two code paths (TS and SQL) still encode the rule. Only the test truth tables keep them in step, not a single generated source.
- A mobile binary that never takes the EAS Update reads `wine_beer` as not alcoholic in substitutes and batch until it updates.

**Neutral**:
- `fetch_bar_service_data` is copied again in full. The next spec that touches it has to start from this migration.
- `database.types.ts` gains the helper in its function types. Check constraints do not appear in the generated types, so `IngredientCategory` stays hand written in the shared module.

## Migration plan

**Strategy**: code first, then data (expand, then migrate)
**Phases**:
1. Ship the TS change to web and mobile (build plan 1 and 2). Nothing in the database has changed yet.
2. Apply `<ts>_alcoholic_category.sql`: constraint, helper, views, snapshot function, and the one tracer row (build plan 3).
3. Apply `<ts>_wine_beer_reclassify.sql` with the reviewed rows, then run the classifier on the nulls (build plan 6 and 7).
**Rollback**: phase 3 rollback writes back the captured `(id, old_category)` pairs. Phase 2 rollback runs in one transaction: `create or replace view` both views with their 20261119140000 bodies (that file uses plain `create view`, so do not copy it as is), `create or replace` `fetch_bar_service_data` with its 20261123130000 body, and only then drop the helper (the views depend on it). It narrows the constraint last, and only after phase 3 is rolled back and the tracer Champagne row is set back to `spirit`. Phase 1 is reverted by a normal deploy.
**Risks**: `fetch_bar_service_data` may have drifted live from its migration file (compare before copying). Narrowing the constraint fails while any `wine_beer` row exists, so roll back in reverse order. An EAS Update reaches only builds on the same runtime version, so before phase 2, check `runtimeVersion` in `apps/mobile/app.json` and confirm that every store build still in use is on the production channel with that runtime. A build on an older runtime keeps the old lists until the user installs a new binary.

## Follow-up

- [ ] The ABV and standard drinks estimate (feature N-05) can build on `wine_beer` once this is `done`.
- [ ] Consider classifying new ingredients at community recipe approval time if hidden mocktails become a real complaint (rejected for now, see rationale).
