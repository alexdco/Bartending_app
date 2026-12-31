# 0112. Manual order in a collection: rationale

## Context

Spec 0073 shipped named collections with one fixed order: newest added first (`collection_recipes.added_at desc`). That order is baked into four reads (`fetch_collection_recipes`, `fetch_shared_collection_recipes`, the cover in `fetch_collections`, the cover in `fetch_shared_collection`) and imitated in `copy_shared_collection` with microsecond offsets on `added_at`. Scope feature 132 asks for menu style lists: the owner chooses the order, and it holds on web, mobile, and the shared page.

Forces:
- **Small lists, hard cap.** A collection holds at most 200 drinks (spec 0073 AC-11), enforced under a parent row lock. Writes per move are cheap at this size.
- **More than one writer.** The same owner can have web and mobile open, and screens can be stale. An order written from a stale screen must not lose or duplicate drinks.
- **Hidden rows.** Mocktails only mode hides stored drinks from every list, so the client often sees a subset of the real order.
- **Clients in the field.** Older mobile builds call the same functions and insert rows the same way; they must keep working after the migration.
- **No drag library yet.** Web has none; mobile already ships Reanimated 4.5 and gesture handler. Accessibility is a stated requirement (spec 0073 AC-15 set the bar).
- **Guests have full private use** of collections, so reordering must work for anonymous sessions too.

## Options considered

### Option 1: Server owned integer position, "move before neighbor" function (chosen)

`position integer` on the join row, set by an insert trigger (top) and rewritten densely by `move_collection_recipe(collection, drink, before)`.

**Pros**: one source of truth; intent based writes survive stale screens and hidden rows; plain integers are easy to test; no grant or policy change.
**Cons**: each move rewrites up to 200 rows; one new security definer function to maintain.

### Option 2: Fractional ordering key (lexorank style text)

Each move writes one row with a key between its neighbors' keys.

**Pros**: one row write per move; scales to huge lists and realtime editing.
**Cons**: key generation, length growth, and occasional rebalancing to get right; harder to read in tests; buys nothing at 200 rows.

### Option 3: Ordered id array on `collections`

`recipe_order uuid[]` on the parent row, written whole.

**Pros**: one field per collection; a whole list write is simple.
**Cons**: duplicates membership, so add, remove, and catalog delete cascades must also edit the array or it drifts; can't index or page by it; reads need `unnest ... with ordinality` joins.

### Option 4: Client sends the whole new order

Same column as Option 1, but the write is `reorder_collection(collection, ids[])`.

**Pros**: easy to reason about; one call can save many moves.
**Cons**: must reject a list that differs from the stored set, which is the normal case under mocktails mode (hidden drinks) and with a second device, so honest moves fail.

## Rationale

Option 1 fits the actual size. With a 200 drink cap and the parent row already locked by the limit trigger, renumbering densely costs microseconds and keeps the invariants trivial to state and check. Fractional keys (Option 2) solve a scale problem this feature doesn't have, at the price of subtle key logic. The array (Option 3) splits membership across two places, the classic drift bug.

The write shape matters more than the storage. "Move X before Y" is what a drag or a button actually means, so it stays valid when the client sees only the visible subset (mocktails mode) or a slightly stale list: hidden drinks keep their place, and a move against a neighbor that no longer exists fails cleanly with `not_found` instead of guessing. Option 4 would turn both of those normal situations into errors.

New drinks on top keep today's behavior for everyone who never reorders, which also makes the migration invisible: the backfill reproduces the current order, and functions keep their signatures for clients already in the field.

Libraries: dnd-kit sortable on web gives keyboard dragging and screen reader announcements built in, which the accessibility requirement needs (runner up: Pragmatic drag and drop, lighter but leaves keyboard support to us). react-native-reorderable-list is a FlatList based single column reorder on the Reanimated and gesture handler the app already ships, and it runs in Expo Go (runner up: react-native-sortables, which adds grid support the compact list doesn't need). A separate Reorder mode with compact rows keeps cards as plain links the rest of the time and avoids drag versus scroll conflicts on phones.

Calls made while writing:
- **Deferrable unique constraint on `(collection_id, position)`** so a one statement renumber can't trip over itself (runner up: no unique constraint, relying on serialized writes; rejected because the invariant should be checked by the database).
- **Raise only the owner read's page clamp to 200** so Reorder mode loads in one call (runner up: page through the infinite query; rejected because optimistic moves on a paged cache are fragile).
- **Serialize moves per collection with a TanStack mutation scope** so rapid moves reach the server in order (runner up: debounce and send the final order, which is Option 4's write shape).
- **`default 0` as an unset sentinel** so generated insert types keep `position` optional and the existing add call compiles (runner up, from the cross check: an optional `position` with `nulls first` ordering and no trigger; rejected because every read in five functions must remember `nulls first`, and forgetting it quietly sends new drinks to the bottom).
- **Move locks child rows before the parent**, the same order a remove takes, so the two can't deadlock (runner up: accept the occasional `40P01` and let the client's failed move path handle it).
- **Refresh on settle, not on Done** so leaving by Back never leaves a stale Saved row (from the cross check).
- **`min(position) - 1` on insert instead of shifting every row** so an add touches one row (runner up: shift all rows +1, keeping positions dense at all times; rejected as needless writes).
