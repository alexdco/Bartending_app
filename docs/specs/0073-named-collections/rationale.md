# 0073. Named collections: rationale

## Context

Users have one flat favorites list. Scope feature 96 asks for many named lists and a way to share one by link that others can read. Forces at play:

- `favorites` is a bare `(user_id, recipe_id)` table that at least six Postgres functions read: recommendations, the detail page `is_favorited` flag, and the mocktail filtered list (spec 0063). Changes there ripple far, and live migrations are run by hand in the dashboard.
- Guests are anonymous Supabase users (spec 0001, 0008). Guest data follows an in place upgrade to an account, but idle guest accounts are deleted after 30 days (spec 0017), taking their data with them.
- Every row in `recipes` is public catalog (submissions stay in their own table until approved, spec 0064), so a shared list can't leak a private recipe. The owner's name, though, is personal data, and only the approved display name may be shown publicly (spec 0068).
- The shared view must work for someone with no account, so it can't rely on an owner scoped RLS policy.
- Mobile has no universal links, only the `cocktailist://` scheme, which chat apps don't make tappable.
- Spec 0072 left co host plan sharing waiting on whatever link pattern this feature settles, so the sharing design should be generic.

## Options considered

### Option 1: Separate collection tables, revocable token, security definer shared reads (chosen)

`collections` and `collection_recipes` sit beside an untouched `favorites`. Sharing mints a random token held on the collection; anonymous readers reach it only through functions that take the exact token.

**Pros**: no favorites migration or function rewrites; owner RLS stays simple; the link can be killed or rotated; no table exposes shared rows to enumeration; reusable for party plans.
**Cons**: two saving concepts; a handful of security definer functions to review and keep in step.

### Option 2: Favorites becomes the default collection

Move favorites rows into `collection_recipes` under a system collection per user and drop or view wrap `favorites`.

**Pros**: one model and one screen concept; the heart becomes "add to default collection".
**Cons**: a live data migration plus rewriting every function that reads `favorites`; every user needs a system collection created (including each new guest); risk to recommendations for no user visible gain.

### Option 3: Public flag with an RLS read policy

A `is_shared` boolean plus a policy `using (is_shared)` on both tables; links use the collection id.

**Pros**: no security definer functions; plain PostgREST reads.
**Cons**: anyone can list every shared collection with one `select ... where is_shared`, since RLS filters rows, not queries; a leaked link can't be revoked without unsharing for everyone; exposes row ids.

### Option 4: A separate share links table

`collection_share_links (token, collection_id, created_at, revoked_at)`, allowing several live links per collection.

**Pros**: per recipient links and a history of links.
**Cons**: more schema and UI for a need nobody stated; revoked rows are soft delete clutter.

## Rationale

Option 1 keeps the blast radius off `favorites`, which is the most connected table in the read path, while still giving the Saved screen one home for everything saved (Favorites pinned first). The share token on the row gives exactly the controls the engineer chose (on, off, reset) with one column and no history table; Option 4's extra links solve a problem nobody has. Option 3 fails the basic privacy bar: RLS can't express "readable only if you know the token", so token reads must go through functions taking the token as an argument.

Sharing is limited to real accounts because a guest's link would silently die when the idle cleanup deletes the account, which reads as a bug to whoever received it. Guests still get full private use, matching favorites and party plans.

Smaller calls made while writing:
- **Saved list order is most recently updated first** (touched on rename and on adding or removing a drink), so the lists in active use sit at the top of the chooser. Runner up: creation order, which is stable but buries the list you are filling.
- **Token is 16 random bytes as base64url** (22 characters). Runner up: a hyphen free `gen_random_uuid()` (32 hex characters, 122 bits), which is longer in the URL for no gain.
- **The shared page renders metadata and the 404 on the server with the anon role, and the list on the client.** The viewer's mocktails mode and session live on the client, and the owner check needs the session. Runner up: a fully server rendered list, which can't honor the viewer's mode.
- **Copy names use the lowest free "(n)" suffix, trimming the base to fit 60 characters.** Runner up: always "Copy of", which still clashes.
- **Copying includes drinks hidden by the copier's mocktails mode**, since the mode only hides and the copy should match what was shared. Runner up: copy only visible drinks, which silently drops data the user can't see was dropped.
- **No name screening.** The page is noindex and reachable only through a link the owner chose to send, so the owner picks the audience, much like a message. Runner up: the spec 0068 Haiku pipeline, which would make sharing wait on a queue.
- **og:image uses the newest stored drink without the mocktail filter**, because the server render has no viewer mode. Accepted tradeoff, noted in Consequences.
