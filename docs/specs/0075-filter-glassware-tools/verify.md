# Verify: Filter by glassware and tools · spec 0075 · updated 2026-12-01

_Steps derived from spec 0075 acceptance criteria and its Value sourcing table. `/check verify` runs these; `/test` locks the durable ones._

Milestones covered so far: **Thread and web search** and **Web drink ideas and glass families**. The AI drink ideas, mobile, and finish milestones add their own steps when they land.

## UI / manual (web, signed in as the test account)

- [ ] With no gear saved, open `/search` and `/drink-ideas` → no "Needs a …" chips, no glass notes, no "Only drinks I can make with my gear" chip; lists look as before → AC-5
- [ ] Open `/pantry` → a My gear section sits below the bottles, with Tools (Shaker, Mixing glass, Blender, "I have none of these") and Glassware (seven families, each with an example line, plus "I have none of these") → AC-4
- [ ] Both groups show "Not set: we assume you have everything." and the "Only drinks I can make with my gear" switch is disabled with "Set your tools first" → AC-4
- [ ] Tick Shaker → only Shaker is checked, the Tools unset hint goes away, the switch becomes enabled → AC-5, AC-4
- [ ] Untick Shaker → nothing is checked but "I have none of these" now shows checked (the group is empty, not unset) → AC-5
- [ ] Tick "I have none of these" under Glassware → every family is unchecked; tick Coupe's family (Stemmed) → "none" unchecks → AC-4
- [ ] Tick three tool boxes quickly → the Network tab shows one `user_gear` upsert about 600 ms after the last tick, carrying all three → AC-18
- [ ] With DevTools set to Offline, tick a box → it reverts after the save fails and "Couldn't save your gear…" shows → AC-18
- [ ] Set tools to Shaker only, search "margarita" → shaken and stirred drinks have no chip, blended ones show "Needs a blender" → AC-3, AC-6
- [ ] Set tools to Mixing glass only → stirred drinks have no chip, shaken drinks show "Needs a shaker" → AC-3
- [ ] Set Glassware to Short only, search a coupe drink (for example "Clover Club") → it shows "Best in a stemmed glass" in muted text and is still listed → AC-6, AC-7
- [ ] Turn on the "Only drinks I can make with my gear" chip on search → blended drinks disappear and the first page still holds 20 cards; the switch on Pantry is now on too → AC-7, AC-8
- [ ] Set tools to "I have none of these", keep the filter on, search "daiquiri" → "No drinks match your gear" with a "Show all drinks" button; click it → the filter turns off and the drinks appear → AC-11
- [ ] With the same gear, search "xyznope" → the usual no results copy, not the gear empty state → AC-11
- [ ] Reload `/search` with gear set → the server list shows first, then the labelled list replaces it once; with gear unset, no second search request is sent → AC-12, AC-13
- [ ] Change gear on Pantry, then go back to `/search` and `/drink-ideas` → labels and filtering reflect the new gear without a manual reload → AC-13
- [ ] On `/drink-ideas` and the Pantry "Drink ideas" section → the same chips, glass notes, filter chip, and gear empty state as search → AC-9, AC-7, AC-8, AC-11
- [ ] Turn on mocktails only mode with the gear filter on → only mocktail safe drinks you have the tools for → AC-15
- [ ] Sign in as a second account → none of the first account's gear shows → AC-14
- [ ] After deploying `generate-drink-idea`: set tools to none, then generate a few AI drink ideas on Pantry → every idea is built or layered (no shaking, stirring, or blending in the steps) → AC-10
- [ ] Set tools to just a shaker → ideas may be shaken or stirred, never blended → AC-10
- [ ] Set tools to just a blender and glass families to tall only → ideas are built, layered, or blended, and the steps tend to name a tall glass (a hint, never checked) → AC-10
- [ ] With gear unset (an account with no `user_gear` row), generate an idea → works as before, no gear lines in the prompt → AC-10
- [ ] Look at any AI idea response in the Network tab → it has no `method` field → AC-10
- [ ] In the function logs, a failed attempt shows reason `tool_mismatch`; if both attempts fail, the quota count for the day does not go up → AC-10

## UI / manual (mobile, dev client, signed in as the test account)

- [ ] Open Pantry → below the bottles (and below "unlock more drinks") is My gear: Tools (Shaker, Mixing glass, Blender), Glassware (seven families, each with its example line), an "I have none of these" box per group, and the "Only drinks I can make with my gear" switch → AC-4
- [ ] With gear unset → each group shows "Not set: we assume you have everything." and the switch is disabled with the hint "Set your tools first" → AC-4, AC-5
- [ ] Tick Shaker → only Shaker is checked, the unset hint goes away, and the switch turns on; untick it → the group is empty and "I have none of these" shows checked → AC-4, AC-5
- [ ] Tick "I have none of these" while items are ticked → every item clears; tick an item → "none" unchecks → AC-4
- [ ] Tick three boxes quickly → the checkboxes update at once and the network shows one upsert about 600 ms later → AC-18
- [ ] Turn on airplane mode and tick a box → after the save fails, the box reverts and "Couldn't save your gear" shows → AC-18
- [ ] With tools = Shaker, search "margarita" → blended drinks show a "Needs a blender" label, and shaken and stirred ones show none → AC-6, AC-3
- [ ] Set glassware to Short only → coupe drinks show "Best in a stemmed glass" and stay listed → AC-6, AC-7
- [ ] On search, tap the "Only drinks I can make with my gear" chip → blended drinks disappear, the switch on Pantry is now on too, and the list still fills pages as you scroll → AC-7, AC-8
- [ ] Set tools to none, filter on, search a term that only matches shaken drinks → "No drinks match your gear" with "Show all drinks"; tap it → the filter turns off and the drinks come back → AC-11
- [ ] Search a term that matches nothing → the usual "No recipes found" copy, not the gear one → AC-11
- [ ] Open Drink ideas → the same labels, notes, filter chip, and gear empty state as search, and the chip is hidden while the pantry is empty → AC-9, AC-8, AC-11
- [ ] With gear unset → search and Drink ideas look exactly as before (no labels, no chip) → AC-5
- [ ] Change gear on web, then pull up search on mobile after reopening the screen → the mobile list follows the new gear → AC-8, AC-13
- [ ] On a cold start with gear set, search shows a spinner until gear loads, then the labelled list (never an unlabelled list that swaps) → AC-12
- [ ] Switch the app language (for example to Japanese) → every gear string on Pantry, search, and Drink ideas is translated → AC-17 (mobile strings)

## Commands

- [x] Run `supabase/tests/gear_search_check.sql` in the SQL editor → every line PASS (run 2026-12-01; one INFO line: 2 catalog rows still read `Collins Glass`) → AC-1, AC-2, AC-3, AC-5, AC-6, AC-7, AC-11, AC-14, AC-15
- [x] Run `supabase/tests/gear_drink_ideas_check.sql` → every line PASS (run 2026-12-01) → AC-3, AC-5, AC-6, AC-7, AC-11, AC-14, AC-15
- [x] `pnpm test` → `gear.test.ts` (TS and SQL glass maps match), `gearSaveQueue.test.ts`, `drinkIdeas.test.ts`, `recipes.test.ts`, and the four glass write path tests pass (2026-12-01) → AC-1, AC-2, AC-3, AC-18
- [x] `pnpm test` → 2122 tests pass, including `apps/mobile/src/i18n/locales.test.ts` with the `gear` keys in all nine mobile locales; `pnpm --filter mobile exec tsc --noEmit` and `pnpm --filter mobile lint` are clean (2026-12-01) → AC-17 (mobile strings)
- [x] `pnpm test` → `generate-drink-idea/idea-checks.test.ts` passes: owned, shaker for stirring, mixing glass not for shaking, none, missing or invalid method, unset skips the rule, check order, `method` stripped, the hand copy matches `packages/shared/src/gear.ts`, prompt lines, and retry hint (2026-12-01) → AC-10

## Value sourcing

- [ ] "Needs a …" chip → comes from `missing_tool` (Network tab response of `search_recipes` / `match_recipes_to_pantry`), worded by `gear.needs.<tool>`
- [ ] "Best in a … glass" note → comes from `missing_glass_family`, worded by `gear.bestIn.<family>`
- [ ] Which rows are hidden → with the filter on, the RPC request carries `use_gear: true` and the response omits the rows; no client side filtering
- [ ] Gear empty state → shows only after an empty page 1 plus a probe call (`use_gear` absent, `page_limit: 1`) that returns a row (decision made during /develop: the probe stands in for `hidden_by_gear` on an empty page)
- [ ] Whether `use_gear` is sent → only when either gear group is set (check the RPC body with gear unset vs set)
- [ ] Filter chip visibility and state → appears only once tools are set; its pressed state matches `user_gear.only_my_gear`
- [ ] Query keys → the TanStack Query devtools show `gearKey` as `"off"` with gear unset and as the row's `updated_at` once set
- [ ] My gear switch enabled or disabled → follows `user_gear.tools` (null disables it)
- [ ] My gear checkboxes and unset hints → follow `user_gear.tools` and `user_gear.glass_families` (null shows the hint)
- [ ] Family example lines → come from `gear.familyExamples.<family>` in the locale file
- [ ] Mobile: whether `use_gear` is sent, the chip, the switch, and query keys follow the same sources as web (`useGearListState` in `apps/mobile/src/pantry/use-gear.ts`); check the RPC body in the dev client network inspector with gear unset vs set
- [ ] AI prompt tools, methods, and glass hint → come from the caller's own `user_gear` row (read with their JWT); change the row and the next idea follows it
- [ ] AI idea check → uses the model's `method` field; the retry hint lists the methods `allowedMethods(tools)` gives

## Finish: analytics, locales, accessibility, mocktails (updated 2026-12-01)

### UI / manual
- [ ] Web, consent given, PostHog live events open: on Pantry, tick shaker, then mixing glass, then a glass family within the debounce window → exactly one `gear_updated` arrives, with `tools_count` 2 and `glass_families_count` 1 (null for a group still unset) → AC-16
- [ ] Turn the My gear switch on → one `only_my_gear_toggled` with `enabled: true`, `surface: "my_gear"`, and no `gear_updated` (only the toggle changed) → AC-16
- [ ] Toggle the filter chip on search → `surface: "search"`; on drink ideas and on the Pantry drink ideas list → `surface: "drink_ideas"`; press "Show all drinks" on the gear empty state → `enabled: false`, `surface: "empty_state"` → AC-16
- [ ] Force a gear save to fail (offline) → the UI rolls back and no `gear_updated` is sent → AC-16
- [ ] Before consent, and in mocktails only mode, repeat the ticks and toggles → no gear event reaches PostHog → AC-16
- [ ] Mobile, age gate confirmed: repeat the tick and toggle steps on Pantry, search, and drink ideas → the same events and surfaces; in mocktails mode nothing is sent → AC-16
- [ ] Mocktails only mode with tools set to just a mixing glass and the filter on: search and drink ideas show only mocktail safe recipes that need no shaker or blender → AC-15
- [ ] Switch the app to each of the nine locales: the My gear section, chips, notes, switch hint, unset hints, and gear empty state show translated text, never a raw key → AC-17
- [ ] Screen reader (VoiceOver or TalkBack, and a desktop reader on web): each gear group is announced with its heading, every checkbox and the switch have a spoken label, and the disabled switch reads its hint → AC-17

### Commands
- [x] `pnpm vitest run packages/shared/src/gearAnalytics.test.ts packages/shared/src/gearSaveQueue.test.ts` → all pass (13 tests, run 2026-12-01) (events carry counts only; one `onSaved` per settled save, with the baseline) → AC-16
- [x] Key parity script (run 2026-12-01: 37 keys, 0 missing on both apps): every `gear.*` key in `en.json` exists and is non empty in all nine files under `apps/web/messages` and `apps/mobile/src/i18n/locales` → AC-17
- [ ] `pnpm --filter web test:a11y` on Pantry and search → no serious or critical axe violations. Owed: this suite is spec 0058 / feature 61, not built yet; run it once that lands → AC-17

### Value sourcing
- [ ] `tools_count` and `glass_families_count` → array length of the saved row (null when that group is null); vary it by setting a group to "none" (0) versus leaving it unset (null)
- [ ] `surface` → the control that fired it, never inferred from the route
