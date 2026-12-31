# 0112. Manual order in a collection

**Date**: 2026-12-30
**Status**: In Progress

## Summary

Owners can put the drinks in a collection in their own order, like a menu, and that order shows everywhere: on the web collection page, on the mobile collection screen, on the shared page, in the Saved thumbnail, and in copies. A Reorder button opens a compact list where you drag drinks by a handle, or use Move up and Move down. Each drop saves right away. Under the hood, `collection_recipes` gets one `position` column (a number that sets the order) and one Postgres function that moves a drink in front of another. Existing collections keep exactly the order they have today, and newly added drinks still land at the top.

## Requirements

**User stories**:
- As a host, I want to drag the drinks in my "Tiki night" list into the order I'll serve them, so the list reads like a menu.
- As someone I share the list with, I want to see it in the owner's order, so I see the menu the way they planned it.
- As a keyboard or screen reader user, I want to reorder without dragging.

**Acceptance criteria**:
- **AC-1**: The web collection page (`/{locale}/saved/{id}`), the mobile collection screen (`saved/[id]`), and the web shared page (`/{locale}/c/{token}`) list drinks in the owner's manual order, top first, paged as today. Right after the migration, every existing collection shows exactly the order it showed before (newest added first). Favorites keeps its newest first order and is not reorderable.
- **AC-2**: A drink added to a collection (from the chooser, or New collection in the chooser, spec 0073 AC-4) goes to the top of that collection's order. Adding a drink that is already in the collection is still a no op success and does not move it.
- **AC-3**: On the collection page, when at least 2 drinks are visible, the owner sees a "Reorder" button. Tapping it switches the drinks area into Reorder mode: every visible drink loads (up to 200) as a compact row with a small thumbnail (placeholder glass when none), the drink name, and a drag handle. While the list loads it shows the existing loading spinner, and a failed load shows the existing "Couldn't load" message with Retry. In Reorder mode, rows are not links and Remove is hidden. Back, the collection name, and errors stay; rename, delete, and sharing are hidden. A "Done" button (disabled with a spinner while a move is still saving) leaves Reorder mode and shows the normal card view in the new order. Leaving by Back instead still keeps every saved move, and the Saved screen and card view show it. With 0 or 1 visible drinks the Reorder button is not shown.
- **AC-4**: Web: dragging a row by its handle with a mouse, touch, or pen moves it, and the list scrolls when you drag near the top or bottom edge. Mobile: pressing and dragging the handle moves the row, with the same scrolling near the edges. A drop moves the row there right away (optimistic update) and saves it. Dropping a row back where it started sends nothing.
- **AC-5**: Without dragging: on web, the handle works with the keyboard (Space or Enter picks the row up, Up and Down arrows move it, Space or Enter drops it, Escape cancels), and each row has visible "Move up" and "Move down" buttons (Move up is disabled on the first row, Move down on the last). On mobile, each row offers the screen reader actions "Move up", "Move down", and "Move to top" (only the actions that apply). Each saves like a drop. After every move, by drag or otherwise, screen readers hear "Moved {drink} to position {n} of {total}". The numbers count visible drinks only.
- **AC-6**: A failed move shows "Couldn't move {drink}, try again", and once the moves still saving finish, the list reloads from the server, so the drink goes back to its saved place. That includes when the drink or its new neighbor was removed on another device in the meantime. Moves made quickly one after another save in the order they were made, and the list never shows a drink twice or loses one.
- **AC-7**: The Saved screen thumbnail for a collection is its first visible drink in the manual order (the placeholder glass when it has none). A saved move bumps the collection to the top of the Saved list, like rename, add, and remove do. The shared page `og:image` uses the first stored drink in the manual order (no mocktail filter, as in spec 0073 AC-8).
- **AC-8**: In mocktails only mode (spec 0063), Reorder mode shows only the visible drinks. Hidden drinks keep their place among the rest and show up again in their place when the mode is turned off.
- **AC-9**: Save a copy (spec 0073 AC-10) gives the copy the source collection's manual order, including drinks the copier's mocktails mode hides.
- **AC-10**: The database enforces the order whatever the client sends. Only the collection's owner (guest included) can move its drinks. Moving in someone else's collection, a missing collection, a drink not in the collection, or a neighbor not in the collection fails with `not_found` and changes nothing. No client can write `position` through the table API. Every drink in a collection has exactly one position and no two share one, even when two devices move drinks in the same collection at the same moment.
- **AC-11**: Tapping Done after at least one saved move sends `collection_reordered` through the shared `analytics.ts` builders with `move_count` (saved moves in this Reorder session) and `method` (`drag`, `buttons`, or `mixed`; a web keyboard drop counts as `drag`, mobile screen reader actions count as `buttons`). Leaving by Back sends no event. It carries no collection name, id, or drink names. Done with no saved move sends nothing.
- **AC-12**: Every new string is in every web and mobile locale file. The drag handle is labelled "Reorder {drink}", Move up and Move down are labelled "Move {drink} up" and "Move {drink} down", the web drag announcements (picked up, moved, dropped, cancelled) are translated, and the Reorder and Done buttons are labelled.

## Decision

**Chosen option**: Option 1: A server owned integer `position` on `collection_recipes`, changed only by a "move before neighbor" function, with dnd-kit on web and react-native-reorderable-list on mobile

Order lives in one place, the join row. The database picks the position on insert and on move, so clients send intent ("put X before Y") and never numbers.

**Implementation skills**: `web-dnd-dnd-kit` (`agents-inc/skills`, `.claude/skills/web-dnd-dnd-kit/`) · `supabase-postgres-best-practices` (`supabase/agent-skills`, `.claude/skills/supabase-postgres-best-practices/`) · `react-native-best-practices` (`callstackincubator/agent-skills`, `.claude/skills/react-native-best-practices/`) · `nextjs-app-router-patterns` (`wshobson/agents`, `.claude/skills/nextjs-app-router-patterns/`) · `posthog-instrumentation` (`posthog/posthog-for-claude`, `.claude/skills/posthog-instrumentation/`) · `vitest` (`antfu/skills`, `.claude/skills/vitest/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch** (change to one table, no new entities):

| Table | Column | Type | Rules |
|---|---|---|---|
| `collection_recipes` | `collection_id`, `recipe_id`, `added_at` | unchanged | PK `(collection_id, recipe_id)`, FKs cascade (spec 0073) |
| | **`position`** | **`integer not null default 0`** | Ascending, smallest is the top. The default is only a sentinel (an "unset" marker) so generated insert types keep `position` optional; the trigger replaces it. Constraint `collection_recipes_position_key unique (collection_id, position) deferrable initially deferred` (checked at commit, so a renumber can pass through duplicate values partway). Not in any client insert grant; still no update grant. |

- **Backfill**: `position = row_number() over (partition by collection_id order by added_at desc, recipe_id)`, so the order today is the starting manual order (AC-1).
- **Insert**: a `before insert` trigger `collection_recipes_set_position` sets `new.position := coalesce(min(position), 1) - 1` for the collection only when the incoming `new.position = 0` (the default; clients can never send it, and `copy_shared_collection` sends explicit values from 1 up, so nothing else inserts 0). The trigger's computed value may itself be 0 or below; the sentinel check applies only to the incoming value. Its function is revoked from `public, anon, authenticated`, like spec 0073's trigger functions. Postgres fires same timing triggers in name order, so `collection_recipes_enforce_limit` (which locks the parent row `for update`) runs first, and two concurrent adds can't read the same minimum. Positions may have gaps or go to 0 and below; only relative order matters.
- **Move**: `move_collection_recipe` renumbers the whole collection densely from 1 (at most 200 rows).
- **Index**: add `(collection_id, position)` (the unique constraint provides it), drop `collection_recipes_collection_id_added_at_idx`.
- **Rule: every `ON CONFLICT` on `collection_recipes` names the primary key** (`on conflict (collection_id, recipe_id) do nothing`). Postgres refuses `on conflict` with no target once a deferrable unique constraint exists. The app's add (`upsert` with `onConflict: "collection_id,recipe_id"`) already complies. `supabase/tests/named_collections_check.sql` lines 130, 134, and 285 use a bare `on conflict do nothing` and must name the key in the same change.

**State transitions**: none. Order is a property of the rows, not a lifecycle.

**API surface** (Postgres functions via `rpc`; table API unchanged):

| Operation | Kind | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `move_collection_recipe` (new) | function, security definer, granted to `authenticated` | `p_collection_id uuid, p_recipe_id uuid, p_before_recipe_id uuid default null` (null puts it at the end) | none | owner (`user_id = auth.uid()`), guests included | `not_found` (collection not the caller's, drink or neighbor not in it) |
| `fetch_collection_recipes` (changed) | function, security invoker | unchanged | unchanged columns, ordered `position, recipe_id`; page clamp raised to 1 to 200 so Reorder mode loads in one call | owner (RLS) | none |
| `fetch_shared_collection_recipes` (changed) | function, security definer | unchanged | ordered `position, recipe_id`; clamp stays 1 to 50 | public | none |
| `fetch_collections` (changed) | function, security invoker | unchanged | `cover_image_url` = first visible drink by `position, recipe_id` | any session | none |
| `fetch_shared_collection` (changed) | function, security definer | unchanged | cover = first stored drink by `position, recipe_id` | public | zero rows → 404 |
| `copy_shared_collection` (changed) | function, security definer | unchanged | inserts `position` = `row_number() over (order by position, recipe_id)` of the source, `added_at = now()` (drops the microsecond offset trick) | any session | unchanged |
| Add drink | `upsert collection_recipes` | unchanged | unchanged; trigger puts it on top | owner | unchanged |

`move_collection_recipe` steps, in this lock order (child rows before the parent, the same order a remove takes: delete the child, then its touch trigger updates the parent, so the two can't deadlock): check ownership without a lock (`exists ... where id = p_collection_id and user_id = (select auth.uid())`), else raise `not_found` (errcode `P0001`, same style as spec 0073). Lock the collection's drink rows with `select ... for update order by recipe_id`, then the collection row `for update`. Raise `not_found` if `p_recipe_id` is not in the collection, or `p_before_recipe_id` is not null and not in it. If `p_recipe_id = p_before_recipe_id`, return (no op). Otherwise build the new order (the current order without the drink, with the drink inserted right before the neighbor, or appended), write it with one `update ... from (select recipe_id, row_number() ...)`, and set `collections.updated_at = now()`. `search_path = ''`, `revoke all ... from public, anon` (Supabase grants `anon` execute on new functions by default), `grant execute ... to authenticated`.

Every changed function keeps its signature and return columns, so clients already in the field keep working.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Any list | drink order | `collection_recipes.position` asc, tie `recipe_id`, inside the `fetch_*` functions |
| Add drink | new position | `collection_recipes_set_position` trigger: `min(position) - 1` |
| Migration | starting positions | backfill from `added_at desc, recipe_id` |
| Reorder mode | full visible list | `fetch_collection_recipes(p_page_limit = 200, p_page_offset = 0, p_locale = current locale, p_mocktails_only = useMocktailsQuery value)`, its own query key `["collection-order", id, locale, mocktailsOnly]` |
| Drop or button move | `p_before_recipe_id` | pure shared helper `beforeRecipeIdFor(visibleIds, recipeId, toIndex)`: `visibleIds` is the visible list before the move, `toIndex` is the drink's index in the list after it is taken out and put back. Returns the visible drink right after it in that new list, or null when it is last. `from === to` returns a "no move" marker and nothing is sent |
| Move up / Move down / Move to top | target index | current visible index − 1 / + 1 / 0 |
| Announcement | `{n}`, `{total}` | 1 based index in the visible list after the move, visible list length |
| Failed move | message drink name | the moved row's `name` |
| Saved row | thumbnail | `fetch_collections.cover_image_url` (first visible by position) |
| Saved list | order | `collections.updated_at desc`, touched by the move function |
| Shared page | `og:image` | `fetch_shared_collection` cover (first stored by position) |
| Copy | positions | source row order, renumbered from 1 |
| Analytics | `move_count` | client counter of moves that returned success in this Reorder session, reset on entering Reorder |
| Analytics | `method` | client: `drag` if every saved move came from a drop (a dnd-kit keyboard drop counts as a drop), `buttons` if none did (Move buttons and mobile screen reader actions), else `mixed` |
| Reorder button visible | visible count | the collection page's already loaded paged drinks, `data.pages.flat().length >= 2` (the first page holds more than 2, so no extra query); hidden while that list is loading or failed |

**Client behavior** (both apps, through hooks in each app's `collections/use-collections.ts` over `packages/shared/src/collections.ts`):
- **The list moves on screen right away.** The drop handler (or button press) writes the new order into the `collection-order` cache synchronously, before any await, so a dropped row never snaps back for a frame. Only then does it fire the mutation.
- **`useMoveCollectionRecipe(id)`** has `mutationKey: ["collection-move", id]`, `scope: { id: "collection-move:" + id }` (moves reach the server one at a time, in the order made), and `networkMode: "always"` (an offline move fails and shows the AC-6 error instead of pausing silently). It does not snapshot per move, because a queued move's snapshot would erase the moves after it.
- **Failure:** a not ok result or a thrown error shows "Couldn't move {drink}, try again" and marks the session dirty. The list isn't restored from a snapshot; the server order is the truth.
- **Settle:** when the last pending move for the collection settles (`useIsMutating({ mutationKey: ["collection-move", id] })` reaches 0), invalidate `collection-order` (only if a move failed), the paged `collection-recipes` query, `fetch_collections` (Saved cover and order), and the `useCollection` query (so a collection deleted elsewhere shows "isn't available"). This happens whether or not you tap Done, so leaving by Back never leaves a stale Saved row or card view (AC-7).
- **Reorder list query:** `refetchOnMount: "always"` (fresh each time you enter Reorder), `refetchOnWindowFocus: false`, `refetchOnReconnect: false`, `gcTime: 0`, so no background refetch overwrites the moves on screen.
- **Done** shows a spinner and stays disabled while any move is pending. Once they settle, it writes the final order into the first pages of the paged `collection-recipes` cache (so the card view doesn't flash the old order before its refetch), leaves Reorder mode, and sends the analytics event. Leaving without Done sends no event; that's accepted.
- **Reorder mode chrome (both apps):** keep Back, the collection name, Done, and the error line. Hide rename, delete, sharing, and Remove. On mobile these sit in the list's `ListHeaderComponent`. The error clears on the next successful move or on leaving Reorder. If a reload leaves fewer than 2 visible drinks, Reorder stays open with Done.
- **Focus:** after Move up or Move down, focus stays on the pressed button, unless it just became disabled (first or last row), in which case it moves to the row's other button.
- **Announcements (web):** one message per move. A drop speaks through dnd-kit's `onDragEnd` announcement, which returns the "Moved {drink} to position {n} of {total}" text. Button moves speak through a separate polite live region. dnd-kit's other announcements, translated: `onDragStart` "Picked up {drink}, position {n} of {total}", `onDragOver` "{drink} is over position {n} of {total}", `onDragCancel` "Move cancelled, {drink} is back at position {n}". `screenReaderInstructions`: "Press Space or Enter to pick up. Use the arrow keys to move, Space or Enter to drop, Escape to cancel."
- Web Reorder list: `@dnd-kit/core` + `@dnd-kit/sortable` (`DndContext`, `SortableContext` with `verticalListSortingStrategy`, `PointerSensor` and `KeyboardSensor` with `sortableKeyboardCoordinates`, drag only from the handle via `setActivatorNodeRef`, the handle styled `touch-action: none` so a touch drag doesn't scroll the page, `accessibility.announcements` and `screenReaderInstructions` from next-intl). Lives in `apps/web/src/collections/collection-reorder-list.tsx`.
- Mobile Reorder list: `react-native-reorderable-list` (`ReorderableList` with `onReorder`, handle via `useReorderableDrag` called from the handle's `onPressIn`, so a drag starts as soon as you press the handle, `autoscrollThreshold` default; `onReorder` with `from === to` sends nothing). In Reorder mode the screen renders the list as the screen's scroller in place of the `ScrollView` (a vertical virtualized list must not sit inside a vertical ScrollView). Rows set `accessibilityActions` and `onAccessibilityAction`, and announce with `AccessibilityInfo.announceForAccessibility`. Lives in `apps/mobile/src/collections/collection-reorder-list.tsx`.
- Before installing, confirm the current releases of both libraries support the repo's React 19.2, React Native 0.86, and Reanimated 4.5 (peer dependencies). If `react-native-reorderable-list` does not support Reanimated 4.5, stop and route back through `/architect` (runner up: `react-native-sortables`).

**Key invariants**:
- Each `collection_recipes` row has one non null `position`; positions are unique per collection (checked at commit).
- Only the trigger, `move_collection_recipe`, `copy_shared_collection`, and the backfill write `position`.
- Every read of a collection's drinks orders by `position, recipe_id`; nothing reads order from `added_at` any more.
- `favorites` and every function that reads it stay unchanged.

**Security model**:
- No table grant or RLS policy changes. `position` is readable by the owner through the existing select policy, and no client role can insert or update it (the insert grant names only `collection_id, recipe_id`; there is no update grant).
- `move_collection_recipe` is security definer so it can update without an update grant, and does its own ownership check with `(select auth.uid())`. A caller who isn't the owner gets the same `not_found` as a missing collection, so ids can't be probed.
- No compliance scope.

**Configuration required**: none. New dependencies: `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities` in `apps/web`; `react-native-reorderable-list` in `apps/mobile` (pure JS on the existing Reanimated and gesture handler, so it runs in Expo Go).

**Error handling**: `packages/shared/src/collections.ts` adds `moveCollectionRecipe(client, collectionId, recipeId, beforeRecipeId)` returning the existing explicit result type, mapping `not_found` and everything else to `unknown`. The move does not reuse `collectionErrorFromPostgres` as is, because that maps `23505` to `duplicate_name`; a `23505` (or a `40P01` deadlock) from a move is `unknown`; `unknown` goes to Sentry through the existing capture helpers.

**Critical test scenarios**:
- Happy path: owner with 4 drinks enters Reorder, drags the last to the top, taps Done; the card view, the shared page, and the Saved thumbnail all show the new first drink, and the collection is first on Saved, verifies **AC-1**, **AC-3**, **AC-4**, **AC-7**
- Migration: before and after the migration, `fetch_collection_recipes` returns the same id order for a seeded collection, verifies **AC-1**
- Add on top: adding a drink after a reorder puts it first; re adding an existing one leaves positions unchanged, verifies **AC-2**
- Keyboard and buttons: Move down on row 1 and keyboard pick up, Down, drop each save and announce "position 2 of 4", verifies **AC-5**
- Failure: the neighbor is removed in another session, then the move fails with `not_found`, the row returns, the error shows, and the list reloads, verifies **AC-6**
- Rapid moves: three moves fired back to back land in order and the final server order matches the screen, verifies **AC-6**
- Concurrency: two sessions of the same owner call `move_collection_recipe` at once on the same collection; afterwards every drink appears once and positions are unique, verifies **AC-10**
- Concurrent adds: two parallel adds into one collection get distinct positions, verifies **AC-2**, **AC-10**
- Move against remove: one session moves a drink while another removes a different drink from the same collection; both finish with no deadlock, and the order is valid, verifies **AC-10**
- Leave without Done: move a drink, then go Back; the Saved row and the card view show the new order, verifies **AC-7**
- Grants: the `anon` role can't execute `move_collection_recipe` or the trigger function, verifies **AC-10**
- Mocktails: with an alcoholic drink between two mocktails, moving the second mocktail before the first in mocktails mode keeps the alcoholic drink's place among the rest when the mode is off, verifies **AC-8**
- Copy: copying a reordered shared collection reproduces its order, hidden drinks included, verifies **AC-9**
- Auth/permission: user B calling `move_collection_recipe` on A's collection gets `not_found` and A's order is unchanged; a client `insert` with `position` or an `update` of `position` is denied by grants, verifies **AC-10**
- Pure helpers in vitest: `beforeRecipeIdFor` for first, middle, last, unchanged index, and a list with hidden drinks; error mapping; the `collection_reordered` builder and `method` derivation, verifies **AC-5**, **AC-6**, **AC-11**

## Build plan

Tracer Bullet: task 1 runs one thin real thread (database, shared client, web) with the plainest UI that can move a drink (Move up and Move down buttons); later tasks thicken the interaction and add mobile. The schema change is small and lands whole in task 1.

1. **Thread: migration, shared client, web Reorder mode with buttons.** One `begin; ... commit;` migration (run by hand in the dashboard SQL editor): add `position` nullable, backfill, set not null, add the deferrable unique constraint, add the insert trigger, swap the index, create `move_collection_recipe`, and replace the five changed functions. A matching `supabase/rollbacks/` down file (restores the five functions, drops the function, trigger, constraint, and column, recreates the `added_at` index) and a `supabase/tests/collection_manual_order_check.sql` checks file. Name the primary key in the three bare `on conflict do nothing` lines of `supabase/tests/named_collections_check.sql`. Regenerate `database.types.ts` (`position` stays optional on insert because of its default). Add `moveCollectionRecipe` and `beforeRecipeIdFor` to `packages/shared/src/collections.ts` with vitest tests. Web: Reorder button, the full list query, compact rows with Move up and Move down, the serialized optimistic mutation with revert and error, Done with invalidation, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-6**, **AC-10**
2. Web drag: install dnd-kit, handle drag with pointer and keyboard sensors, edge autoscroll, translated announcements and the "Moved {drink} to position {n} of {total}" message, satisfies **AC-4**, **AC-5**
3. Web downstream views: confirm Saved thumbnail and order, shared page order and `og:image`, Save a copy order, and mocktails behavior in Reorder mode, satisfies **AC-7**, **AC-8**, **AC-9**
4. Mobile: Reorder button and Done on the collection screen, `react-native-reorderable-list` with handle drag and autoscroll, screen reader actions and announcements, the same hooks and error handling, Saved invalidation, satisfies **AC-1**, **AC-3** to **AC-8**
5. Analytics: `collection_reordered` builder in `analytics.ts` and the call on Done in both apps, satisfies **AC-11**
6. Strings in every web and mobile locale file and accessible labels, satisfies **AC-12**
7. Integration checks against the live schema: cross user move denial, grant denial on `position`, concurrent moves, concurrent adds, copy order, satisfies **AC-2**, **AC-9**, **AC-10**

## Migration plan

**Strategy**: no flag; one backward compatible migration first, then web, then mobile.
**Phases**:
1. Run the migration. Old web and mobile clients keep working: function signatures and columns are unchanged, they just get the manual order (identical to today until someone reorders), and their adds get a position from the trigger.
2. Deploy web (Reorder mode).
3. Ship mobile (Reorder mode). Older mobile builds simply have no Reorder button.
**Rollback**: run the down file. Order falls back to newest added first; any manual order is lost.
**Risks**: a backfill mistake would visibly reshuffle every list, which is why the checks file compares the order before and after for a seeded collection, and the migration runs in one transaction.

## Consequences

**Positive**:
- One order everywhere (owner, shared, cover, copy), computed from one column.
- Clients send intent, not numbers, so two devices or stale screens can't corrupt the order.
- No table grant or policy changes; the security model of spec 0073 holds as is.

**Negative / tradeoffs**:
- Two new UI dependencies (dnd-kit on web, a reorder list on mobile) to keep current; the mobile one is tied to Reanimated major versions.
- Every move rewrites up to 200 rows and touches the parent; fine at this cap, wrong if the cap ever grows to thousands.
- "Move to top" in mocktails mode puts the drink above the first visible drink, not above hidden ones, so with the mode off it may not be the very first.
- Losing "newest first" means a long reordered list no longer shows what you added recently, except at the top where new drinks land.
- `fetch_collection_recipes` and `fetch_shared_collection_recipes` now differ in page clamp (200 and 50).

**Neutral**:
- `added_at` stays as history but no longer drives any order.
- The migration is run by hand in the dashboard, like every recent migration.
- Spec 0073 rationale's "newest added first" ordering is superseded for collection drinks only; its Saved list ordering by `updated_at` stands.

## Follow-up

- [ ] Spec 0073's Follow-up item "Manual reorder inside a collection" is covered by this spec; tick it when this ships.
- [ ] If a later spec raises the 200 drink cap a lot, revisit the dense renumber (a fractional key avoids rewriting the list).
- [ ] Reorder on the web shared page or for Favorites is out of scope; revisit only if asked.
- [ ] `web-dnd-dnd-kit` (installed for this spec) belongs in [apps/web/AGENTS.md](../../../apps/web/AGENTS.md) `## Agent skills` (web only drag and drop conventions, not root wide), plus the root `## Agent skills` list that names every installed skill.
- [ ] No Agent Skill exists for `react-native-reorderable-list`; the generic `agents-inc/skills@mobile-animation-reanimated` was offered and not installed.
