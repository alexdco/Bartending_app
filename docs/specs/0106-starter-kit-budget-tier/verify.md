# Verify: starter kit budget tier · spec 0106 · updated 2026-12-26

_Steps derived from spec 0106 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## Thread (task 1)

### UI / manual

- [x] Open `/starter-kit` in bar mode with an empty pantry → a "Price range" radio group sits with the size control, Any price checked → AC-6
- [ ] Choose Budget only → the URL gains `?budget=budget` with `size` and the locale prefix kept; rows are Vodka, Light Rum, Triple Sec, Dry Vermouth, each labeled "Budget" → AC-6, AC-7, AC-9
- [ ] Choose Up to mid range → 6 rows; Gin and Tequila labeled "Mid range"; no row above mid or unpriced → AC-7, AC-9
- [ ] Choose Any price → `budget` leaves the URL; the 12 row spec 0077 kit returns; Rum, Bourbon, and the other unpriced rows show no tier word → AC-6, AC-7, AC-10
- [x] Expand a row, then change the choice → the kit recomputes with no network request and no spinner, the expanded row closes; the size stepper still never refetches → AC-11
- [x] Under Budget only, Add all → adds only the rows shown (all budget) → AC-11
- [x] Visit `?budget=cheap` and `?budget=mid&budget=budget` → both show Any price checked → AC-6
- [x] Switch to mocktails mode with `?budget=budget` → no choice, no tier words, the mocktail kit equals spec 0077's, and `budget` stays in the URL; switch back → Budget only is restored → AC-6
- [x] `/best-starter-bottles` → the same 12 bottles as before the migration → AC-5

### Commands

- [x] `pnpm exec vitest run packages/shared/src/starterKit packages/shared/src/priceTier` → all pass, including the Any regression snapshot → AC-9, AC-10, AC-11, AC-12
- [x] SQL: `select count(*) from jsonb_array_elements(public.starter_kit_catalog('en', false)->'ingredients') e where e ? 'price_tier'` → equals the ingredient count; same for `('en', true)` → AC-5
- [x] SQL: execute privilege on `apply_ingredient_price_tiers(jsonb)` → `service_role` only, not `anon` or `authenticated` → AC-3
- [ ] SQL: `apply_ingredient_price_tiers('[{"id":"<a staple id>","price_tier":"budget"}]')` as service role → raises `22023`, nothing written → AC-3

### Value sourcing

- [x] Row tier word: change one tracer tier in SQL (inside a transaction you roll back, or set it back), reload → the word and the Budget only list follow `ingredients.price_tier` → AC-7, AC-9
- [x] Choice state: edit `?budget` by hand between `mid`, `budget`, and junk → the checked radio follows `parseStarterKitBudget` → AC-6
- [x] Baseline and running totals: add Vodka to the pantry → the baseline and the totals are the same under every choice → AC-9
- [x] Mode: toggle mocktails mode → the choice hides, the kit is built with no cap → AC-6

## Data (task 2)

### Commands

- [ ] `pnpm --filter @bartendingapp/shared propose-ingredient-price-tiers` with the review file present → refuses and exits non zero; with `--force` → proposes only rows still unpriced (0 after the apply), never priced ones → AC-2
- [x] Open `packages/shared/scripts/ingredient-price-tier-proposals.json` → needsCheck rows first, then by category, then English name; each row has `id`, `name`, `category`, `tier`, `reason`, `needsCheck` → AC-2
- [x] Edit one row's `tier` to `cheap`, run `apply-ingredient-price-tiers` → exits non zero listing the error, nothing written; restore it → AC-3
- [x] Run `apply-ingredient-price-tiers` again on the applied file → prints `0 written, 482 skipped` (every row already priced) → AC-3
- [ ] Paste `supabase/tests/starter_kit_budget_tier_check.sql` Part 1 → `unpriced_count` 0; Part 2 → no rows → AC-4
- [ ] Paste Part 3 → the report ends in `ALL PASS` (staple, non alcoholic, unknown id, and unknown tier rejected with `22023`; a priced row skipped; service role only) → AC-3

### Value sourcing

- [ ] Proposed tier, reason, needsCheck: come from Haiku in the propose script only, and reach the database only through the reviewed file → AC-2, AC-3
- [x] Applied tier: `ingredients.price_tier` for one reviewed row (say Rittenhouse Rye) equals the file's `tier` (`mid`, a hand fix) → AC-3
- [x] Live kit: under Budget only, an empty pantry gives 12 budget rows (Vodka, Light Rum, Rum, Triple Sec, ...); Any and Up to mid range give today's 12 → AC-9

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

## Web thicken and mobile parity (tasks 4, 5)

### UI / manual (web)

- [x] Open `/en/starter-kit` as a bar user → under the Price range choice one line reads "Price ranges are rough guides for a typical bottle in the US: budget under $20, mid range $20 to $40, premium above $40." → AC-8
- [x] Switch the locale to `fr` and `ja` → the note shows the amounts in that locale's currency layout, with no decimals, and no hand typed number → AC-8
- [x] Press "Up to mid range" with a screen reader (or read the `role=status` region) → it announces "Kit updated: Up to mid range"; editing `?budget` by hand announces nothing → AC-17
- [x] Make Budget only run out early: in Playwright, intercept `rpc/starter_kit_catalog` and set every `price_tier` to premium except Vodka and Triple Sec, open `?size=6&budget=budget` → 2 rows, then "No more bottles in this price range add drinks." and a "Show mid range too" button → AC-12
- [x] Press "Show mid range too" → the URL gains `budget=mid` (size kept), the announcement reads "Kit updated: Up to mid range", focus lands on the checked "Up to mid range" radio, and the button now reads "Show any price" → AC-12, AC-17
- [x] Zero rows: intercept with every tier premium, open `?budget=budget` → the baseline line, the choice, the size control, the note, and the raise button show; no list and no Add all → AC-12
- [x] A kit that ends because every drink is covered still shows "That's every drink covered." and no raise button → AC-12

### UI / manual (mobile, Android emulator)

- [x] Open `exp://127.0.0.1:8081/--/starter-kit?budget=budget` → the stacked Price range radios with Budget only checked, the note with $20 and $40, and Budget under each row name → AC-14, AC-7, AC-8
- [x] `uiautomator dump` → each option is a RadioButton named by its label with the right `checked` value → AC-17
- [x] Choose "Up to mid range", then press + → the size grows and Up to mid range stays checked; choose Any price → the kit is the spec 0077 kit → AC-14, AC-6
- [ ] With TalkBack on, change the choice → TalkBack says "Kit updated: <range>" → AC-17
- [ ] Early end and zero rows on mobile (a pantry, or a temporary local tier override) → the same note, raise button, and hidden Add all as web → AC-14, AC-12
- [ ] Mocktails mode (answer No at the age gate) with `budget=budget` → no choice, no note, no tier words → AC-6, AC-14

### Commands

- [x] `pnpm exec vitest run packages/shared/src/priceTier apps/web/src/i18n apps/mobile/src/i18n` → all pass, including `formatPriceTierBands` and the reviewed placeholder lists → AC-8, AC-16

### Value sourcing

- [x] Early end note and raise button: driven by `StarterKit.stoppedBy` and `raiseBudget(budget)`; flip the intercepted tiers so the cap no longer runs out → the note and button disappear → AC-12
- [ ] Note amounts: change `PRICE_TIER_BANDS_USD` locally to `{ low: 25, high: 50 }` → both apps' notes show $25 and $50 with no message edit (revert afterwards) → AC-8

## Finish (task 6)

### UI / manual

- [ ] Accept analytics consent on web, open `/en/starter-kit?budget=mid` → PostHog gets `starter_kit_viewed` with `budget: "mid"` and `platform: "web"` → AC-15
- [ ] Press + → `starter_kit_size_changed` carries the current `budget`; press Add to shopping list on a row → `starter_kit_added_to_list` carries it too → AC-15
- [ ] Press "Budget only" → one `starter_kit_budget_changed` with `from_budget: "mid"`, `to_budget: "budget"`, `source: "control"`, `mode: "bar"`, and nothing about the user → AC-15
- [ ] Press the raise button (use the intercepted tiers from the tasks 4 and 5 section) → `starter_kit_budget_changed` with `source: "raise"` → AC-15
- [ ] Edit `?budget=` by hand and reload → no `starter_kit_budget_changed` → AC-15
- [ ] Mocktails mode with `?budget=budget` → `starter_kit_viewed` and the other kit events carry `budget: "any"` → AC-15
- [ ] Repeat the event checks on mobile (Android emulator, consent accepted) → the same events with `platform: "mobile"` → AC-15
- [x] Web keyboard: Tab from the size control → focus lands on the checked radio with a visible 2px ring; arrow keys move the choice, update the URL, and announce "Kit updated: <range>" → AC-17
- [x] Mobile in dark mode → the tier word under each row (accentSoft) reads clearly, at least 4.5:1 on the row surface → AC-17
- [ ] Switch each app through all nine locales → every new string (choice, tiers, note, early end note, raise buttons, announcement, admin tier strings) is translated, none in English outside `en` → AC-16

### Commands

- [x] `pnpm exec vitest run packages/shared/src/analytics.test.ts` → passes, including the `budget` property and `starter_kit_budget_changed` dropping extra fields → AC-15
- [x] `pnpm exec vitest run apps/web/src/i18n apps/mobile/src/i18n` → every key in all nine locale files on both apps → AC-16

### Value sourcing

- [ ] `budget`, `from_budget`, `to_budget`: the parsed choice before and after the press; start from `?budget=cheap` (parsed as Any) and press Budget only → `from_budget: "any"` → AC-15
- [ ] `source`: which control was pressed (the choice gives `control`, the raise button gives `raise`) → AC-15

## Acceptance-criteria coverage

- AC-1: tracer tiers and the check constraint (task 1), the full review pass (task 2) · AC-2: the propose run and review file · AC-3: privileges, the script validation, Part 3 · AC-4: Part 1 and 2 · AC-13: Part 4, the admin select and filter · AC-5: catalog field, public page · AC-6: choice, param parsing, mocktail hiding · AC-7: tier words · AC-9: cap, reachable only (unit tests) · AC-10: Any regression · AC-11: recompute, expanded reset, Add all · AC-12: `stoppedBy` (unit tests), the early end note, raise button, and zero row state (tasks 4, 5) · AC-8: the note on both apps · AC-14: the mobile screen · AC-17: radio groups and the announcement (task 6 finishes the pass)
- AC-15: the event checks on both apps and the builder tests (task 6) · AC-16: the locale switch and the key tests · AC-17: the radio groups, announcements, focus after a raise, keyboard, and contrast (tasks 4 to 6). Every AC now has a step.
