# 0096. Strength data upkeep

**Date**: 2026-12-16
**Status**: In Progress

## Summary

This keeps the drink strength estimate (spec 0078) honest over time and raises how many recipes it covers. First, a database trigger clears an ingredient's reviewed ABV and volume role whenever its category moves across the alcoholic line, so the existing propose script picks it up for review again. Second, a one time measure review pass fixes the 57 catalog recipes whose alcoholic lines have no usable amount: the shared measure parser learns a few general patterns, and a reviewed file writes the rest as measures with a bracketed volume (like `1 bottle (330 ml)`). Lines that truly have no fixed amount get a reviewed "no estimate" mark, and the recipe page then says so plainly instead of "Not enough data".

## Requirements

**User stories**:
- As the catalog owner, I want a reclassified ingredient to lose its old reviewed strength on its own, so a stale number can never feed an estimate.
- As a reader, I want popular drinks like a Mimosa, a B-52, or a Sangria to show a strength estimate, not "Not enough data".
- As a reader, when a drink really has no fixed amount, I want the page to tell me that, so I know the gap is not missing work.
- As the catalog owner, I want every measure change in this pass reviewed by me in a file before it is applied, so the estimate still rests on data I checked.

**Acceptance criteria**:

- **AC-1 (reclassification trigger)**: A `BEFORE UPDATE OF category` trigger on `public.ingredients` (`ingredients_clear_strength_on_reclass`, function `public.clear_strength_on_reclass()`, `set search_path = ''`) sets `abv`, `volume_role`, and `strength_reviewed_at` to null when the category crosses the alcoholic line: `old.category is distinct from new.category` and (`old.category is null` or `new.category is null` or `public.is_alcoholic_category(old.category) <> public.is_alcoholic_category(new.category)`). A move within one side (spirit to liqueur, citrus to other) keeps all three values. An update that doesn't change `category` never fires it. It applies to every writer (the classify script, the admin category edit, migrations), with no app code change. When one statement sets a crossing category together with strength values, the trigger wins and the values end null (no writer does this today: `apply_ingredient_strength` and `admin_set_ingredient_strength` never set `category`; confirm the classify script and the admin category edit never write `abv` or `volume_role` in the same statement). The same migration runs a one time backfill that sets all three to null on any row where `abv` is set on a non alcoholic category or `volume_role` is set on an alcoholic or null category, and reports the count. The cleared ingredient matches the existing propose script's filter (`category is not null and strength_reviewed_at is null`), so the next `propose-ingredient-strength.ts` run includes it.
- **AC-2 (parser upgrades)**: `parseMeasure` in `packages/shared/src/units.ts` gains four general rules, applied everywhere it is used (import, admin save, community submit, reparse):
  1. The glyphs `⅙` (1/6) and `⅚` (5/6) join `UNICODE_FRACTIONS`.
  2. A measure that starts with `dash`, `dashes`, `splash`, `splashes`, `drop`, or `drops` (any case) and has no number before it, followed by the end or by a comma or space and other words, parses as 1 of that unit (`Dash` and `Dash, to garnish` give 1 dash).
  3. **Dual volume**: two volume amounts joined by `/`, with or without spaces (`70ml/2fl oz`, `1 oz / 30 ml`), parse as the first one. Both sides must read as a number plus a unit in `VOLUME_UNITS`, and exactly one of the two units must be metric (`ml`, `cl`, `dl`, `l`): a dual volume is one amount written in two measuring systems. The second amount need not agree numerically with the first. The glued form is split at the `/` that follows a volume unit, so the existing `SECOND_AMOUNT_AFTER_UNIT` guard and the unit token split change only for this case. `1 oz/2 shots` (neither side metric) and `30 ml/3 cl` (both metric) stay null, and a bare fraction like `1/2 oz` is unaffected. Every `VOLUME_UNITS` member other than the four metric ones is non metric (`1 tsp / 5 ml` and `1 shot / 30 ml` give the first amount), and `fl oz` reads as oz on either side (`2fl oz/60ml`). A range on either side (`1-2 oz / 30-60 ml`) or a third amount (`1 oz / 30 ml / 2 tbsp`) gives null; words after the second amount are ignored, as for a single amount (`1 oz / 30 ml Gin` gives 1 oz). When the dual parse is null, the bracket rule (rule 4) still runs, so `1 oz/2 shots (60 ml)` gives 60 ml. For the AC-3 rule tag, a dual volume is tagged `dualVolume` even when its first amount uses a new glyph (`⅙ oz / 5 ml`).
  4. **Bracket rule**: when the main parse gives null, and the measure ends with exactly one parenthesized group (nothing after the `)` but spaces) whose whole content parses (by `parseMeasure` itself, with no trailing words) to a unit in `VOLUME_UNITS`, single or range, the line takes that volume. The bracketed volume is the whole line's volume, not a per unit size (`2 bottles (1500 ml)` is 1500 ml). It never overrides a non null main parse. `2 (1.5 oz) jiggers` (text after the bracket), `1 large lemon (2 oz juice)` (trailing word inside), and two or more brackets all give null.
  Each rule has unit tests, including a negative for every rule (`2 dashes` unchanged, `1 oz (to taste)` stays 1 oz, `1 slice (5 ml)` stays 1 slice, `1/2 oz` unchanged, `1 oz/2 shots` null, `2 (1.5 oz) jiggers` null).
- **AC-3 (reparse rerun)**: After AC-2 lands, run `reparse-measures.ts --dry-run`. The dry run lists every changed row in full (recipe, ingredient, measure, old and new amounts), not only a sample, and tags each with the AC-2 rule that changed it. Review the list (it includes community recipes using the same patterns, which is intended), then run it for real. A second run changes zero rows.
- **AC-4 (line mark)**: `recipe_ingredients` gains `no_measure_reviewed_at timestamptz null`: a person reviewed this line and it truly has no fixed amount. `fetch_recipe_detail` (recreated from its newest definition) returns `no_measure_reviewed boolean` per line (`no_measure_reviewed_at is not null`), and `RecipeIngredientDetail` gains `noMeasureReviewed: boolean`, read by the existing row mapper (missing reads as false). In `StrengthLine` the field is optional (`noMeasureReviewed?: boolean`, absent means false), so existing fixtures and callers keep working. Admin recipe saves delete and reinsert lines, so an admin edit drops the mark; the line then reappears in the review list (AC-6).
- **AC-5 (new estimate state)**: `StrengthState` gains `noEstimate`. `estimateStrength` checks, in order: (1) `none` as today; (2) `insufficient` when any line has a null category, any alcoholic line has a null `abv`, or any alcoholic line has no usable volume **and** `noMeasureReviewed` is false; (3) `noEstimate` when any alcoholic line has no usable volume and `noMeasureReviewed` is true; (4) `drinksOnly`, (5) `full`, and the 0 ml final guard, all as today. The mark is read only on alcoholic lines with no usable volume, and is ignored everywhere else (a marked line that gains a volume, for example through a later parser rule, counts as measured). `noEstimate` uses the empty shape (`emptyEstimate` widens to `"none" | "insufficient" | "noEstimate"`: null `abv`, `drinks`, and `grams`); `strengthInfo` gives it `showPartSize` false and a null `noAbvReason`, like `insufficient`. Every switch or comparison on `StrengthState` in `packages/shared` and both apps handles `noEstimate`, with an exhaustiveness check where one exists.
- **AC-6 (review file)**: `packages/shared/scripts/list-measure-review.ts` reads every line of every recipe with a null `credit` (catalog and admin, the estimate's scope), keeps the alcoholic lines (non null category, `isAlcoholicCategory`) where `usableVolume` is null and the mark is null, and writes `packages/shared/scripts/measure-review.json` through `review-file.ts`. This file is committed as the record of the pass (check `.gitignore` and add an exception if review files are ignored). Each row has `recipeId`, `recipeName`, `ingredientId`, `ingredientName`, `category`, `expectedMeasure` (the current measure, possibly null), and fields left for you: `action` (`measure`, `noMeasure`, or `adminEdit`), `newMeasure` (required for `measure`, absent otherwise), `reason` (one line, required on every row), and `note` (required for `adminEdit`: what to fix by hand). The script suggests no values; you fill every row. A rerun lists only lines still unmeasured and unmarked, so fixed, marked, and hand fixed lines drop out. The validation module `packages/shared/src/measureReview.ts` (zod, kept out of the index barrel) rejects duplicate (recipe, ingredient) pairs, a `measure` action whose `newMeasure` doesn't give a usable volume through `parseMeasure` plus `usableVolume`, a `newMeasure` equal to `expectedMeasure`, a missing `reason`, a missing `note` on `adminEdit`, and any row with no action.
- **AC-7 (apply)**: `apply-measure-review.ts` (`--dry-run` supported) validates the file again, computes the amounts for each `measure` row with the shared `parseMeasure`, and calls `apply_measure_review(fixes jsonb)` with the `measure` and `noMeasure` rows (`adminEdit` rows are only reported). The RPC (`security definer`, `set search_path = ''`, `service_role` only) runs in one transaction and fails whole on any unknown (recipe, ingredient) pair, any recipe with a non null `credit` or a non null `deleted_at`, or any row whose stored `measure` is not the row's `expected_measure` (null safe compare, so an edit made after the list was written is never overwritten). For a `measure` row it updates `measure`, `amount_value`, `amount_max_value`, and `amount_unit` on that exact line in place, clears `no_measure_reviewed_at`, and deletes that line's `recipe_ingredient_translations` rows. For a `noMeasure` row it sets `no_measure_reviewed_at = now()` and leaves the measure and translations alone. For every touched recipe whose `source` is `catalog`, it sets `admin_locked_at = coalesce(admin_locked_at, now())`, so an import cannot revert the fix (spec 0056). Admin sourced recipes are not locked. The returned `locked` counts catalog recipes the call touched (newly locked or already locked). The admin "reset to source" action clears the lock and would bring back the import's measure; that is accepted, and the list script shows such lines again.
- **AC-8 (retranslation)**: After apply, run `translate-catalog.ts`, which already fills missing `recipe_ingredient_translations` rows (`needsRecipeTranslation` in `catalogTranslation.ts`). Until then, those lines show the English measure in other locales (the existing fallback). Translated measure text is display only: amounts always come from the English measure and are never parsed from a translation, so a translation that rewrites the bracket can't change the estimate. Spot check a few translated bracketed measures in review.
- **AC-9 (bracket volumes in the review)**: Bottles and cans, layered shot fractions, and sparkling top ups get a reviewed volume in brackets: for example `1 bottle (330 ml)`, `1/3 (15 ml)` sized to the drink's shot glass, `Top up (90 to 120 ml)` sized to the glass. Rows in the file that need judgment (generic "bottle", glass sized top ups) carry a one line `reason` you fill. These lines then display as converted amounts ("330 ml", "3 to 4 oz") and scale in the batch panel like any measured line.
- **AC-10 (broken imports)**: Lines whose measure sits in the ingredient name or whose ingredient is wrong (for example `–4 Drops Angostura Bitters`, `⅙ Oz Absinthe (1 Bar Spoon...)`, `Spoonfuls Fernet-Branca...`, Wormwood `1 Fresh`) get `adminEdit`, and you fix them by hand in the web admin recipe editor (swap to the real ingredient, move the measure). A rerun of `list-measure-review.ts` no longer lists them.
- **AC-11 (display)**: Web and mobile recipe headers render `noEstimate` like `insufficient` (muted, same position), reading "No strength estimate: an ingredient has no fixed amount". The info panel says "At least one alcoholic ingredient has no fixed amount, so there is nothing to estimate from." Print hides the `noEstimate` line like `insufficient` (spec 0078 AC-8). `strength_info_opened` accepts `state: "no_estimate"`.
- **AC-12 (strings)**: Every new string is in all nine web and mobile locale files, and the muted text meets the design system's contrast tokens, as in spec 0078 AC-13.
- **AC-13 (coverage check)**: `supabase/tests/measure_review_check.sql` (read only) returns the count of alcoholic lines in recipes with a null `credit` that have a null `amount_value`, an `amount_value` of 0 or less, a null `amount_unit`, or a non volume unit (`each`, `slice`, `wedge`, `twist`, `sprig`, `wheel`; `part`, `dash`, `splash`, and `drop` count as usable, matching `usableVolume`), and a null `no_measure_reviewed_at`. It is 0 after the pass. For information it lists any marked line that now has a volume (allowed: the estimator treats it as measured), and it asserts no ingredient has `abv` on a non alcoholic category or `volume_role` on an alcoholic or null one (expected empty, guards AC-1 and its backfill).

## Decision

**Chosen option**: Option 2: A trigger for reclassification, plus a parser upgrade and a reviewed fix file with a line mark.

Clearing lives in the database, so no writer can forget it. The measure pass improves the shared parser where a pattern is general, writes line specific fixes as measures with a bracketed volume through one in place, all or nothing RPC, and records "truly no fixed amount" as a reviewed timestamp on the line, which the estimator turns into its own honest state.

**Implementation skills**: `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`) · `vitest` (`antfu/skills`, `.agents/skills/vitest/`) · `react-native-best-practices` (`callstackincubator/agent-skills`, `.agents/skills/react-native-best-practices/`) · `posthog-instrumentation` (`posthog/posthog-for-claude`, `.agents/skills/posthog-instrumentation/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch**:

| Table | Column / object | Type | Null | Rule |
|---|---|---|---|---|
| `ingredients` | trigger `ingredients_clear_strength_on_reclass` | `before update of category`, for each row | | AC-1. Nulls `abv`, `volume_role`, `strength_reviewed_at` on a cross line change. |
| `recipe_ingredients` | `no_measure_reviewed_at` | `timestamptz` | yes | Set only by `apply_measure_review`. Read only on alcoholic lines with no usable volume. No index (read by the recipe detail join only). |
| `recipe_ingredients` | `measure`, `amount_value`, `amount_max_value`, `amount_unit` | existing | | Updated in place by the RPC. |
| `recipe_ingredient_translations` | rows | existing | | Deleted for lines whose measure changed. |
| `recipes` | `admin_locked_at` | existing | | Set on touched catalog recipes. |

No new tables or relationships. The review file lives in the repo, not the database.

**State transitions**:
- Ingredient strength: reviewed → unreviewed (all three null) when the category crosses the alcoholic line (trigger); unreviewed → reviewed through the existing apply or admin RPC (spec 0078).
- Recipe line: unmeasured, unmarked (`insufficient`) → measured (apply `measure`, reparse, or admin edit) or → marked (apply `noMeasure`, `noEstimate`). Marked → unmarked when an admin save rewrites the lines, or when a later `measure` fix lands.

**API surface**:

| Function | Kind | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `public.clear_strength_on_reclass()` | trigger function, `set search_path = ''` | `old`, `new` rows | `new` with nulls | n/a (fires for every writer) | none |
| `apply_measure_review(fixes jsonb)` | new RPC, `security definer`, `set search_path = ''` | `[{ recipe_id uuid, ingredient_id uuid, expected_measure: text \| null, action: "measure" \| "noMeasure", measure?: text, amount_value?: numeric, amount_max_value?: numeric, amount_unit?: text }]` | `{ updated: int, marked: int, locked: int }` | `service_role` only (revoked from `public`, `anon`, `authenticated`) | unknown line: `P0002`; recipe with a credit or soft deleted, stored measure not equal to `expected_measure`, bad action, or a `measure` row missing `amount_value` or `amount_unit`: `22023`. Nothing applied on any error |
| `fetch_recipe_detail(p_id, p_locale)` | existing RPC, recreated from its newest migration | unchanged | adds `no_measure_reviewed` per line | unchanged | unchanged |
| `parseMeasure(measure)` | pure TS, `units.ts` | text | `ParsedMeasure \| null` | n/a | n/a |
| `estimateStrength(lines, method, locale)` | pure TS, `strength.ts` | adds `noMeasureReviewed` to `StrengthLine` | adds the `noEstimate` state | n/a | none (total) |
| `parseMeasureReviewFile(json)` | pure TS, `measureReview.ts` | file contents | `{ ok: true, rows } \| { ok: false, errors }` | n/a | n/a |
| `buildStrengthInfoOpenedEvent` | pure TS, `analytics.ts` | adds `"no_estimate"` | PostHog event | n/a | n/a |

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Trigger | whether the change crosses the line | `old.category`, `new.category`, `public.is_alcoholic_category` (spec 0066), null treated as a crossing |
| List script | candidate lines | `recipe_ingredients` joined to `ingredients` and `recipes` where `recipes.credit is null`; alcoholic via `isAlcoholicCategory`; unmeasured via `usableVolume` (`strength.ts`); unmarked via `no_measure_reviewed_at` |
| Review file | action, `newMeasure`, `note`, `reason` | you, in review |
| Apply script | `amount_value`, `amount_max_value`, `amount_unit` | the shared `parseMeasure(newMeasure)`, never hand typed |
| Bracket volumes | the ml in brackets | you, per line in review: the bottle or can size printed for that product, the drink's shot glass for layered fractions, the drink's glass for top ups |
| Apply RPC | `no_measure_reviewed_at`, `admin_locked_at` | `now()` inside the RPC |
| Estimator | `noEstimate` | `noMeasureReviewed` per line from `fetch_recipe_detail` |
| Display | `noEstimate` wording and info text | new locale keys beside the spec 0078 strength keys |
| Analytics | `state: "no_estimate"` | `estimate.state` mapped to snake case |
| Retranslation | translated measures | `translate-catalog.ts` (existing) |

**Key invariants**:
- An ingredient never keeps a reviewed `abv` or `volume_role` across a category change that crosses the alcoholic line.
- No estimate number is built from a value a person didn't check: every new amount comes from a reviewed `newMeasure` run through the shared parser.
- A mark counts only on an alcoholic line with no usable volume; a marked line that gains a volume is treated as measured.
- The apply never overwrites a measure that changed after the review file was listed.
- The estimate's scope (recipes with a null `credit`) and the review list's scope are the same.
- Amounts always match their measure text through `parseMeasure`, so a reparse run never undoes the pass.

**Security model**: No change to reads; `recipe_ingredients` and `fetch_recipe_detail` grants stay as they are, and the new column is a public catalog fact. `apply_measure_review` is `service_role` only, run by you from a script, like `apply_ingredient_strength`. The trigger runs as the table owner inside whichever write fired it, so it grants nothing. No personal data.

**Configuration required**: none. The scripts reuse `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.

**Critical test scenarios**:
- Trigger: Lime Juice moved from `citrus` to `liqueur` ends with all three strength fields null; Gin moved from `spirit` to `liqueur` keeps its `abv`; a name only update keeps everything; `spirit` to null clears; one UPDATE setting `category` across the line and `abv` together ends with `abv` null, verifies **AC-1**
- Parser: `⅙ oz` gives 1/6 oz; `Dash, to garnish` gives 1 dash; `70ml/2fl oz` gives 70 ml; `1 oz/2 shots` and `30 ml/3 cl` give null (dual volume needs exactly one metric side); `1/2 oz` stays 1/2 oz; `1 bottle (330 ml)` gives 330 ml; `Top up (90 to 120 ml)` gives the 90 to 120 ml range; `1/3 (15 ml)` gives 15 ml; `1 oz (to taste)` stays 1 oz; `1 (330 ml) (12 oz)`, `2 (1.5 oz) jiggers`, and `1 large lemon (2 oz juice)` give null, verifies **AC-2**
- Estimator: an alcoholic line with no amount and `noMeasureReviewed` true gives `noEstimate` with no part size note; the same line unmarked gives `insufficient`; a marked line plus another unmarked unmeasured alcoholic line gives `insufficient`; a mark on a measured line changes nothing; a line with no `noMeasureReviewed` field reads as unmarked, verifies **AC-5**
- Stale file: a row whose `expected_measure` no longer matches the stored measure makes the whole apply fail with nothing changed, verifies **AC-7**
- File validation: a `measure` row whose `newMeasure` is `Top up` (no volume) is rejected; a duplicate pair is rejected, verifies **AC-6**
- Apply failure: a file with one unknown pair applies nothing; a community recipe line is refused, verifies **AC-7**
- Apply effects: a fixed catalog line loses its translations, the recipe gains `admin_locked_at`, and a `noMeasure` line keeps its translations, verifies **AC-7**
- Auth: `anon` and `authenticated` cannot execute `apply_measure_review`, verifies **AC-7**
- Display: a Mimosa after the pass shows an ABV range; a marked recipe shows the `noEstimate` line on web and mobile and not in print, verifies **AC-9**, **AC-11**

## Build plan

Tracer Bullet: the first task pushes one real fix and one real mark through every layer (migration, parser, file, RPC, estimator, web header). The next tasks thicken each segment: mobile and strings, the full review, then retranslation and the coverage check.

1. **Thread**: one migration `supabase/migrations/<ts>_strength_data_upkeep.sql` with the trigger and its function, the one time wrong side backfill, the `no_measure_reviewed_at` column, `apply_measure_review` with grants and revokes, and `fetch_recipe_detail` recreated from its newest definition (search the migrations again before writing) with `no_measure_reviewed`, plus a rollback block in comments. You run it in the dashboard SQL editor. Regenerate `database.types.ts`. Add the bracket rule (AC-2 rule 4) to `parseMeasure` with tests, `noMeasureReviewed` to `RecipeIngredientDetail` and its mapper, the `noEstimate` state with tests, `measureReview.ts` with tests, `list-measure-review.ts` and `apply-measure-review.ts`. Apply a two row file: Buccaneer's Corona as `1 bottle (355 ml)` and one `noMeasure` row, and render `noEstimate` on the web header. satisfies **AC-1**, **AC-4**, **AC-5**, **AC-6**, **AC-7**, **AC-11**
2. **Parser general rules and reparse**: `⅙`, `⅚`, bare dash, splash, and drop, and the dual volume slash, with tests; the full change listing in the reparse dry run; then the dry run, your review, and the real run. satisfies **AC-2**, **AC-3**
3. **Mobile and strings**: the `noEstimate` line and info text in the mobile header, `"no_estimate"` in `buildStrengthInfoOpenedEvent` on both apps, all nine locales on both apps, the print rule on web. satisfies **AC-11**, **AC-12**
4. **The review pass**: run `list-measure-review.ts`, fill every row (bottles and cans, shot fractions, top ups with bracketed volumes and a `reason`; `noMeasure` only where there truly is no fixed amount; `adminEdit` for broken imports), dry run, apply, then fix the `adminEdit` lines in the web admin recipe editor. satisfies **AC-9**, **AC-10**
5. **Finish**: run `translate-catalog.ts` and spot check a few bracketed translations, run `measure_review_check.sql` to 0, and run `propose-ingredient-strength.ts --dry-run` to confirm it lists any ingredient the trigger cleared. satisfies **AC-1**, **AC-8**, **AC-13**

## Consequences

**Positive**:
- A reclassified ingredient can never feed an old, unreviewed strength into the estimate, whoever changed it.
- About 57 more catalog recipes get an estimate or an honest reason, including well known drinks (Mimosa, B-52, Sangria, Russian Spring Punch, Corpse Reviver No. 2, Manhattan).
- The parser rules also fix the same patterns in community recipes and in future imports, for the batch panel and shopping list too.
- The pass is a committed file, so every measure decision is on record and repeatable.

**Negative / tradeoffs**:
- Bracketed lines show a converted amount, so the words "bottle" and "top up" disappear from those recipe pages ("Top up (90 to 120 ml)" reads "3 to 4 oz"), and a top up now looks like a prescribed pour.
- Top up and bottle volumes are one reviewed choice per line; a reader with a bigger glass or a different bottle drinks a different strength than shown.
- Every touched catalog recipe becomes admin locked, so later TheCocktailDB changes to it surface as "update available" instead of applying on their own (spec 0056).
- Any admin save on a marked recipe drops its marks, so those lines need marking again (the list script shows them).
- The trigger clears a reviewed value even when a reclassification is reverted right away; the value has to be reviewed again.
- Changed lines show English measures in other locales until `translate-catalog.ts` runs.

**Neutral**:
- The migration is run by you in the dashboard SQL editor, as with recent features.
- The reparse rerun touches community recipe amounts where the new rules apply.
- New strings in nine locales on two apps.

## Migration plan

**Strategy**: feature ordered, in the build plan's order.
**Phases**:
1. Migration (column, trigger, RPC, `fetch_recipe_detail`). Old clients ignore the new line field; the estimator treats a missing field as false.
2. Ship the shared parser and estimator changes with both apps, then run the reparse.
3. Review file, apply, admin edits, retranslation.
**Rollback**: the migration's rollback block drops the trigger, the RPC, and the column and restores the previous `fetch_recipe_detail`. Measure fixes are plain data; revert one by applying the old measure from the committed review file.
**Risks**: a parser rule that is too broad changes lines it shouldn't (the reparse dry run is the check); recreating `fetch_recipe_detail` from a stale copy would drop newer fields (start from the newest migration).

## Follow-up

- [ ] If keeping "bottle" and "top up" wording on the page turns out to matter, add a stored `amount_from_note` flag so the display shows the text (option considered and set aside in this spec).
- [ ] Teach the admin recipe editor to carry `no_measure_reviewed_at` through a save, so admin edits stop dropping marks.
- [ ] Consider running `list-measure-review.ts` after each catalog import, as part of import upkeep.
