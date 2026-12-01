# Verify: named collections · spec 0073 · updated 2026-11-30

_Steps derived from spec 0073 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual

Task 1 (thread) and task 3 (mocktails), web:

- [ ] Open `/en/saved` as a fresh guest → Favorites row first, "0 drinks" with the placeholder glass, "Make your first collection" beside New collection; the nav item reads "Saved" → AC-1
- [ ] Tap Favorites on Saved → opens the existing `/en/favorites` page unchanged → AC-1
- [ ] New collection with an empty name, then 61 characters → "Enter a name", then "Use 60 characters or fewer"; nothing is saved → AC-2
- [ ] Create "Summer", then try "summer" → first opens `/en/saved/{id}` with "No drinks yet. Use Save to collection on any recipe."; second shows "You already have a collection called summer" → AC-2, AC-5
- [ ] On the collection page rename to "Summer 2" and reload → the new name sticks; rename to an existing name → inline duplicate error, old name kept → AC-3
- [ ] Delete → the confirm reads "Delete {name}? This can't be undone, and any share link will stop working."; on OK you land on Saved and the row is gone → AC-3
- [ ] Open `/en/saved/not-a-uuid` and another user's collection id → "This collection isn't available" with Go to Saved, HTTP 200 (no 404) → AC-5
- [ ] Put two drinks in a collection (SQL insert as the owner, or the task 2 chooser) → page lists newest added first; the Saved row shows "2 drinks" and the newer drink's photo → AC-1, AC-5
- [ ] Remove one drink → the card disappears and the Saved count drops to 1; with the network offline the card comes back with "Couldn't remove {drink}, try again" → AC-5
- [ ] With one alcoholic drink in a collection, turn on mocktails only → the drink is hidden from the collection page, the Saved count, and the Saved thumbnail; turn it off → it is back → AC-6
- [ ] Favorites row in mocktails mode → count and thumbnail only include mocktail safe favorites → AC-1, AC-6
- [ ] Switch the locale to `ru` and `ja` → Saved strings are translated and the drink count uses the right plural form → AC-1 (value sourcing: locale)
- [ ] Saved list order → editing a collection (add or remove a drink, rename) moves it to the top → AC-1 (value sourcing: `updated_at desc`)

## Commands

- [ ] Run `supabase/tests/named_collections_check.sql` in the BartendingAppWeb SQL editor → every line PASS (name rules, limits, cross user denial, guest sharing denial, token reset and disable, copy naming, cascades) → AC-2, AC-7, AC-9 to AC-13
- [ ] `pnpm vitest run packages/shared/src/collections.test.ts` → all pass (name rules, error mapping, share URL) → AC-2, AC-7, AC-11
- [ ] Supabase security advisor → the only collection findings are the intended public security definer reads, copy, and sharing functions → AC-13

## Acceptance-criteria coverage

- AC-1, AC-2, AC-3, AC-5, AC-6: UI steps above (web)
- AC-7, AC-9, AC-10, AC-11, AC-12, AC-13: database checks file (UI steps come with tasks 4 to 6)
- AC-4, AC-8, AC-14, AC-15 and mobile: not built yet (tasks 2, 5, 7 to 9)
