# Verify: Home bar starter kit · spec 0077 · updated 2026-12-02
_Steps derived from spec 0077 acceptance criteria and its Value sourcing table. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual (web, then repeat on mobile)
- [ ] Open the pantry page → a "Build a starter kit" link shows; empty the pantry → the empty state shows "Not sure where to start? See a starter kit"; both open the kit (web `/[locale]/starter-kit`, mobile `starter-kit` screen, not in the tab bar) → AC-1
- [ ] As a brand new guest (private window, no sign in) open the kit → it loads for the anonymous session → AC-1
- [ ] With an empty pantry, bar mode → 6 numbered rows, each with a name, "+N drinks", and a running total that never decreases; the baseline reads "With your bottles you can make 0 drinks" → AC-2, AC-4, AC-7
- [ ] Add only a juice or syrup (e.g. Lime Juice) to the pantry → the bar kit baseline and rows do not change (mixers are assumed) → AC-2, AC-4
- [ ] Add the kit's row 1 ingredient to the pantry, go back to the kit → the old row 2 is now row 1 and the baseline went up by row 1's old "+N" → AC-5, AC-10
- [ ] Mark a bottle bought from the shopping list, or add one through "I have it" on the pantry ranking → the kit recomputes when the pantry refetch lands, and that bottle is no longer a row → AC-10
- [ ] Switch the language to es, then ja → ingredient and recipe names localize (English fallback where no translation), counts use the locale's plural forms → AC-5, AC-15
- [ ] Find a "+0 drinks" row (or use a pantry that leaves only two bottle recipes) → it shows "Gets you closer to N drinks" and has no Show drinks control → AC-6, AC-8
- [ ] Expand a row with more than 3 completed drinks → up to 3 recipe links in fame order, then "and N more"; each link opens the recipe → AC-8
- [ ] Press + up to 12 and − down to 3 → buttons disable at the ends, focus moves to the size number when the pressed button disables, the first rows stay the same across sizes; web URL shows `?size=N` with the locale prefix kept → AC-9, AC-17
- [ ] On web, load `?size=abc`, `?size=2`, `?size=13`, `?size=6.5`, and `?size=4&size=5` → each shows 6 → AC-9
- [ ] Tap "Add to shopping list" twice fast on one row → one request; the button stays disabled until the list refetch, then shows "On your list"; reload → still "On your list" → AC-11
- [ ] Tap "Add all to shopping list" → every shown row not yet on the list is added in one request; the button then disables because every row is on the list → AC-11
- [ ] With the network offline, tap Add on a row, then Add all → an inline error shows next to the control that failed and the buttons return to their previous state → AC-11, AC-13
- [ ] Turn on mocktails mode (or the adult mocktails filter) → the title reads "Mocktail starter kit", copy says items, baseline says "You can make N mocktails now", and no alcoholic ingredient or recipe appears; add a spirit to the pantry first and confirm it changes nothing → AC-3, AC-4
- [ ] Switch mocktails mode while on the page → the spinner shows, then the other kit; expanded rows and pending states reset → AC-13
- [ ] Use a pantry that already makes every counted recipe (or test on a catalog fixture) → "You can already make every drink in the catalog", no list, size control, or Add all → AC-12
- [ ] Block the `starter_kit_catalog` request (dev tools) → error with Retry in the list area, header and links still work; Retry recovers → AC-13
- [ ] Web page source → localized `<title>` and description, `robots` noindex; `/sitemap.xml` has no starter kit URL → AC-16
- [ ] With PostHog consent on, open the kit, change the size, add one row, add all → exactly one `starter_kit_viewed` (none on size change or Retry), one `starter_kit_size_changed` per press (none for a hand edited URL), and `starter_kit_added_to_list` with `scope` one (ingredient_id, rank) and all (nulls); `platform` is web or mobile → AC-14
- [ ] Screen reader pass on both apps: the kit is an ordered list, expand controls announce expanded state, the size buttons read "Fewer bottles" / "More bottles", and a successful add or Add all is announced → AC-17

## Value sourcing
- [ ] Kit mode: flip mocktails mode → the RPC call gains `mocktails_only: true` and the catalog query key changes → mode from `useMocktailsQuery`
- [ ] Kit size: change `?size` (web) or the `size` param (mobile) → only the shown slice changes, never a refetch → `parseStarterKitSize`
- [ ] Counted recipes and candidates: run `supabase/tests/starter_kit_catalog_check.sql` → bar and mocktail counts match direct counts, no duplicate display names → `starter_kit_catalog`
- [ ] Owned items: a pantry item outside the catalog (a mixer in bar mode, a spirit in mocktail mode) never changes `ownedCount` or the baseline → `usePantry` ∩ `catalog.ingredients`
- [ ] Tie break fame: two candidates completing the same count are ordered by fame sum (covered by `starterKit.test.ts`) → `recipes.fame_score`
- [ ] Display names: switch locale → names change and fall back to English where untranslated → RPC `name` via `resolve_locale`
- [ ] "On your list": add an item from the shopping list page, return → the row shows "On your list" → `useShoppingList`

## Commands
- [ ] `pnpm vitest run packages/shared/src/starterKit.test.ts packages/shared/src/shoppingList.test.ts packages/shared/src/analytics.test.ts` → all pass → AC-2 to AC-12, AC-14
- [ ] `pnpm vitest run apps/web/src/app/route-metadata.test.ts apps/web/src/i18n apps/mobile/src/i18n` → all pass → AC-15, AC-16
- [ ] Paste `supabase/tests/starter_kit_catalog_check.sql` into the SQL editor → counts match, no duplicate names, `PASS: no session raises 28000` → AC-1, AC-2, AC-3
- [ ] `pnpm --filter web typecheck`, `pnpm --filter mobile typecheck`, `pnpm --filter @bartendingapp/shared typecheck` → clean

## Acceptance-criteria coverage
- AC-1 pantry links, guest access, no session check · AC-2 empty pantry, mixers assumed · AC-3 mocktail mode · AC-4 baseline · AC-5 row order, ties, locale · AC-6 zero gain rows · AC-7 row numbers · AC-8 previews · AC-9 size control and param parsing · AC-10 pantry changes · AC-11 add and Add all · AC-12 complete states · AC-13 loading, errors, mode switch · AC-14 analytics · AC-15 locales · AC-16 metadata · AC-17 screen reader pass
