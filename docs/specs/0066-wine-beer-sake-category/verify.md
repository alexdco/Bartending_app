# Verify: Wine, beer, and sake ingredient category · spec 0066 · updated 2026-11-28
_Steps derived from spec 0066 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## Commands
- [ ] `pnpm --filter @bartendingapp/shared exec vitest run src/ingredientCategory.test.ts` → the seven input truth table passes (spirit, liqueur, wine_beer, null, `unknown_x` true; citrus, other false) → AC-2
- [ ] `pnpm --filter @bartendingapp/shared exec vitest run src/batch.test.ts` → "wine and beer lines" passes: champagne is `normal` under Alcohol only (2 oz × 10 = 20 oz), 1 Corona (each) at 10 servings gives 10, a 1/3 Baileys share stays unscaled → AC-6
- [ ] `pnpm --filter @bartendingapp/shared exec vitest run src/substitutes.test.ts` → "wine and beer swaps" passes: no `wine_beer` swap in an alcohol free recipe, both still offered otherwise, an unknown category fails closed → AC-5
- [ ] The existing batch and substitutes tests pass unchanged with no `wine_beer` rows in play → AC-11
- [ ] `pnpm --filter @bartendingapp/shared exec vitest run src/ingredientClassification.test.ts` → the prompt names wine_beer, its members, fortified wines and bitters as liqueur, the cider rule, and the soft drink list; an override with a matching hash is set with zero Haiku calls on both normal and `--all` runs; a failed batch leaves rows null and the summary prints the count; a failed count read is logged and the run still resolves → AC-7, AC-8, AC-10
- [ ] `pnpm --filter @bartendingapp/import-job exec vitest run src/overrides.test.ts` → `ingredientCategories` accepts normalized keys, rejects `wine`, `Red Wine`, and a double space → AC-8
- [ ] `pnpm --filter @bartendingapp/shared classify-ingredients --overrides <file with {"ingredientCategories":{"Red Wine":"wine_beer"}}>` → prints that the file is invalid and exits 1 before touching the database → AC-8
- [ ] Search the code for `'spirit', 'liqueur'` or `"spirit", "liqueur"` outside `docs/`, `migrations/`, `rollbacks/`, and tests → only `SHOOTER_SHARE_CATEGORIES` in `batch.ts` and the category list in `ingredientCategory.ts` remain → AC-3

## Release order (before any migration)
- [ ] Web deploy on Vercel includes the shared rule, and an EAS Update on the current `runtimeVersion` (see `apps/mobile/app.json`) is confirmed live on the production channel → AC-11
- [ ] Every store build still in use is on that runtime → AC-11 (migration plan risk)

## Database (dashboard SQL editor, after `20261128120000_alcoholic_category.sql`)
- [ ] `supabase/tests/alcoholic_category_check.sql` part 2 report shows PASS for: truth table, constraint, tracer Champagne row, helper grants, based house recipe follows `mocktail_safe_recipes`, standalone house recipe (wine and null false, soda and empty true) → AC-1, AC-2, AC-5
- [ ] Same report: the read only check line lists exactly the rows the spec found (Red Wine, Wine, Beer, Lager, Corona, Cider, Apple Cider, Warmed) before the fix → AC-9 baseline
- [ ] `supabase/tests/mocktails_only_check.sql` report shows PASS for check 5b (mislabeled champagne and null ingredient recipes are not mocktail safe, `fetch_recipe_detail.mocktail_safe` false) and check 8 (nothing alcoholic visible) → AC-4
- [ ] `supabase/tests/mocktails_only_lists_check.sql` report is all PASS → AC-3, AC-4
- [ ] `select pg_get_viewdef('public.mocktail_safe_recipes')` and `mocktail_visible_ingredients` both call `is_alcoholic_category`, no literal category list → AC-3
- [ ] Security advisor shows no new warning for `is_alcoholic_category` (search_path is set) → security model
- [ ] `database.types.ts` regenerated and lists `is_alcoholic_category` under Functions → spec neutral consequence

## Reclassification (after the review list, fix migration, and classifier run)
- [ ] Part 1 of `alcoholic_category_check.sql` returns no rows → AC-9
- [ ] Every row it listed before the fix has an `ingredientCategories` entry, and the fix migration updates exactly those ids → AC-9
- [ ] After `classify-ingredients` (default hash gated run), its last line reads `0 ingredients are still unclassified` and `select count(*) from ingredients where category is null` gives 0 → AC-10
- [ ] Rerun `classify-ingredients --all` on a copy or with a spot check: every overridden row keeps its override category → AC-8

## Value sourcing
- [ ] Alcohol decision: flip one test ingredient between `other`, `wine_beer`, and null inside a transaction and confirm `is_alcoholic_category` and `isAlcoholicCategory` agree each time → value: is this ingredient alcoholic
- [ ] Mocktail safe: a `non_alcoholic` recipe moves out of `mocktail_safe_recipes` the moment one ingredient becomes `wine_beer` or null, and back when it becomes `other` → value: recipe passes
- [ ] Substitute category: in the bar snapshot, `substitutes[].items[].category` for Champagne reads `wine_beer` after the tracer migration → value: substitute category
- [ ] Alcohol free source: catalog recipe uses `alcoholic_status`; a house recipe uses `house_recipes[].alcohol_free` (change a based recipe's base from clean to mislabeled champagne and watch it flip) → value: recipe is alcohol free
- [ ] Batch line category: open a champagne recipe's detail and confirm `ingredients[].category` is `wine_beer` and the Alcohol only scope keeps the line → value: line category
- [ ] Override source: change one `ingredientCategories` entry, run the classifier, and confirm only that row's category follows the file → value: the forced category
- [ ] Fix migration rows: the migration's id list equals the ids looked up from each override's `normalized_name` (both Champagne rows covered) → value: which rows, which category
- [ ] Unclassified count: insert one null ingredient in a test copy, run the classifier with a failing key, and confirm the printed count goes up by one → value: unclassified count

## Acceptance-criteria coverage
- AC-1 constraint check · AC-2 truth table (vitest and SQL) · AC-3 code search, view defs, lists check · AC-4 check 5b and 8 · AC-5 substitutes test and house recipe checks · AC-6 batch test · AC-7 prompt test · AC-8 classifier, schema, and script checks · AC-9 read only check before and after · AC-10 classifier tests and the post run count · AC-11 unchanged tests and release order
