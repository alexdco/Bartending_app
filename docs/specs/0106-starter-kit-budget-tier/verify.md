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

## Acceptance-criteria coverage
- AC-1: tracer tiers and the check constraint (task 1); the full review pass is task 2 · AC-3: privileges and the staple rejection · AC-5: catalog field, public page · AC-6: choice, param parsing, mocktail hiding · AC-7: tier words · AC-9: cap, reachable only (unit tests) · AC-10: Any regression · AC-11: recompute, expanded reset, Add all · AC-12: `stoppedBy` (unit tests; the page notes are task 4)
- Still to come: AC-2, AC-4, AC-8, AC-12 UI, AC-13 to AC-17 (tasks 2 to 6)
