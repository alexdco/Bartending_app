# 0110. Community creator pages: rationale

Companion to [index.md](index.md). This file holds the context, the options weighed, and the reasoning. `/develop` builds from `index.md`.

## Context

This is a new feature for the whole monorepo: Supabase migrations and functions, `packages/shared`, the Next.js web app, and the Expo mobile app. It is feature 114 in the scope (review idea N-22), and it depends on feature 86 (display name screening, spec 0068), which is still in progress.

Community recipes (spec 0064) credit their author with a plain "Submitted by {name}" line on the recipe page, on web and mobile. The name comes from `user_preferences.display_name`, which spec 0068 turned into the approved public name. A rename waits as a candidate in `user_display_name_moderation` until Claude Haiku screens it. But the names that predate screening are only screened by a backfill that hasn't run yet. Until it does, a name can be public without ever having been checked, and spec 0068 records no fact that tells a screened name from an unscreened one. A page whose headline is a person's name raises the stakes: the name becomes the title of an indexed page, not just a credit line.

The data the page needs already exists. `recipes.submitted_by` links community recipes to their author (with `recipes_submitted_by_idx`). `ratings` holds one 1 to 5 score per user and recipe. `comments` and `comment_photos` carry moderation statuses, and `can_view_comment` defines what a viewer sees. `user_blocks` records who blocked whom (spec 0062). `user_preferences.submissions_blocked_at` marks an author an admin has stopped. `mocktail_safe_recipes` defines mocktails only mode (spec 0063). User ids are auth UUIDs. Spec 0068 only exposes them next to content the person posted, and `user_preferences` is readable only by its owner, so any public read of a name must go through a security definer function.

The forces: the page must never show an unscreened name, must let the person disappear from view at once, must respect blocks and mocktails mode like every other surface, and must be indexable so it earns search traffic. Volume is tiny today (a handful of community recipes and three named users), so the design should favor correctness and simplicity over read speed. Doing nothing leaves contributors with no credit beyond a line of text, and leaves readers no path from a recipe they liked to its author's other work.

## Options considered

### Option 1: identity table, screened fact, read time aggregates (chosen)

A new `creator_pages` table holds only what nothing else holds: the stable public id, the hide switch, and the creation date. A `screened_at` column on the existing moderation row records that a name passed screening. Security definer functions compute the page, its stats, the credit link, and the sitemap list from existing rows on every read, all through one private status helper.

**Pros**:
- One rule decides visibility, so every surface agrees by construction.
- No counters to drift, and a moderation change (a comment flagged, a recipe deleted) shows on the next read with no extra code.
- The public id is decoupled from the auth id and from the name, so renames and same named people are non issues.

**Cons**:
- Aggregates run on every view, with no cache.
- `fetch_recipe_detail` has to be recreated to carry the link, which risks reverting earlier changes if done carelessly.
- One more table, and two more lines in spec 0068's functions.

### Option 2: columns on `user_preferences`, user id in the URL

Add `creator_page_hidden` to `user_preferences`, use `/creators/{user uuid}`, and derive "screened" from the absence of a pending backfill candidate.

**Pros**:
- The fewest new objects: no table, no id generator, no trigger, no backfill.
- Routing is trivial.

**Cons**:
- Puts the auth user id in public, indexed URLs, and it can never be rotated.
- Mixes a public identity flag into a private settings row that every theme and locale upsert touches.
- The derived "screened" rule is wrong today: the three existing names have no moderation row and would qualify before the backfill screens them.

### Option 3: a stored stats table kept by triggers

The same identity table, plus `creator_stats` (recipe count, rating sum and count, comment count) maintained by triggers on `recipes`, `ratings`, `comments`, and `comment_photos`.

**Pros**:
- Constant time page reads, ready for heavy traffic.
- The sitemap and the share card read one row.

**Cons**:
- Four tables' worth of triggers must mirror the exact visibility rules (moderation status changes, soft deletes, photo approvals), and any mismatch drifts silently.
- Mocktails mode needs a second set of counters, or falls back to read time anyway.
- It solves a performance problem nobody has measured.

### Option 4: a client rendered page

A thin web route that renders nothing on the server, with the client calling the RPCs like the mobile app does.

**Pros**:
- One data path shared exactly with mobile.
- Mocktails mode and blocks apply with no server and client split.

**Cons**:
- Search engines see an empty shell, which defeats the indexing the engineer chose.
- There is no real 404 status for hidden pages, so a crawler can't drop them cleanly.

## Rationale

Option 1 wins because of the two forces that are hard to get back later: never headlining an unscreened name, and never leaking a hidden person. The `screened_at` fact is the smallest change that makes the screening gate true today, before spec 0068's backfill has run. Option 2's derived rule fails exactly on the three names that exist now. Putting the whole AC-3 rule into one `creator_page_status` helper means the page, the credit link, the sitemap, and the share card can't disagree, which is where privacy bugs usually come from. And not found looks the same in every case, so a hidden page can't be confirmed to exist.

Option 3's counters are the textbook answer at scale, but this catalog has a handful of community recipes. The visibility rules for comments alone span three functions and photo approvals. Mirroring them in triggers trades a measured nothing for a permanent source of drift. Read time aggregates over an indexed `submitted_by` are cheap here, and you can add a cache later behind the same RPCs without touching clients.

Server rendering with the viewer's session follows the recipe page. The one wrinkle is mocktails mode, which lives in client state on web: the server HTML stays unfiltered (which is also what crawlers and JSON-LD should see), and the client swaps to filtered data with a loading state rather than a flash of the wrong numbers. Option 4 would remove that wrinkle but give up the SEO the engineer explicitly chose.

The decisions made while writing (each settled here, not left open):
- **Public id format**: 10 characters from a 32 character alphabet with `l` and `o` removed, about 50 bits, generated in SQL from `gen_random_bytes`. Runner up: a UUID v4, which is longer and uglier in a URL for no practical gain.
- **Credit link source**: a `creator_public_id` column on `fetch_recipe_detail`, computed by a left join through `creator_page_visibility`, so the recipe page needs no second round trip and the link can't disagree with the page. Runner up: a separate RPC per recipe, simpler to migrate but one more request on the most visited page.
- **One visibility helper, not one status helper**: the cross check showed that keeping the block check and the owner exception outside the status helper would let the page, the list, and the credit drift apart, so both live in `creator_page_visibility`.
- **A guest only comment helper**: `can_view_comment` varies by viewer (it passes the author's own and an admin's pending comments), so the count uses its own `comment_guest_visible`, which must follow future changes to the guest branch of the comment rules.
- **Rating floor in SQL**: `get_creator_page` returns a null average under 3 ratings, so the page, JSON-LD, and share card all follow one rule. Runner up: a shared TypeScript constant, which the share card and SQL tests would have to repeat.
- **Block direction**: only the viewer's own block hides a page, matching the engineer's choice. The reverse would let a creator hide their public recipes from chosen people, which blocks were never meant to do.
- **Owner preview**: allowed in every status, with a banner and `noindex`, so a creator can always reach the switch's effect and see why the page isn't public.
- **Status precedence**: submission block, then name, then live recipe, then hidden, so the owner sees the reason that is actually stopping the page first.
- **Rows never deleted by the trigger**: a creator keeps their id if every recipe goes, so a later recipe brings back the same URL.
- **Backfill date**: the oldest live recipe's date, so "Contributor since" is truthful for today's authors.
- **Server rendering**: per request with cookies, like the recipe page. Runner up: ISR (incremental static regeneration, caching rendered pages for a time) with revalidation on hide, which would serve stale pages to people who have blocked the creator.
