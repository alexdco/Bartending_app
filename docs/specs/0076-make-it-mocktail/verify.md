# Verify: Make it a mocktail · spec 0076 · updated 2026-12-01
_Steps derived from spec 0076 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## Commands

- [ ] Paste `supabase/tests/make_it_mocktail_check.sql` into the Supabase SQL editor and run it → the error message lists 9 lines, every one `PASS` (twelve non alcoholic ingredients, no null category in recipes, no stale review, rank 9 rejected, rank 8 accepted, authenticated insert rejected, no alcoholic substitute in `na_swaps`, `na_swaps` capped and empty on non alcoholic lines, Negroni 3 of 3) → AC-13, AC-14
- [ ] `select line from public.recipes r cross join lateral public.fetch_recipe_detail(r.id, 'es') d cross join lateral jsonb_array_elements(d.ingredients) line where r.name = 'Negroni' and r.deleted_at is null;` → line names are Spanish ("Ginebra", "Vermut dulce"), each line has `swaps_reviewed` false and one `na_swaps` entry with `category` `other` and `allergens` null; a swap name falls back to English until `translate-catalog` runs → AC-14 (value sourcing: swap name localized by `p_locale`, English fallback)
- [ ] Same query with a recipe that has a citrus or staple line → those lines carry `na_swaps` `[]` and `swaps_reviewed` false → AC-14
- [ ] `npx vitest run packages/shared/src/mocktailVersion.test.ts` → all pass: eligibility, every line kind, picks with fallback, ranges, "top up" ratio phrases, allergen tags, overlap, two lines to one swap, fail closed mapping → AC-1, AC-3 to AC-9, AC-14, AC-15 (counts)

## Acceptance-criteria coverage

- AC-1: eligibility unit tests (UI step owed by the web and mobile milestones)
- AC-3 to AC-9: `buildMocktailVersion` unit tests (UI steps owed)
- AC-13: SQL check lines 1 to 3 (seed and translations owed by the finish milestone)
- AC-14: SQL check lines 4 to 9, the localized detail call
- AC-2, AC-10 to AC-12, AC-15 to AC-17: owed by later milestones

## Web (milestone 2) · added 2026-12-01

Negroni: `/en/recipes/negroni-b7e87815-6316-4b9e-988c-6b3d4dfb44fe`. Manhattan: `/en/recipes/manhattan-2b4c085a-02fe-4cc0-8994-8a700a5b7f9d`. Until the seed runs, only gin, Campari, and sweet vermouth have swaps, one each. For the "Other options" steps, you can add a second gin swap in the SQL editor first (for example Non alcoholic gin at rank 6 and Non alcoholic white rum at rank 7), then delete it when you're done.

### UI / manual

- [ ] Open the Negroni → "Make it a mocktail" switch shows under the Ingredients heading, off → AC-1, AC-2
- [ ] Flip it on → header reads "Mocktail version", the three lines read "Non alcoholic gin / bitter aperitif / sweet vermouth" each with "replaces …" under it, the URL gains `?mocktail=1`, Back does not return to the unswitched URL, and the page does not scroll → AC-2, AC-3, AC-7
- [ ] With it on, pick ml, then cl → the swapped amounts convert like every other line (ratio 1 lines read exactly like the originals) → AC-3
- [ ] A note above Instructions reads "These steps name the original ingredients. Use your swaps in their place."; the instruction text is unchanged → AC-11
- [ ] Reload with `?mocktail=1` → the mocktail version is there on first paint (view source shows "Mocktail version" and `aria-checked="true"`) → AC-2
- [ ] `?mocktail=2`, and `?mocktail=1` on a mocktail safe recipe → the original renders; the mocktail safe recipe has no switch → AC-1, AC-2
- [ ] Open the Manhattan with it on → "Lower alcohol version" and "Still contains alcohol: Bourbon, Angostura Bitters"; both say "Not checked yet" (their review was reset), never "No good swap" → AC-6, AC-7
- [ ] On a swapped line, click Add to shopping list → the list gains Non alcoholic sweet vermouth, not Sweet Vermouth; the pantry button acts on the swap too → AC-10
- [ ] Batch panel with the switch on, 8 servings → lines show the swap names; Custom scope lists each line once, keyed per line → AC-10
- [ ] Allergen section with the switch on → it is computed from the swapped lines (the swaps have null allergens, so the "incomplete" line shows); each swapped line shows "Check allergens" → AC-8
- [ ] With a second gin swap added: "Other options" lists both in rank order with the selected one marked "in use"; picking the other updates the line, the batch panel, and the allergen section; turning the switch off and on resets the pick; a reload resets it too → AC-5
- [ ] Print preview with the switch on → the header, swapped names, "replaces" lines, labels, and the instructions note print; the switch and "Other options" do not → AC-10
- [ ] Share with the switch on → the copied or shared URL ends in `?mocktail=1`; with it off, the plain URL → AC-10
- [ ] Screen reader on a swapped line → reads "Non alcoholic gin, replaces Gin, 1 oz"; the switch reads as a switch with its on or off state; turning it on announces the header → AC-16
- [ ] In mocktails only mode, open the Negroni with `?mocktail=1` → only the notice shows; no switch, no mocktail version → AC-12
- [ ] Open a Spanish page (`/es/recipes/…?mocktail=1`) → every new string is Spanish; swap names fall back to English until `translate-catalog` runs → AC-16 (value sourcing: swap name localized by `p_locale`)

### Commands

- [ ] `curl -s -o /dev/null -w "%{http_code} %{redirect_url}" "http://localhost:3000/en/recipes/old-name-b7e87815-6316-4b9e-988c-6b3d4dfb44fe?mocktail=1&utm=x"` → `308 …/negroni-b7e87815-…?mocktail=1` (utm dropped) → AC-2
- [ ] Same with the hidden duplicate `x-e47055b1-309b-418e-acc6-e32e85306775?mocktail=1&a=b` → `308 …/long-island-iced-tea-e8e95129-…?mocktail=1` → AC-2
- [ ] `curl -s ".../negroni-…?mocktail=1" | grep -o '<link rel="canonical"[^>]*>'` → the plain recipe URL with no query; title and `og:` tags match the plain page → AC-12
- [ ] `npx vitest run apps/web packages/shared` → all pass, including `placeholderMessages.test.ts` with the four new `mocktail.*` entries → AC-16

### Acceptance-criteria coverage (web)

- AC-1, AC-2: switch, query, and redirect steps · AC-3, AC-4: unit toggle step (an unparseable "top up" line is owed until the seed adds sparkling wine swaps) · AC-5: Other options step · AC-6, AC-7: Manhattan step · AC-8, AC-9: allergen step (the overlap label is owed until a swap points at another line's ingredient) · AC-10: line action, batch, print, and share steps · AC-11: note step · AC-12: mocktails only and canonical steps · AC-16: screen reader and Spanish steps · AC-15 (analytics): owed by the finish milestone

## Mobile (milestone 3) · added 2026-12-01

Run these on a dev client (`pnpm --filter mobile ios` or `android`). Negroni id `b7e87815-6316-4b9e-988c-6b3d4dfb44fe`, Manhattan id `2b4c085a-02fe-4cc0-8994-8a700a5b7f9d`. As on web, only gin, Campari, and sweet vermouth have swaps until the seed runs; add a second gin swap in the SQL editor for the "Other options" steps, then delete it.

### UI / manual

- [ ] Open the Negroni → a "Make it a mocktail" switch shows under Ingredients, off → AC-1, AC-2
- [ ] Turn it on → header reads "Mocktail version"; the three lines show the non alcoholic swaps with "replaces …" under each; the screen does not scroll or remount; Back leaves the recipe instead of stepping back to the switch off state → AC-2, AC-3, AC-7
- [ ] With it on, pick ml, then cl → swapped amounts convert like every other line → AC-3
- [ ] Under the Instructions heading, the note "These steps name the original ingredients. Use your swaps in their place." shows only while on → AC-11
- [ ] `npx uri-scheme open "cocktailist://recipe/b7e87815-6316-4b9e-988c-6b3d4dfb44fe?mocktail=1" --ios` (or `--android`) → opens with the mocktail version already on → AC-2 (value sourcing: route param `mocktail === "1"`)
- [ ] Same deep link with `mocktail=2`, and `mocktail=1` on a mocktail safe recipe → the original shows; the mocktail safe recipe has no switch → AC-1, AC-2
- [ ] Open the Manhattan, switch on → "Lower alcohol version" and "Still contains alcohol: Bourbon, Angostura Bitters"; both lines say "Not checked yet", never "No good swap" → AC-6, AC-7
- [ ] On a swapped line, tap Add to shopping list → the list gains Non alcoholic sweet vermouth, not Sweet Vermouth; Add to pantry acts on the swap too → AC-10
- [ ] Batch panel with the switch on, 8 servings → result lines show swap names; Custom scope lists each line once → AC-10
- [ ] Allergen section with the switch on → computed from the swapped lines (the "incomplete" line shows); each swapped line shows a "Check allergens" tag → AC-8
- [ ] With a second gin swap added: "Other options" lists both in rank order, the selected one marked "in use"; picking the other updates the line, batch panel, and allergen section; switching off and on resets the pick; leaving the recipe and coming back resets it too → AC-5
- [ ] Open another recipe from "More like this" while on → it opens with the switch off and no picks → AC-2
- [ ] Share icon with the switch on → the shared URL ends in `?mocktail=1`; with it off, the plain URL → AC-10
- [ ] VoiceOver or TalkBack on a swapped line → reads "Non alcoholic gin, replaces Gin, 1 oz"; the switch reads as a switch with its name and state; flipping it announces "Mocktail version" (or the lower alcohol lines); opening via the deep link announces nothing → AC-16
- [ ] Open a hidden duplicate id with `?mocktail=1` → lands on the kept recipe with the mocktail version on → AC-2
- [ ] In mocktails only mode, open the Negroni deep link with `mocktail=1` → only the notice shows → AC-12
- [ ] Switch the app to Spanish → every new string is Spanish; swap names fall back to English until `translate-catalog` runs → AC-16

### Commands

- [ ] `pnpm --filter mobile typecheck` and `pnpm --filter mobile lint` → no errors → all
- [ ] `npx vitest run apps/mobile/src/i18n` → all pass, including `placeholderMessages.test.ts` with the four `mocktail.*` entries and locale key parity across all 9 locales → AC-16

### Acceptance-criteria coverage (mobile)

- AC-1, AC-2: switch, deep link, redirect, and other recipe steps · AC-3, AC-4: unit step (the unparseable "top up" case is owed until the seed adds sparkling wine swaps) · AC-5: Other options step · AC-6, AC-7: Manhattan step · AC-8, AC-9: allergen step (overlap owed until a swap points at another line's ingredient) · AC-10: line action, batch, and share steps (mobile has no print) · AC-11: note step · AC-12: mocktails only step · AC-16: screen reader and Spanish steps · AC-15: owed by the finish milestone

## Seed and finish (milestone 4) · added 2026-12-01

_Code for build plan steps 7 and 8. The seed run itself (propose, your review, apply, `translate-catalog`) is a manual step and still owed._

### Commands

- [ ] `npx vitest run packages/shared/src/ingredientSubstituteProposals.test.ts` → all pass: a gin entry listing Non alcoholic gin, Vodka, Tonic gets ranks 1, 6, 7; a 4th non alcoholic swap and an alcoholic swap for a non alcoholic ingredient are rejected; categories come from the catalog, not the file → AC-13, AC-14, AC-17
- [ ] `npx vitest run packages/shared/src/mocktailAnalytics.test.ts` → all pass: `mocktail_toggled` counts are the same for on and off; picking the swap already in use sends nothing → AC-15
- [ ] `pnpm --filter @bartendingapp/shared propose-ingredient-substitutes` (with `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ANTHROPIC_API_KEY`) → the review file lists, for Gin, bar swaps first and then up to 3 non alcoholic swaps such as Non alcoholic gin; Lime Juice has no alcoholic swap → AC-13
- [ ] Review the file, set `"reviewed": true`, run `pnpm --filter @bartendingapp/shared apply-ingredient-substitutes` → the SQL file inserts Gin's non alcoholic swaps at rank 6 and up; run it in the SQL editor → succeeds (rank 1 to 8 check) → AC-13, AC-14
- [ ] After applying, run `supabase/tests/make_it_mocktail_check.sql` in the SQL editor → no `na_swaps` entry is alcoholic → AC-14
- [ ] `pnpm --filter @bartendingapp/shared translate-catalog` → the 12 non alcoholic names and the new notes exist in all 9 locales → AC-13
- [ ] SQL: `select ingredient_id from ingredient_substitutes s join ingredients i on i.id = s.substitute_ingredient_id where s.rank <= 5 and not public.is_alcoholic_category(i.category) and public.is_alcoholic_category((select category from ingredients where id = s.ingredient_id))` → no rows → AC-17

### UI / manual

- [ ] Web, PostHog live events with consent given: open `/recipes/<negroni>?mocktail=1` → no `mocktail_toggled`; flip the switch off → one `mocktail_toggled` with `enabled: false`, `platform: "web"`, and counts matching the mocktail version; flip on → `enabled: true` → AC-15
- [ ] Web: with the switch on, pick the second gin option → one `mocktail_alternative_picked` with `ingredient_id` = gin's id, `substitute_ingredient_id` = the picked one; pick it again → nothing more → AC-5, AC-15
- [ ] Web with analytics consent declined → flipping and picking send nothing → AC-15
- [ ] Mobile: the same three steps with `platform: "mobile"`; a deep link with `mocktail=1` sends nothing; a build with `EXPO_PUBLIC_DISABLE_ANALYTICS` sends nothing → AC-15
- [ ] Quick Build: 86 Gin (3 or more bar swaps in stock) → the banner shows 3 bar swaps and no Non alcoholic gin; for an ingredient with only one usable bar swap, a non alcoholic swap fills a slot → AC-17
- [ ] Web and mobile in mocktails only mode, open the Negroni with `?mocktail=1` → only the notice shows, no switch → AC-12

### Acceptance-criteria coverage (seed and finish)

- AC-12: mocktails only steps (holds by construction: web hides the whole body including the switch, mobile returns the notice first) · AC-13, AC-14: seed script tests and seed run steps · AC-15: analytics tests and PostHog steps · AC-16: strings and accessibility landed with milestones 2 and 3 (covered by their steps) · AC-17: rank tests, the rank SQL check, and the Quick Build step
