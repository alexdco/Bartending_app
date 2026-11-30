# Verify: Buy one bottle, unlock more drinks · spec 0070 · updated 2026-11-30
_Steps derived from spec 0070 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

Run each UI step on web (`/pantry`) and on mobile (the pantry screen, section in the list footer) unless it says one app.

## UI / manual
- [ ] Empty pantry: open the pantry with no items → no "One more ingredient" section, no spinner, and the network tab shows no `rank_unlock_ingredients` call → AC-1
- [ ] Add one ingredient (for example gin) → the section appears below the pantry list and, on web, above drink ideas → AC-1
- [ ] Pantry where nothing is one ingredient away → no section at all → AC-1
- [ ] Rows show the localized name and a pluralized phrase: "Makes 1 more drink" for one, "Makes 7 more drinks" for several → AC-4
- [ ] Rows are ordered by count, highest first; rows with equal counts are in name order → AC-3
- [ ] With more than 5 qualifiers, only 5 show plus "Show more"; tapping it reveals the rest (never more than 20). With 5 or fewer, no "Show more" → AC-3
- [ ] Expand a row → up to 3 drink names in fame order, each opens that recipe; a row that unlocks more than 3 shows "and N more" → AC-5
- [ ] Tap "Add to shopping list" → both row buttons disable at once; a fast double tap sends one request; after the refetch the button reads "On your list" (disabled) and the row stays in place → AC-6
- [ ] An ingredient already on the shopping list shows "On your list" on first render → AC-6
- [ ] Tap "I have it" on an ingredient not on the list → it joins the pantry, the row leaves the ranking, drink ideas grows, and "Unlocked N drinks" shows with the row's count at tap time → AC-7
- [ ] Tap "I have it" on an ingredient that is on the shopping list → the list row is gone too (check the shopping list page) → AC-7
- [ ] "I have it" on the only row → the section disappears but the "Unlocked N drinks" line stays; it clears on the next ranking action or on leaving the page → AC-7
- [ ] Turn on the adult mocktails filter (or use a mocktails only guest) → no alcoholic recipe is counted, no alcoholic ingredient ranks, and a hidden alcoholic pantry row does not make a mocktail look closer → AC-8
- [ ] Add or remove a pantry item from search or the Remove button, and add, remove, or buy on the shopping list page, then return → the counts match the new state once the refetch lands → AC-9
- [ ] Throttle or block the RPC → spinner while loading, then the error with Retry; the pantry list keeps working → AC-10
- [ ] Block the add or buy request → that row shows an inline error and its buttons are enabled again → AC-10
- [ ] With PostHog consent given, each action fires exactly one event (`unlock_ingredient_added_to_list` or `unlock_ingredient_marked_owned`) with only `ingredient_id`, `unlock_count`, `rank`; a row revealed by "Show more" reports its rank in the full list (for example 7) → AC-11
- [ ] Switch to Spanish (and one more locale such as ru or zh) → ingredient and drink names, headings, buttons, and plural phrases are translated, with English names as fallback → AC-12

## Value sourcing
- [ ] Two accounts with different pantries see different rankings; neither reflects the other's pantry or list (source: `auth.uid()`) → AC-2
- [ ] A recipe needing two missing ingredients counts for neither; a recipe listing the missing ingredient on two lines counts for nothing (same as drink ideas) → AC-2
- [ ] A missing staple (ice, water) never ranks (source: `ingredients.is_staple`) → AC-2
- [ ] An admin soft deletes a counted recipe → its count drops by one after refetch (source: `recipes.deleted_at`) → AC-2
- [ ] Owning a reviewed substitute does not count as owning the ingredient → AC-2
- [ ] Change the UI locale → names change without a stale cache entry (locale is part of the query key) → AC-12
- [ ] Toggle the mocktails filter → the ranking refetches under a different key and changes (source: `useMocktailsQuery`, waits for `ready`) → AC-8
- [ ] "Unlocked N drinks" uses the count the user saw, not the refetched value → AC-7
- [ ] Every recipe a row unlocks also shows in drink ideas with exactly one missing ingredient (paging through drink ideas if needed) → AC-2

## Commands
- [ ] `pnpm vitest run packages/shared/src/unlockIngredients.test.ts packages/shared/src/analytics.test.ts` → all pass → AC-2, AC-5, AC-11
- [ ] `pnpm --filter web typecheck && pnpm --filter mobile typecheck` → clean → all
- [ ] `pnpm vitest run apps/web/src/i18n apps/mobile/src/i18n` → all pass (locale parity, plural forms, reviewed placeholders) → AC-12
- [ ] SQL as an anonymous caller with no session: `select * from public.rank_unlock_ingredients()` → raises `28000` → security model

## Acceptance-criteria coverage
- AC-1: empty pantry, first item, no qualifier steps
- AC-2: value sourcing steps (session, two missing, duplicate line, staple, deleted, substitute, agreement with drink ideas)
- AC-3: order step, Show more step
- AC-4: plural phrase step
- AC-5: expand step, shared test
- AC-6: add to list steps
- AC-7: I have it steps, last row step, tap time count step
- AC-8: mocktails step, mocktails key step
- AC-9: invalidation step
- AC-10: load error and row error steps
- AC-11: analytics step, shared test
- AC-12: locale steps, i18n tests
