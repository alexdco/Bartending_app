# Verify: Party planner · spec 0072 · updated 2026-11-30
_Steps derived from spec 0072 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

Scope of this pass: the web thread (AC-1 to AC-14, AC-17, AC-19 on web). Mobile, analytics (AC-18), and the RLS and limit tests are later milestones.

## UI / manual
- [ ] As a guest, open the nav Pantry group → it lists "Party plans" → open `/party` → the empty state shows with a "New plan" action → AC-1, AC-2
- [ ] Click "New plan", leave the name empty, set guests to `0` and drinks per guest to `11`, click Create → inline errors on all three, nothing is saved → AC-1
- [ ] Create "Birthday" for 20 guests × 3 drinks in `oz` → you land on `/party/<id>` with the header filled in → AC-1
- [ ] Back on `/party` → "Birthday" shows with its date (if set) and "No drinks", newest updated first → AC-2
- [ ] On the plan, search "negroni" and add it, then add a daiquiri and a margarita → each card shows "20 servings"; header reads "Planned servings: 60 · Actual servings: 60" → AC-3, AC-5
- [ ] Search "negroni" again → the result shows "In plan"; clicking it scrolls to and focuses the Negroni card, no second card appears → AC-3
- [ ] Add two more drinks (5 total) → the search field disables and "This plan is full" shows → AC-3
- [ ] Set guests to `61`, drinks per guest to `1` with 3 drinks → servings 21, 20, 20; set the second drink's servings to `40` → the others stay 21 and 20, header shows planned 61 and actual 81; clear the field → it returns to 20 → AC-5
- [ ] Set guests to `1`, drinks per guest to `1` with 3 drinks → 1, 0, 0; the 0 drinks show "No servings, raise the guest count or drinks per guest" and are absent from the merged list → AC-7
- [ ] One drink, 200 guests × 10 drinks → it shows the over 500 error, it is absent from the merged list, and "Add to shopping list" is disabled with the blocked note → AC-7
- [ ] A Negroni card's batch (scope everything, plan unit) matches the recipe page batch panel at the same servings, unit, and dilution: same lines, water line, and total → AC-6
- [ ] Change a card's dilution to 15%, reload the page → it is still 15%; pick Custom and type `18` → saved after a pause; type `60` → inline error, not saved → AC-6, AC-14
- [ ] Merged list: Negroni + Martinez (both use gin) → one gin line naming both drinks, in whole 750 ml bottles with the total in brackets; lime juice shows a volume with no bottles; ice and water are absent → AC-8
- [ ] A drink with a `2-3 oz` range contributes the 3 oz end; a drink with dashes of bitters shows a summed dash count and no bottles; a garnish only line shows "as needed"; a volume in one drink plus unscaled in another shows the total "· + as needed" → AC-8
- [ ] Switch the plan unit to `ml` → volumes change to ml, bottle sizes still read "750 ml" → AC-8
- [ ] Put gin in your pantry, open the plan → the gin line carries "In your pantry" and starts unticked; every other line starts ticked → AC-9
- [ ] Untick lime juice, change the guest count → lime juice stays unticked; add a drink that brings a new ingredient → that new line starts ticked → AC-9
- [ ] Click "Add to shopping list" → the notice names the item count and links to the list; `/shopping-list` shows each sent row with its quantity ("2 × 750 ml", a volume in the plan unit, "12 dashes") and "For party: Birthday" linking back → AC-10, AC-11
- [ ] Send again with no changes → the list rows are identical; raise guests and send → quantities are replaced, never summed; a hand added row gains a quantity and plan link → AC-10
- [ ] Rows added by hand still look and buy exactly as before (Bought moves them to the pantry) → AC-11
- [ ] Turn on mocktails only mode with an alcoholic drink in the plan → its card shows the mocktails notice, it drops out of the even split and the merged list; the in plan search only offers mocktail safe recipes → AC-12
- [ ] On a recipe page, click "Add to party" → your plans list; one already holding this recipe shows "Added", a full one shows "Full" (both disabled); pick a plan → "Added to your party plan. Open plan" → AC-4
- [ ] "Add to party" → "New plan" → a plan named "My party" (10 guests × 2, oz) is created holding this recipe, with an "Open plan" link → AC-4
- [ ] With a plan open in one tab, add a drink from the recipe page in another view of the same session → the plans list drink count and the plan update without a manual refresh → AC-14
- [ ] Go offline, change the guest count → the change rolls back with "Couldn't save that change", the rest of the page keeps working → AC-14
- [ ] Go offline and send → "Couldn't add the list. Nothing was changed."; `/shopping-list` is unchanged → AC-10
- [ ] Delete a drink's recipe (admin) or make its detail unreadable → the card shows "This drink is no longer available" with Remove, and the split recomputes over the rest → AC-13
- [ ] Delete a plan from `/party` (confirm prompt) → it disappears; its sent shopping list rows keep their quantity and lose the "For party" label → AC-2, AC-11
- [ ] With 50 plans, the New plan button disables with the limit message; the recipe page chooser's "New plan" is disabled → AC-16
- [ ] Click Print on a plan (disabled until every drink loads) → the preview shows the header as text, the drink cards with batches, and the merged list, with no nav, inputs, chips, checkboxes, or buttons → AC-17
- [ ] Switch to each of the nine locales on `/party` and a plan → every string is translated and numbers use the locale's separators → AC-19
- [ ] View source on `/en/party` and `/en/party/<id>` → `<meta name="robots" content="noindex">`; `/robots.txt` disallows `/party`; `/sitemap.xml` has no `/party` URL → AC-19
- [ ] Visit `/party/not-a-uuid` and another user's plan id → "Plan not found" with a link back → AC-15

## Value sourcing checks
- [ ] Total planned servings = guests × drinks per guest: change either field and the header's planned number follows → Value sourcing (even split)
- [ ] Drink order is add order: remove the first drink and re-add it → it moves to the end and loses the remainder serving → Value sourcing (drink order)
- [ ] Part size: a recipe measured in parts batches at 1 oz per part in `oz` and 30 ml per part in `ml`, `cl`, `l`, matching the recipe page → Value sourcing (part size)
- [ ] Bottle rounding: three drinks using 250 ml of gin each → exactly 1 bottle, not 2 → Value sourcing (bottle count)
- [ ] Shopping list volume unit is the plan unit at send time: send in `ml`, switch the plan to `oz` without sending → the list still shows ml → Value sourcing (shopping list row)
- [ ] Merged ingredient and drink names follow the locale: switch to `es` → names are the Spanish ones → Value sourcing (merged line names)

## Commands
- [ ] `pnpm --filter web typecheck` → no errors → all
- [ ] `pnpm --filter web lint` → no errors → all
- [ ] `pnpm exec vitest run apps/web packages/shared` → all pass, including the message parity, placeholder, and route metadata tests → AC-19
- [ ] `pnpm --filter web build` → compiles; `/[locale]/party` and `/[locale]/party/[id]` are listed → AC-1, AC-19

## Acceptance-criteria coverage
- AC-1 create form and validation · AC-2 list, delete · AC-3 search, duplicates, full · AC-4 recipe page chooser · AC-5 split and overrides · AC-6 batch and dilution · AC-7 zero and over 500 · AC-8 merge rules · AC-9 ticks and pantry · AC-10 send · AC-11 shopping list rows · AC-12 mocktails · AC-13 unavailable · AC-14 autosave and sync · AC-15 not found for other users · AC-16 plan limit message · AC-17 print · AC-19 strings, noindex
- AC-18 (analytics) and the database side of AC-15 and AC-16 are covered by later milestones.
