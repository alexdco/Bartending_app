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

Task 5 (shared page) and task 6 (copy and manage), web:

- [ ] Signed in owner A shares "Summer" with two drinks; open the link in a private window (no account) → name, "A collection by {display name}" when A has an approved display name (line absent otherwise), drinks newest added first, each linking to its recipe page; HTTP 200 → AC-8 (value sourcing: name, owner line)
- [ ] View source of that page → `<meta name="robots" content="noindex">`, `og:title` is the collection name, `og:image` is `/{locale}/recipes/{newest drink slug}/opengraph-image/card` and loads a PNG, `twitter:card` is `summary_large_image`, no `description` or `og:description` → AC-8 (value sourcing: `og:image`)
- [ ] Empty the shared collection and reload the link → `og:image` is the site card `/{locale}/opengraph-image/card` and the page shows "No drinks in this collection yet." → AC-8
- [ ] Rename the collection, then reload the shared link → the new name shows; `/sitemap.xml` has no `/c/` entry → AC-8
- [ ] Open the link with the locale segment changed to `ja` → drink names in Japanese (value sourcing: drink names) → AC-8
- [ ] With one alcoholic drink in it, turn on mocktails only in the visitor's window → that drink is hidden on the shared page; turn it off → it is back → AC-6, AC-8
- [ ] Open `/en/c/not-a-token`, `/en/c/AAAAAAAAAAAAAAAAAAAAAA`, the link after Reset link (old token), after turning sharing off, after deleting the collection → each is HTTP 404 with "This collection isn't available. It may have been unshared or deleted." and Browse drinks, identical every time → AC-9
- [ ] Open a live link, then turn sharing off in A's window, then switch the visitor's tab away and back (refetch on focus) → the list is replaced by the same not available message → AC-9
- [ ] As visitor B (guest is fine), Save a copy → lands on B's new `/en/saved/{id}` holding every drink, including one hidden by B's mocktails mode; B's Saved list shows it at the top → AC-10 (value sourcing: copy drinks)
- [ ] B already has "Summer": Save a copy again → the new copy is "Summer (2)", then "Summer (3)" → AC-10 (value sourcing: copy name)
- [ ] A adds a drink to "Summer" → B's copy is unchanged → AC-10
- [ ] B at 50 collections (SQL) → Save a copy shows "You can have up to 50 collections" and no copy is made → AC-10, AC-11
- [ ] A opens their own shared link → "Manage this collection" in place of Save a copy, linking to `/en/saved/{id}` (value sourcing: `owned_collection_id`) → AC-10
- [ ] Shared page markup and its network responses contain no user id, email, or collection id for a visitor (only the token) → AC-13
- [ ] Every locale: the shared page strings and the 404 read in that language → AC-15

Task 7 (mobile), on a dev client build:

- [ ] Account screen → the button reads "Saved" (no "View favorites") and opens the Saved screen → AC-1
- [ ] Saved as a fresh guest → Favorites row first with "0 drinks" and the 🍸 placeholder, "Make your first collection" beside New collection; tap Favorites → the existing Favorites screen → AC-1
- [ ] Saved with the network off, then Retry with it back on → "Couldn't load your saved drinks" with Retry, then the list → AC-1
- [ ] New collection: empty name, 61 characters, then "Summer", then "SUMMER" → "Enter a name", "Use 60 characters or fewer", opens the Summer screen, "You already have a collection called SUMMER" → AC-2
- [ ] On the collection screen rename, then Delete → the Alert reads "Delete {name}? This can't be undone, and any share link will stop working."; on Delete you land on Saved without the row; with the network off the screen stays with "Couldn't delete {name}, try again" → AC-3
- [ ] Recipe screen hero → three icons (Share, Save to collection, heart); VoiceOver/TalkBack reads "Save {drink} to a collection" → AC-4, AC-15
- [ ] Open the chooser → collections in Saved order, each row announced as a checkbox with its name and checked state; tick one → stays ticked, list order frozen, chooser stays open → AC-4, AC-15 (value sourcing: chooser tick state, order)
- [ ] Network off, tick → the tick reverts with "Couldn't update {name}, try again"; at 200 drinks (SQL) → "{name} is full (200 drinks)" → AC-4
- [ ] New collection inside the chooser, "Tiki night" → appears first and ticked; the Saved screen shows it at the top with "1 drink" and the drink's photo → AC-4, AC-1 (value sourcing: Saved thumbnail and count)
- [ ] Collection screen lists drinks newest added first with Remove; Remove with the network off → the card comes back with "Couldn't remove {drink}, try again"; an empty collection shows "No drinks yet. Use Save to collection on any recipe." → AC-5
- [ ] Open `/saved/not-a-uuid` (deep link or Expo Router dev menu) → "This collection isn't available" with Go to Saved → AC-5
- [ ] Mocktails only on, one alcoholic drink in a collection → hidden from the collection screen, the Saved count, and the thumbnail; off → back → AC-6 (value sourcing: mocktails flag)
- [ ] As a guest → "Sign in to share this collection" opens Account, no switch → AC-7 (value sourcing: is guest)
- [ ] Signed in, turn on Share link → `{EXPO_PUBLIC_SITE_URL}/{app locale}/c/{token}` shows with Share and Reset link; Share opens the native sheet with that URL; switch the app to `ja` → the link uses `/ja/c/` → AC-7 (value sourcing: site origin, locale segment, token)
- [ ] Build with `EXPO_PUBLIC_SITE_URL` empty → the switch still works but no Share button or link text shows → AC-7
- [ ] Turn off → Alert "Turn off sharing? Anyone with the link will lose access." with Turn off; Reset link → "Reset link? The old link will stop working."; the old web link 404s at once; the switch announces on or off → AC-7, AC-15
- [ ] Switch the app to `ru`, `ja`, and `hi` → every Saved, chooser, and sharing string is translated, counts use the right plural (ru: 1 напиток, 3 напитка, 5 напитков) → AC-15 (value sourcing: drink names and plurals)

Task 8 (analytics), web and mobile, in PostHog live events:

- [ ] Create a collection on Saved → one `collection_created` with no properties → AC-14
- [ ] Tick a collection in the chooser → `collection_recipe_added` with `source: recipe_page`; untick sends nothing → AC-14
- [ ] New collection in the chooser → `collection_created` then `collection_recipe_added` with `source: new_in_chooser`; with the add failing (network off after create) only `collection_created` → AC-14
- [ ] Turn sharing on, then Reset link → `collection_shared` with `action: enable`, then `action: reset`; turning it off sends nothing → AC-14
- [ ] Save a copy on web → `collection_copied` with `recipe_count` equal to the copied drinks → AC-14 (value sourcing: copy analytics)
- [ ] No event carries a collection name, token, or other free text → AC-14

## Commands

- [x] Run `supabase/tests/named_collections_check.sql` in the BartendingAppWeb SQL editor → every line PASS (name rules, limits, cross user denial, guest sharing denial, token reset and disable, copy naming, cascades) → AC-2, AC-7, AC-9 to AC-13
- [x] `pnpm vitest run packages/shared/src/collections.test.ts` → all pass (name rules, error mapping, share URL) → AC-2, AC-7, AC-11
- [x] Supabase security advisor → the only collection findings are the intended public security definer reads, copy, and sharing functions → AC-13
- [x] With `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in `packages/shared/.env`, run `pnpm --filter @bartendingapp/shared check-collection-races` → three PASS lines: five parallel creates at 48 leave exactly 50, five parallel adds at 198 leave exactly 200 with parallel re adds as no ops (one line), two parallel same name creates (different case) leave one → AC-11, AC-4
- [x] `pnpm vitest run packages/shared/src/analytics.test.ts apps/mobile/src/i18n apps/web/src/i18n apps/web/src/app/route-metadata.test.ts` → all pass (collection event shapes, mobile and web placeholder lists, plural forms, shared page route row) → AC-14, AC-15, AC-8

## Acceptance-criteria coverage

- AC-1, AC-2, AC-3, AC-5, AC-6: UI steps above (web and mobile)
- AC-4, AC-7: task 2, task 4, and task 7 UI steps above
- AC-8, AC-9, AC-10: task 5 and task 6 UI steps above (web only, by design)
- AC-11, AC-12, AC-13: database checks file, the race check command, plus the shared page leak check above
- AC-14: task 8 analytics steps and `analytics.test.ts`
- AC-15: the locale and screen reader steps above, plus the placeholder and plural tests
