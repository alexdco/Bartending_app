# Verify: Dismiss an unlock suggestion · spec 0093 · updated 2026-12-14
_Steps derived from spec 0093 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

Web steps cover build tasks 1 to 5. Mobile (task 6) and the other locales on mobile (task 7) add their own steps when they land.

## UI / manual (web, `/pantry`, signed in as the test account with a pantry)
- [ ] Each ranked row shows an × button third, after "Add to shopping list" and "I have it"; its accessible name is "Hide <name> from suggestions" → AC-1
- [ ] Click × on the top row: it leaves the list at once, with no confirm dialog; the status line reads "<name> hidden" with an Undo button → AC-2, AC-3
- [ ] Double click × quickly: only one dismissal row exists for that ingredient (check `unlock_dismissals` in the SQL editor) → AC-2
- [ ] Hide A, then hide B: the line names B only; A is restorable only from the hidden list → AC-3
- [ ] Hide, then click "I have it" on another row: the hidden line is replaced by "Unlocked N drinks" → AC-3
- [ ] Hide, then toggle the adult mocktails filter: the status line clears → AC-3
- [ ] Hide, then Undo: the row comes back at its old position and the line clears → AC-4
- [ ] "Hidden (N)" shows under the ranking, collapsed, with N equal to the number of entries; it is absent when nothing is hidden → AC-7
- [ ] Open it: entries are most recently hidden first, each with its name, "Makes N more drinks" when it would rank today, and Show again → AC-8
- [ ] Show again: the entry leaves the list, N drops by one, the ingredient returns to the ranking, the toggle stays open; at N = 0 the toggle disappears → AC-9
- [ ] Show again on the ingredient the status line names: the line clears too → AC-3
- [ ] Hide every ranked row: the section switches straight to the heading, "You've hidden every suggestion." and the toggle, with no flash of an empty page → AC-10
- [ ] With 6+ ranked rows, hide 3: "Show more" still reaches 20 rows when 20+ qualify → AC-5
- [ ] Reload after a hide: the row is still gone and listed under Hidden → AC-6
- [ ] DevTools offline, then hide: the row returns with "Couldn't hide that. Try again." under it, and its buttons are enabled → AC-12
- [ ] Offline, then Undo: the line stays with "Couldn't bring that back. Try again." after Undo → AC-12
- [ ] Offline, then Show again: the entry stays with the same error under it → AC-12
- [ ] Block the `list_unlock_dismissals` request (DevTools request blocking), reload: the toggle reads "Hidden" with no count; opening it shows the load error and Retry; with every row hidden, the slim section is not shown → AC-10, AC-12
- [ ] Add a hidden ingredient to the shopping list via shopping list search, then go back: the hidden entry's "Makes N more drinks" has refreshed, and the entry is still hidden → AC-11, AC-13
- [ ] PostHog live events (consent on): a hide sends `unlock_ingredient_dismissed` with exactly `ingredient_id`, `unlock_count`, `rank`; Undo sends `unlock_ingredient_restored` with `source: "undo"` and the count shown; Show again sends `source: "hidden_list"`, `unlock_count` null when the entry showed none; a failed write sends nothing → AC-14

## Value sourcing
- [ ] Hide row 3 of the list: the event's `rank` is 3 and `unlock_count` matches the row's "Makes N" → Value sourcing (hide event)
- [ ] Switch the site to Spanish, open Hidden: entry names are Spanish; an ingredient with no Spanish name shows English → Value sourcing (entry name)
- [ ] Hide one alcoholic and one mocktail visible ingredient, then turn on the mocktails filter: only the mocktail visible one is listed → AC-8, Value sourcing (mocktails flag)
- [ ] Hide an ingredient, add another of its recipe's ingredients to the pantry so it no longer finishes a drink: its entry loses the "Makes N" line → Value sourcing ("Makes N more drinks")

## Commands
- [ ] Paste `supabase/tests/unlock_dismissals_check.sql` into the SQL editor → every line PASS → AC-2, AC-5, AC-6, AC-8, AC-11, AC-15
- [ ] `pnpm test` → green, including `analytics.test.ts` (spec 0093 AC-14) and the web message, plural, placeholder, Chinese and Korean string tests → AC-14, AC-16 (web part)
- [ ] `pnpm --filter web typecheck` and `pnpm --filter web lint` → clean

## Acceptance-criteria coverage
- AC-1 × button step · AC-2 hide and double click steps · AC-3 status line steps · AC-4 Undo step · AC-5 Show more step, SQL check · AC-6 reload step, SQL check · AC-7 toggle step · AC-8 order and mocktails steps · AC-9 Show again step · AC-10 slim and blocked list steps · AC-11 shopping list step, SQL check · AC-12 offline steps · AC-13 refresh step · AC-14 PostHog step, analytics test · AC-15 SQL check · AC-16 web string tests (mobile with task 7)
