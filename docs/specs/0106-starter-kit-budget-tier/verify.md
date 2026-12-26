# Verify: starter kit budget tier · spec 0106 · updated 2026-12-26

_Steps derived from spec 0106 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## Thread (task 1)

### UI / manual

- [ ] Open `/starter-kit` in bar mode with an empty pantry → a "Price range" radio group sits with the size control, Any price checked → AC-6
- [ ] Choose Budget only → the URL gains `?budget=budget` with `size` and the locale prefix kept; rows are Vodka, Light Rum, Triple Sec, Dry Vermouth, each labeled "Budget" → AC-6, AC-7, AC-9
- [ ] Choose Up to mid range → 6 rows; Gin and Tequila labeled "Mid range"; no row above mid or unpriced → AC-7, AC-9
- [ ] Choose Any price → `budget` leaves the URL; the 12 row spec 0077 kit returns; Rum, Bourbon, and the other unpriced rows show no tier word → AC-6, AC-7, AC-10
- [ ] Expand a row, then change the choice → the kit recomputes with no network request and no spinner, the expanded row closes; the size stepper still never refetches → AC-11
- [ ] Under Budget only, Add all → adds only the rows shown (all budget) → AC-11
- [ ] Visit `?budget=cheap` and `?budget=mid&budget=budget` → both show Any price checked → AC-6
- [ ] Switch to mocktails mode with `?budget=budget` → no choice, no tier words, the mocktail kit equals spec 0077's, and `budget` stays in the URL; switch back → Budget only is restored → AC-6
- [ ] `/best-starter-bottles` → the same 12 bottles as before the migration → AC-5

### Commands

- [ ] `pnpm exec vitest run packages/shared/src/starterKit packages/shared/src/priceTier` → all pass, including the Any regression snapshot → AC-9, AC-10, AC-11, AC-12
- [ ] SQL: `select count(*) from jsonb_array_elements(public.starter_kit_catalog('en', false)->'ingredients') e where e ? 'price_tier'` → equals the ingredient count; same for `('en', true)` → AC-5
- [ ] SQL: execute privilege on `apply_ingredient_price_tiers(jsonb)` → `service_role` only, not `anon` or `authenticated` → AC-3
- [ ] SQL: `apply_ingredient_price_tiers('[{"id":"<a staple id>","price_tier":"budget"}]')` as service role → raises `22023`, nothing written → AC-3

### Value sourcing

- [ ] Row tier word: change one tracer tier in SQL (inside a transaction you roll back, or set it back), reload → the word and the Budget only list follow `ingredients.price_tier` → AC-7, AC-9
- [ ] Choice state: edit `?budget` by hand between `mid`, `budget`, and junk → the checked radio follows `parseStarterKitBudget` → AC-6
- [ ] Baseline and running totals: add Vodka to the pantry → the baseline and the totals are the same under every choice → AC-9
- [ ] Mode: toggle mocktails mode → the choice hides, the kit is built with no cap → AC-6

## Data (task 2)

### Commands

- [ ] `pnpm --filter @bartendingapp/shared propose-ingredient-price-tiers` with the review file present → refuses and exits non zero; with `--force` → proposes only rows still unpriced (0 after the apply), never priced ones → AC-2
- [ ] Open `packages/shared/scripts/ingredient-price-tier-proposals.json` → needsCheck rows first, then by category, then English name; each row has `id`, `name`, `category`, `tier`, `reason`, `needsCheck` → AC-2
- [ ] Edit one row's `tier` to `cheap`, run `apply-ingredient-price-tiers` → exits non zero listing the error, nothing written; restore it → AC-3
- [ ] Run `apply-ingredient-price-tiers` again on the applied file → prints `0 written, 482 skipped` (every row already priced) → AC-3
- [ ] Paste `supabase/tests/starter_kit_budget_tier_check.sql` Part 1 → `unpriced_count` 0; Part 2 → no rows → AC-4
- [ ] Paste Part 3 → the report ends in `ALL PASS` (staple, non alcoholic, unknown id, and unknown tier rejected with `22023`; a priced row skipped; service role only) → AC-3

### Value sourcing

- [ ] Proposed tier, reason, needsCheck: come from Haiku in the propose script only, and reach the database only through the reviewed file → AC-2, AC-3
- [ ] Applied tier: `ingredients.price_tier` for one reviewed row (say Rittenhouse Rye) equals the file's `tier` (`mid`, a hand fix) → AC-3
- [ ] Live kit: under Budget only, an empty pantry gives 12 budget rows (Vodka, Light Rum, Rum, Triple Sec, ...); Any and Up to mid range give today's 12 → AC-9

## Admin (task 3)

### UI / manual

- [ ] Sign in as the test admin, open the admin ingredient list → Gin shows a "Price tier" select at Mid range; a citrus row (Lime) and a staple (Ice, Water) show no select → AC-13
- [ ] Change Gin to Premium → Saving, then Saved; the list refetches and the select shows Premium; set it back to Mid range → AC-13
- [ ] Tick "Price tier: Not set" → empty (every bottle priced); set one bottle to Not set → it appears under the filter; price it again → it leaves the filter after the refetch → AC-13
- [ ] Go offline (DevTools), change a tier → the select returns to its previous value with "Couldn't save. Check your connection and try again." → AC-13

### Commands

- [ ] Paste Part 4 of `supabase/tests/starter_kit_budget_tier_check.sql` on its own (never in the same paste as a migration: the raised report rolls the whole paste back) → ends in `ALL PASS` → AC-13

### Value sourcing

- [ ] Select value: `ingredients.price_tier`; whether it shows: `is_staple` and `category` (`showsPriceTierSelect`); a null category row still shows the select → AC-13
- [ ] Not set filter: the local checkbox passes `priceTierUnsetOnly` to `fetchAdminIngredients` (not a URL param; a reload clears it) → AC-13

## Acceptance-criteria coverage

- AC-1: tracer tiers and the check constraint (task 1), the full review pass (task 2) · AC-2: the propose run and review file · AC-3: privileges, the script validation, Part 3 · AC-4: Part 1 and 2 · AC-13: Part 4, the admin select and filter · AC-5: catalog field, public page · AC-6: choice, param parsing, mocktail hiding · AC-7: tier words · AC-9: cap, reachable only (unit tests) · AC-10: Any regression · AC-11: recompute, expanded reset, Add all · AC-12: `stoppedBy` (unit tests; the page notes are task 4)
- Still to come: AC-8, AC-12 UI, AC-14 to AC-17 (tasks 4 to 6)
