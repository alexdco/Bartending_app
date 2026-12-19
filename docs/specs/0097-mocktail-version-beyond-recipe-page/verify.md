# Verify: Mocktail version beyond the recipe page · spec 0097 · updated 2026-12-18
_Steps derived from spec 0097 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

Before you start: these need recipes in `mocktail_version_recipes` (47 live on 2026-12-18). Use the test account (an admin with a pantry), or a guest for the guest steps.

## UI / manual (web)

### Search (thread milestone)
- [ ] Open `/search` as an adult with mocktails mode off → a "Mocktail versions" chip shows next to the status filter → AC-3, AC-5
- [ ] Turn the chip on, type "negroni" → every result has a "Mocktail version" badge and links to `/recipes/{slug}?mocktail=1` → AC-3, AC-6
- [ ] With the chip on, pick "Alcoholic" → the chip turns off; turn the chip back on → the status filter clears → AC-4
- [ ] Turn on mocktails only mode (or the adult mocktails filter) → no chip, and no request carries `mocktail_version_only` → AC-2, AC-5

### Drink ideas (web milestone)
- [ ] Put Non alcoholic gin, Non alcoholic sweet vermouth, and Non alcoholic bitter aperitif in the pantry, no gin → `/drink-ideas` shows the Negroni with a "Mocktail version" badge, linking with `?mocktail=1`, and no missing alcoholic lines → AC-7, AC-9
- [ ] Add gin, sweet vermouth, and Campari too → the Negroni card flips to the original (no badge, plain link) and appears once → AC-8
- [ ] The homepage drink ideas carousel shows the same badge and link for a mocktail match → AC-9
- [ ] Turn on mocktails only mode → drink ideas show no mocktail badges and match today's results → AC-2

### Recipe page owned picks (web milestone)
- [ ] Own the rank 2 swap for a line (not rank 1), open the recipe with `?mocktail=1` → that line selects the owned swap by default → AC-10
- [ ] Pick the rank 1 swap yourself, then add or remove an unrelated pantry item → your pick stays → AC-10
- [ ] As a guest with an empty pantry → defaults follow rank order → AC-10
- [ ] With PostHog debug on, selecting the swap that is already the owned default sends no `mocktail_alternative_picked` → AC-10

### Party planner (web milestone)
- [ ] On your plan, a Negroni card shows a "Serve as mocktail" switch (`role="switch"`, `aria-checked`) → AC-12, AC-18
- [ ] Flip it on → the switch is disabled while saving, the card shows "Mocktail version" under the name, the batch and merged list show the swap ingredients, and Send puts Non alcoholic gin on the shopping list → AC-12, AC-13
- [ ] Go offline (DevTools), flip the switch → it reverts and shows the plan save error → AC-12
- [ ] A drink with no full mocktail version and `as_mocktail` false shows no switch → AC-12
- [ ] Make a drink lose its full version (admin swap editor: remove the gin swaps, or set `as_mocktail = true` on a lower alcohol only drink in the SQL editor) → the card says "This drink no longer has a full mocktail version", the other drinks' even shares grow, and it is gone from the merged list and send → AC-14
- [ ] Click "Serve the original" → the drink counts again as the original → AC-14
- [ ] Turn on mocktails only mode → no switch on any card; a non mocktail safe drink shows the hidden state whatever its `as_mocktail` → AC-2

### Shared page (web milestone)
- [ ] Share the plan, open `/p/{token}` in a private window → the mocktail drink shows "Mocktail version", and the merged list totals match the owner's in the same unit → AC-15
- [ ] A lost drink shows the notice without "Serve the original", and there is no switch anywhere → AC-15

### Add to party (web milestone)
- [ ] On a full mocktail recipe with the switch on, Add to party → a plan → added with the usual message, and the plan card shows "Mocktail version" → AC-16
- [ ] On a lower alcohol only recipe with the switch on, add it → "Added as the original. This drink has no full mocktail version." and the card is the original → AC-16
- [ ] With the switch on, pick a plan that already has the drink (it stays selectable) → "Already in this plan. Switch it to mocktail on its card." and the drink is unchanged → AC-16
- [ ] With the switch off → the chooser and message behave as before (an already added plan is disabled) → AC-16

### Mobile (mobile parity milestone)
- [ ] Search screen, with `mocktail_version_available()` true: a "Mocktail versions" chip sits in the status chip row; turn it on → only view recipes, each card shows a "Mocktail version" badge, and VoiceOver or TalkBack reads the drink name followed by "Mocktail version" → AC-3, AC-6, AC-18
- [ ] With the chip on, tap "Alcoholic" → the chip turns off; turn the chip on again → the status chip clears → AC-4
- [ ] Leave search and come back → the chip is off again → AC-3
- [ ] With the view empty (or the RPC failing) → no chip, and no request carries `mocktail_version_only` → AC-5
- [ ] Tap a badged search card → the recipe screen opens with the mocktail switch on (`mocktail=1`) → AC-6
- [ ] Drink ideas screen and the homepage carousel, with a pantry of the Negroni's non alcoholic swaps → the Negroni card shows the badge and opens the mocktail version; its missing list names only non alcoholic lines → AC-9
- [ ] Recipe screen with Non alcoholic gin owned and ranked second → the switch on selects it by default; pick the rank 1 swap → it sticks after the pantry refetches → AC-10
- [ ] Party plan screen: a Negroni card shows "Serve as mocktail"; turn it on → "Mocktail version" under the name, the batch and merged list switch to the swap ingredients, and sending adds Non alcoholic gin to the shopping list → AC-12, AC-13
- [ ] In airplane mode, flip the party switch → it reverts and shows the save error → AC-12
- [ ] A drink saved as mocktail whose version is no longer full → "This drink no longer has a full mocktail version" and "Serve the original"; it takes no share and stays out of the list; tapping the action restores it → AC-14
- [ ] Recipe screen Add to party, switch on: full recipe adds as mocktail; lower alcohol only adds the original with its message; an already added plan stays tappable (still tagged "Added") and says "Already in this plan…"; switch off → as before → AC-16
- [ ] Mocktails only mode (and the adult filter) on mobile → no chip, drink ideas unchanged, no party switch → AC-2

## Value sourcing checks
- [ ] Full version: for one recipe in and one out of `mocktail_version_recipes`, the party switch shows only for the one in → view vs `hasFullMocktailVersion`
- [ ] Mocktails mode: flip the mode and the adult filter in turn; each hides every new surface → `shouldFilterMocktails`
- [ ] Owned swap: a drink idea counts a swap only when it is one of that line's top 3 by rank (move one to rank 4 in the admin swap editor and it stops counting) → `pantry_items` joined to `ingredient_substitutes`
- [ ] Party lines: an owner who owns a rank 2 swap still sees the rank 1 swap in the plan list, owner and co-host alike → `buildMocktailVersion({ picks: {} })`
- [ ] Add to party `asMocktail`: switch on and off, full and lower alcohol only, give the four outcomes above → switch state plus `hasFullMocktailVersion`

## Commands
- [ ] `pnpm --filter @bartendingapp/shared typecheck`, `pnpm --filter web typecheck`, and `pnpm --filter mobile typecheck` → clean
- [ ] `pnpm vitest run packages/shared/src/partyPlans.test.ts packages/shared/src/partyPlan.test.ts packages/shared/src/mocktailVersion.test.ts` → pass → AC-1, AC-10, AC-13, AC-14, AC-16
- [ ] Run `supabase/tests/mocktail_version_beyond_recipe_check.sql` in the SQL editor → the raised report shows PASS on all 12 lines (or SKIP on 6 to 8 with no Negroni in the view) → AC-1, AC-2, AC-3, AC-5, AC-7, AC-8, AC-11. On 2026-12-18 the read only checks 1 to 5, 11, 12 passed live; 6 to 10 (the matcher) still owe this run
- [ ] `pnpm vitest run packages/shared/src/mocktailVersionAnalytics.test.ts` → pass → AC-17

## Analytics and accessibility (finish milestone)
- [ ] Web, PostHog debug on (analytics consent given): flip the search chip on and off → one `mocktail_version_filter_toggled` each, with only `enabled` and `platform: "web"`; picking a status that turns the chip off sends none → AC-17
- [ ] Open a drink ideas card (page and homepage carousel), once for an original and once for a mocktail match → `drink_idea_opened` with `recipe_id`, `version` (`original` or `mocktail`), `platform` → AC-17
- [ ] Flip a party card's "Serve as mocktail" switch, then use "Serve the original" on a lost drink → one `party_drink_mocktail_toggled` per saved change with `source: "card"`; a failed (offline) save sends none → AC-17
- [ ] Add to party with the recipe switch on for a full mocktail recipe → `party_drink_mocktail_toggled` with `enabled: true`, `source: "add_to_party"`; the original, lower alcohol only, or already in plan outcomes send none → AC-17
- [ ] Repeat one of each on mobile → the same events with `platform: "mobile"` → AC-17
- [ ] Decline analytics consent (web) or turn analytics off (mobile) → none of the three events fire → AC-17
- [ ] Inspect the search chip → `aria-pressed` flips (web); VoiceOver or TalkBack reads it as a selected toggle (mobile) → AC-18
- [ ] Switch the app language through all 9 locales → the chip, badge, switch label, lost notice, "Serve the original", and both add to party messages are translated, never a raw key → AC-18

## Acceptance-criteria coverage
- AC-1: Commands (SQL check), Value sourcing · AC-2: Search, Drink ideas, Party · AC-3 to AC-6: Search · AC-7 to AC-9: Drink ideas · AC-10: Recipe page · AC-11 to AC-14: Party · AC-15: Shared page · AC-16: Add to party · AC-17: Analytics and accessibility, Commands · AC-18: Analytics and accessibility, Party, Mobile
