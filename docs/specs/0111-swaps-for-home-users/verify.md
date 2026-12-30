# Verify: swaps for home users · spec 0111 · updated 2026-12-30
_Steps derived from spec 0111 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

Today only 6 ingredients are reviewed (Lemon, Lemon Juice, Lime, Lime Juice, Simple Syrup, Sugar Syrup), so pick test recipes that use one of them until the top 100 seed lands. The test account (`test@bartendingapp.dev`) can be set up with an exact pantry, or use a throwaway guest.

## UI / manual (web, then the same on mobile)
- [ ] Pantry has Lemon Juice, not Lime Juice. Open a recipe with Lime Juice → an open block under Lime Juice lists Lemon Juice first, marked "In your pantry", with its adjusted amount → AC-1, AC-2, AC-4
- [ ] Same page, switch oz → ml → cl → the swap amount follows the toggle (Agave Syrup under Simple Syrup reads about 2/3 of the line) → AC-4
- [ ] Same page, a line you own → no block under it; staples (Ice, Water) never show one → AC-2, AC-3
- [ ] Simple Syrup line → at most 3 swaps listed, in rank order (Sugar, Agave, Honey); Orgeat (4th) never shows → AC-2
- [ ] A swap that adds an allergen shows "Adds allergens: …"; one with unreviewed allergens shows "Check allergens"; a swap that is already a line of the drink shows "Already in this drink" → AC-4
- [ ] Fresh guest, empty pantry → nothing while loading, then closed "Swaps (N)" toggles; opening one shows the block with no "In your pantry" marks; add a pantry item → the page switches to open blocks → AC-5
- [ ] Web: view source of a recipe page → the server HTML has no swap block or toggle → AC-5
- [ ] A `non_alcoholic` recipe never lists a spirit, liqueur, wine or beer, or unclassified swap → AC-3
- [ ] Mocktail switch on → alcoholic lines show only the 0076 picker; non alcoholic lacking lines still show blocks with no alcoholic swap → AC-6
- [ ] With a block open: batch panel, shopping list and pantry buttons, Make it mode, and the strength estimate are unchanged; print preview shows no block or toggle → AC-7
- [ ] A recipe version page (spec 0083) and a standalone version page → no swap blocks → AC-7
- [ ] Drink ideas page, homepage carousel, web pantry page, mobile drink ideas section and carousel → a drink missing an ingredient you can swap reads "{missing} (you have {swap})" → AC-8, AC-9
- [ ] A drink that uses Lemon Juice and is missing Lime Juice, while you own Lemon Juice → no "(you have Lemon Juice)" label → AC-8
- [ ] A drink missing 4 ingredients, one labeled → 3 names plus "+1 more" → AC-9
- [ ] Mobile card in `es` → the whole missing line reads in Spanish ("Falta: …") → AC-9, AC-10
- [ ] Switch to `es` → swap names and the label read in Spanish; a note with no current translation shows English → AC-1, AC-10
- [ ] Regression: Quick Build 86'd banner, Service menu hint, mocktail picker and version, swap admin page all behave as before; an old persisted Quick Build payload still renders → AC-13

## Analytics
- [ ] With consent on, the first open block sends one `home_swaps_shown` (`lines_with_swaps`, `owned_swap_lines`, `mocktail_mode`, `platform`); toggling units, the mocktail switch, the locale, or refetching the pantry never sends a second → AC-11
- [ ] Opening a closed toggle sends `home_swaps_opened` once per line per mount; closing and reopening sends nothing more → AC-11
- [ ] With analytics off (web consent declined, mobile `isAnalyticsDisabled`) → neither event is sent → AC-11

## Value sourcing
- [ ] Candidate swaps and rank come from `ingredient_substitutes.rank` → reorder ranks in the admin swap editor and reload → AC-1
- [ ] Reviewed gate: an ingredient with swap rows but null `substitutes_reviewed_at` gets `swaps: []` → AC-1
- [ ] Swap name and note localize from `p_locale`, and a note translation shows only while `source_note_hash = note_hash` → AC-1
- [ ] Pantry state: the swap block and the "In pantry" button always agree (same `usePantry()` list), also in mocktails only mode → AC-2, AC-5
- [ ] Alcohol free comes from `alcoholic_status = 'non_alcoholic'`; mocktail mode from `useMocktail()?.version` → AC-3, AC-6
- [ ] Owned swap label comes only from the caller's own `pantry_items` (another account sees its own labels) → AC-8
- [ ] Label name follows the `locale` argument, English fallback → AC-8

## Commands
- [ ] `pnpm test` → green (home swap selection, display state, pantry state, mapping, analytics builders, `missingIngredientParts`, `--top` ranking) → AC-1 to AC-5, AC-9, AC-11, AC-12
- [ ] `docs/specs/0111-swaps-for-home-users/parity-check.sql` for a given user → same hashes before and after the drink ideas migration (done 2026-12-30 for two users: identical) → AC-8
- [ ] `pnpm --filter @bartendingapp/shared propose-ingredient-substitutes --top 5 --limit 1` → exits with a "can't be combined" message → AC-12
- [ ] After the spec 0076 seed is applied: `--top 100`, review, apply in the SQL editor, `translate-catalog` → swaps show on most top recipes on both apps → AC-12

## Acceptance-criteria coverage
- AC-1 recipe line swaps, locale, value sourcing · AC-2 open block steps · AC-3 alcohol free, staples · AC-4 amount, allergens, already in drink · AC-5 empty pantry, server HTML · AC-6 mocktail switch · AC-7 read only, print, version pages · AC-8 labels, recipe line exclusion, parity · AC-9 labels, cap, mobile line · AC-10 locale steps · AC-11 analytics · AC-12 seed commands · AC-13 regression
