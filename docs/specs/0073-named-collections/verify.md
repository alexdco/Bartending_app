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

Task 2 (chooser) and task 4 (sharing), web:

- [ ] On a recipe page the hero shows a "Save to collection" icon between Share and the heart; its accessible name is "Save {drink} to a collection" → AC-4, AC-15
- [ ] Open the chooser → your collections in Saved order, each checkbox labelled with its name and ticked only where the recipe already is (value sourcing: `collection_recipes` for this recipe) → AC-4
- [ ] Tick a collection → stays ticked, the chooser stays open, and the list does not reorder; close and open `/en/saved` → that collection moved to the top with a higher count → AC-4, AC-1
- [ ] Untick it → unticked at once; the collection page no longer lists the drink → AC-4
- [ ] With the network offline, tick a collection → the tick reverts and "Couldn't update {name}, try again" shows → AC-4
- [ ] New collection in the chooser, name "Tiki night" → it appears at the top, ticked, and holds the drink; an empty or duplicate name shows the AC-2 error inline → AC-4, AC-2
- [ ] Fill a collection to 200 drinks (SQL), then tick it for a 201st → the tick reverts with "{name} is full (200 drinks)" → AC-4, AC-11
- [ ] As a guest, open one of your collections → "Sign in to share this collection" with a link to the account page, no switch → AC-7
- [ ] Signed in, turn on "Share link" → the link `{site origin}/en/c/{22 character token}` shows with Share and Reset link; the origin matches the recipe Share URL (value sourcing: `SITE_URL`) → AC-7
- [ ] Switch the locale to `ja` and reload the collection → the shown link uses `/ja/c/` (value sourcing: sharer's locale) → AC-7
- [ ] Share in a browser without `navigator.share` → "Link copied"; with the clipboard blocked → the manual copy field with its text selected → AC-7
- [ ] Reset link → the confirm reads "Reset link? The old link will stop working."; on OK the token changes; the switch and Reset link are disabled while it saves → AC-7
- [ ] Turn the switch off → the confirm reads "Turn off sharing? Anyone with the link will lose access."; on OK the link disappears and the Saved row's `share_token` is null → AC-7
- [ ] With the network offline, turn the switch on → it reverts and "Couldn't update sharing, try again" shows → AC-7
- [ ] The switch reads its state to a screen reader (role switch, checked or not checked) → AC-7, AC-15

## Commands

- [ ] Run `supabase/tests/named_collections_check.sql` in the BartendingAppWeb SQL editor → every line PASS (name rules, limits, cross user denial, guest sharing denial, token reset and disable, copy naming, cascades) → AC-2, AC-7, AC-9 to AC-13
- [ ] `pnpm vitest run packages/shared/src/collections.test.ts` → all pass (name rules, error mapping, share URL) → AC-2, AC-7, AC-11
- [ ] Supabase security advisor → the only collection findings are the intended public security definer reads, copy, and sharing functions → AC-13

## Acceptance-criteria coverage

- AC-1, AC-2, AC-3, AC-5, AC-6: UI steps above (web)
- AC-4, AC-7: task 2 and task 4 UI steps above (web)
- AC-9, AC-10, AC-11, AC-12, AC-13: database checks file (UI steps come with tasks 5 and 6)
- AC-8, AC-14, AC-15 (beyond the labels above) and mobile: not built yet (tasks 5, 7 to 9)
