# Verify: Drink strength estimate · spec 0078 · updated 2026-12-02
_Steps derived from spec 0078 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## Thread (build plan task 1)

### UI / manual
- [x] Open `/en/recipes/negroni-b7e87815-6316-4b9e-988c-6b3d4dfb44fe` → the header meta row, after the status and glass chips, reads "≈ 22% ABV · 1.3 standard drinks (19 g alcohol)" → AC-1, AC-3, AC-4
- [x] Same page in `/fr/...` → "≈ 22 % vol. · 1,9 verre standard (19 g d’alcool)": 10 g per drink and a decimal comma → AC-4, AC-7
- [x] Same page in `/ru/...` → "Крепость: ≈ 22 % · Стандартных порций: 1,9 · Алкоголь: 19 г" → AC-7, AC-13
- [x] With a screen reader, the line is announced with "Estimated strength" before it → AC-4
- [x] Turn on "Make it a mocktail" on the Negroni → the strength line disappears; turn it off → it returns → AC-1
- [ ] Open a community recipe (one with "Submitted by") → no strength line → AC-1
- [ ] Open any recipe whose ingredients have no reviewed ABV yet → no line (the `insufficient` text arrives in task 2) → AC-1, AC-2
- [x] Open an alcohol free recipe → no line → AC-1, AC-2

### Commands
- [x] `pnpm --filter @bartendingapp/shared exec vitest run src/strength.test.ts` → 16 pass (Negroni, top up, garnish, insufficient, none, 0% guard, blend, dilution, ranges, under wording, part note, units) → AC-2, AC-3, AC-4, AC-5, AC-7
- [x] SQL editor: `select column_name, data_type from information_schema.columns where table_schema = 'public' and table_name = 'ingredients' and column_name in ('abv', 'volume_role', 'strength_reviewed_at');` → three rows (numeric, text, timestamptz) → AC-9
- [x] SQL editor: `select e->>'name', e->'abv', e->'volume_role', jsonb_array_length(e->'na_swaps') from public.fetch_recipe_detail('b7e87815-6316-4b9e-988c-6b3d4dfb44fe', 'en') d, jsonb_array_elements(d.ingredients) e;` → Gin 40, Campari 24, Sweet Vermouth 16, and each still has its mocktail swap (spec 0076 fields kept) → AC-9
- [x] SQL editor, as a signed in non admin: `admin_set_ingredient_strength` → `42501`, nothing changes → AC-11
- [x] SQL editor, as an admin: `admin_set_ingredient_strength(<a citrus id>, 5.0, null)` → `22023`; unknown id → `P0002` → AC-9, AC-11
- [x] SQL editor, as `anon` or `authenticated`: `apply_ingredient_strength('[]')` → permission denied (`42501`) → AC-10
- [x] SQL editor, as service role: `apply_ingredient_strength` with one good row and one `abv` on a citrus row → `22023`, and the good row is not written → AC-10

### Value sourcing
- [ ] Per line ml: change a Negroni line's unit in a test fixture to `part`, `dash`, `drop`, and `each` → 30 ml per part, `COUNTED_UNIT_ML` for dash, 0.05 ml per drop, `each` gives `insufficient` (covered by `usableVolume` tests) → AC-3
- [ ] Alcoholic or not: a line with a null category never reads as alcoholic and makes the recipe `insufficient`, never `none` → AC-2
- [ ] ABV per line: set Gin's `abv` to null in a fixture → `insufficient`; set every alcoholic `abv` to 0 → `none` → AC-2
- [ ] Garnish or liquid: a measured "1 cup" of ice with role `garnish` doesn't change the ABV; a soda line with no amount and role `liquid` or null gives `drinksOnly` → AC-2, AC-3
- [ ] Dilution: the same lines read 20% water stirred, 25% shaken, 0% built or with a null method, matching `defaultDilutionFor` → AC-3
- [x] Grams per drink: switch locale `en` (14 g) to `fr` (10 g) → 1.3 becomes 1.9 standard drinks, grams unchanged → AC-7
- [x] Ethanol density: grams = alcohol ml × 0.789 (Negroni: 23.66 ml → 19 g) → AC-3
- [x] Number formatting: decimal comma in `fr` and `ru`, a no break space before `%` where the locale uses one → AC-4

## Acceptance-criteria coverage (so far)
- AC-1: the header placement, mocktail and community hiding, and hiding outside `full` are checked above; the `drinksOnly` and `insufficient` rendering come in task 2, mobile in task 3
- AC-2, AC-3, AC-5, AC-7: the estimator tests and value sourcing steps
- AC-4: `full` wording checked; `drinksOnly` and `insufficient` wording come in task 2
- AC-9: the column, RPC, and type steps
- AC-10, AC-11: the RPC permission and rule steps (the scripts and admin field come in tasks 4 and 5)
- AC-6, AC-8, AC-12, AC-13, AC-14: later tasks

## Web and mobile (build plan tasks 2 and 3) · updated 2026-12-02
_The thread step "no line for a recipe with no reviewed ABV" is replaced below: that recipe now shows the muted `insufficient` line._

### UI / manual, web
- [ ] Open `/en/recipes/margarita-f9a79773-01f7-4009-b1ec-037240f290af` (not reviewed yet) → muted "Not enough data to estimate strength" with an ⓘ button after it → AC-2, AC-4
- [x] On the Negroni, click ⓘ → `aria-expanded` turns true and a panel opens below the chips: the estimate disclaimer, "Assumes about 20% water from stirring with ice", "1 standard drink = 14 g of alcohol", and no part size line → AC-6
- [x] Tab to ⓘ and press Enter, then Space → the panel opens and closes; the focus ring shows → AC-6, AC-13
- [ ] On the Margarita, open ⓘ → only "The estimate shows only when every alcoholic ingredient has a measured amount and a reviewed strength." → AC-6
- [x] Open the Negroni panel, then go to another recipe → that recipe's panel starts closed → AC-6
- [x] Print preview the Negroni → the strength line prints as on screen; the ⓘ button and the panel do not → AC-8
- [ ] Print preview the Margarita → no strength text at all → AC-8
- [x] Share the Negroni (text and image) → neither includes the strength → AC-8
- [x] After the seed (task 4): open the Cuba Libre (built, cola as a top up) → "≈ N standard drinks (N g alcohol) · ABV depends on how much you top up"; its panel adds "The ABV is left out because a mixer is poured to taste." and "Assumes no extra water from ice" → AC-2, AC-4, AC-6
- [x] After the seed: a blended recipe → the suffix reads "ABV depends on how much ice you blend" and the panel gives the blending reason → AC-4, AC-6
- [x] After the seed: a recipe with a "1 to 2 oz" line → the drinks figure shows "low to high", a single value where both ends round the same → AC-5
- [x] After the seed: a recipe measured in parts → the panel adds "Assumes 1 part = 30 ml" → AC-6

### UI / manual, mobile
- [ ] Open the Negroni in the app → the same line sits in the chip row after the status and glass chips → AC-1, AC-4
- [ ] Tap ⓘ → the panel expands inline (no modal); VoiceOver or TalkBack reads "About this strength estimate, button, collapsed" and then "expanded" → AC-6, AC-13
- [ ] Switch the app to French in Account → "1,9 verre standard (19 g d’alcool)" → AC-7
- [ ] Turn on "Make it a mocktail" → the line and panel disappear → AC-1
- [ ] Open the Margarita → muted "Not enough data to estimate strength" → AC-2, AC-4
- [ ] Open a community recipe → no line → AC-1

### Commands
- [x] `pnpm --filter @bartendingapp/shared exec vitest run src/strength.test.ts` → 21 pass, including the five `strengthInfo` cases (stir, shake with part note, top up with no dilution, blend reason, no part note when insufficient) → AC-6
- [x] `pnpm --filter web exec vitest run src/i18n` and `pnpm --filter mobile exec vitest run src/i18n` → pass: every strength key in all nine locales, plural forms per locale, placeholder lists match → AC-13

### Value sourcing
- [x] Dilution note: a stirred recipe says 20%, a shaken one 25%, a built or null method one "no extra water" → the sentence follows `strengthInfo`, which reads the estimate's `dilutionPercent` → AC-6
- [ ] Grams per drink in the panel: `en` says 14 g, `fr` and `ja` say 10 g → AC-6, AC-7
- [ ] Locale on mobile comes from the app language (`useActiveLocale`), not the device: change the app language without changing the device → the figures reformat → AC-4, AC-7

## Acceptance-criteria coverage (after tasks 2 and 3)
- AC-1, AC-4, AC-5, AC-6, AC-8: the web and mobile steps above (the drinksOnly, blend, range, and part steps need the task 4 seed)
- AC-12, AC-13 (full contrast check), AC-10, AC-11, AC-14: later tasks

## Seed, admin, and finish (build plan tasks 4 to 6) · updated 2026-12-02

### Commands
- [x] SQL editor: `supabase/tests/strength_coverage_check.sql` Part 1 → `0, 0`; Part 2 → no rows; Part 3 → `ice` and `water` both PASS → AC-14
- [x] Copy the review file, set an `abv` on a citrus row, run `apply-ingredient-strength` against the copy → "Validation failed, no writes made", nothing changes → AC-10
- [x] `pnpm exec vitest run packages/shared/src/ingredientStrengthProposals.test.ts packages/shared/src/adminIngredients.test.ts packages/shared/src/strengthAnalytics.test.ts` → pass → AC-10, AC-11, AC-12

### UI / manual, web admin (`/admin/ingredients`, signed in as the admin test account)
- [x] Gin shows an ABV box with its value; Lime shows Liquid selected; Ice shows Garnish selected → AC-11
- [ ] Type `40.25` → inline error, Save disabled; type `43.5` on Goldschlager and save → "Saved"; reload → 43.5 → AC-11
- [ ] Clear an ABV and save → value cleared; a recipe using it shows "Not enough data to estimate strength" → AC-11, AC-2
- [x] An uncategorized ingredient → "Classify this ingredient first", Save disabled → AC-11
- [x] Same page in `/ru` → Strength labels in Russian; a screen reader names the group "Крепость: <name>" → AC-13

### Analytics
- [ ] Open ⓘ on the Negroni (web) → PostHog `strength_info_opened {recipe_id, state: "full", platform: "web"}`; closing sends nothing → AC-12
- [ ] Same on an iOS or Android build → `platform: "ios"` or `"android"`; on a top up recipe → `state: "drinks_only"` → AC-12

### Value sourcing
- [ ] SQL editor: move a test ingredient from `other` to `liqueur`, then change the admin filter so the list refetches → the row shows the ABV box, not Liquid / Garnish (the field follows the live category) → AC-11

## Acceptance-criteria coverage (all tasks)
- AC-1 to AC-9: tasks 1 to 3 sections above
- AC-10: the apply validation command and the proposals vitest
- AC-11: the admin steps, the admin vitest, the RPC steps in the thread section, and the value sourcing step
- AC-12: the analytics steps and the analytics vitest
- AC-13: the i18n vitest (tasks 2 and 3), the `/ru` admin step, and the token contrast pairs in `tokens.test.ts` (`textMuted` at 4.5:1 or better on `bg` and `surface`, both themes)
- AC-14: the coverage check
