# Review, feat/manual-order-in-collection, 2026-12-30

**Reviewed by**: claude-sonnet-5-6 (author on opus)
**Scope**: 46 files, branch vs main (merge base 664fb49)
**Verdict**: Changes requested

## Summary
Adds manual ordering of collection drinks: a `position` column, a `move_collection_recipe` function, reordered read functions, and Reorder mode on web and mobile. The SQL is careful, and the recreated functions and the rollback match the originals apart from ordering. The one significant problem is client side: a move made while the failure reload is in flight cancels that reload for good, so the unsaved order stays on screen (AC-6). The related vitest runs pass (28 files, 326 tests).

## Major
### 🟠 A move during the failure reload cancels it for good, `apps/web/src/collections/use-collection-reorder.ts:148` (and `:123-126`; mobile `apps/mobile/src/collections/use-collection-reorder.ts:144`, `:119-122`)
**Problem**: After a failed move, `onSettled` sets `failedSinceSettle.current = false` and then invalidates the order query. If the user moves again before that refetch lands, `move()` calls `cancelQueries(orderKey)`. TanStack's cancel reverts to the pre-fetch state, which is the optimistic order that includes the failed move. The new move is applied on top. When it succeeds, the flag is already false, so nothing reloads the list. I reproduced this with the installed query-core: the refetch is dropped, `fetchStatus` is idle and `isInvalidated` is false.
**Why it matters**: The drink that failed to move stays in its wrong place on screen, the error clears on the next success, and Done writes that order into the card view cache. This breaks AC-6 ("the list reloads from the server"). It is likely offline on web: the reload pauses until reconnect, so any move made before it runs cancels it. Later `beforeRecipeId` values are also computed from a list the server doesn't have.
**Suggested fix**: In both hooks, clear the dirty flag only once a reload of the order has actually succeeded (for example, re-invalidate on every last settle while dirty). Alternatively, block moves while that reload is in flight. Add a test for "fail, move again before the reload resolves, list matches server".

## Minor
### 🟡 A failure can be cleared before it is read, `apps/web/src/collections/use-collection-reorder.ts:111` (mobile `:108`)
**Problem**: With several queued moves, a later success calls `setFailedDrink(null)` for an earlier failure in the same burst. The list then jumps back with no message.
**Why it matters**: AC-6 asks for the message. The spec's "clears on the next successful move" reads as a move made after the error was seen.
**Suggested fix**: Keep the message if the failure happened in the burst that is still pending.

### 🟡 Mobile can be thrown out of Reorder mode after an offline move, `apps/mobile/src/collections/collection-screen.tsx:40`
**Problem**: The settle step invalidates `useCollection`. On mobile that refetch fails while offline, and `collection.error` is checked before data, so `CollectionView` (and its `reordering` state) is replaced by the full screen load error. Not run on a device.
**Why it matters**: Reorder mode, including the "Couldn't move" line, disappears a few seconds after the failure.
**Suggested fix**: Show the screen level error only when there is no collection data.

### 🟡 Drag handle reads an untranslated role description, `apps/web/src/collections/collection-reorder-list.tsx:272`
**Problem**: `useSortable` attributes include `aria-roledescription="sortable"` by default, in English in every locale.
**Why it matters**: AC-12 and the i18n rule; screen reader users hear English.
**Suggested fix**: Pass a translated `attributes.roleDescription` to `useSortable`, with the key in all 9 files.

### 🟡 Possible one frame snap back on drop, `apps/web/src/collections/use-collection-reorder.ts:149`
**Problem**: `setQueryData` updates the cache synchronously, but TanStack notifies React through a `setTimeout(0)` batch, while dnd-kit clears its transforms in the drop's own render. The same applies to the mobile list. I did not observe this; it is inferred from the library's scheduling.
**Why it matters**: The spec requires that a dropped row never snaps back for a frame.
**Suggested fix**: Check frame by frame with CPU throttling. If it flickers, hold the displayed order in local state set in the drop handler.

### 🟡 Mobile screen reader users are not told a move failed, `apps/mobile/src/collections/collection-reorder-list.tsx:121`
**Problem**: The move announces "Moved ..." right away. The failure line relies on `accessibilityRole="alert"`, which in React Native does not by itself announce newly shown text (no live region, no announce call).
**Why it matters**: The list reverts silently for the users AC-5 is about.
**Suggested fix**: Call `AccessibilityInfo.announceForAccessibility` with the failure message.

### 🟡 Saving state shows text, not a spinner, `apps/web/src/collections/collection-reorder-list.tsx:190` (mobile `:117`)
**Problem**: AC-3 says Done is "disabled with a spinner while a move is still saving"; both apps swap the label to "Saving…".
**Suggested fix**: Add the spinner or amend the spec.

### 🟡 Focus is lost on entering and leaving Reorder mode, `apps/web/src/collections/collection-page-client.tsx:115`
**Problem**: The Reorder and Done buttons unmount themselves, so keyboard focus falls to `body`.
**Why it matters**: Keyboard users, a named story in the spec, have to tab from the top.
**Suggested fix**: Move focus to Done (or the heading) on entry and back to Reorder on exit.

### 🟡 Concurrency and backfill checks the spec names are missing, `supabase/tests/collection_manual_order_check.sql:11`
**Problem**: The header defers races to "task 7 live integration checks", and none are in the diff (concurrent moves, concurrent adds, move against remove), although scope.md ticks that milestone. The spec also says the checks file compares order before and after the backfill; a script run after the migration cannot, and only checks for duplicates.
**Why it matters**: The AC-10 race guarantees rest on reasoning only.
**Suggested fix**: Run a two session check and record it, or untick and note the gap.

## Nits
- ⚪ `packages/shared/src/collections.ts:262`, `apps/web/src/collections/use-collections.ts:106` and `:328`: comments still say "newest added first".
- ⚪ `apps/web/src/collections/use-collection-reorder.ts:45`: the key is `["collection", id, "order", ...]`, not the spec's `["collection-order", ...]`, so any `["collection", id]` prefix invalidation also refetches the list during Reorder.
- ⚪ `apps/mobile/src/collections/collection-reorder-list.tsx:207`: `memo` on `ReorderRow` never helps, since `onAction` is a new function every render.
- ⚪ `apps/web/src/collections/collection-reorder-list.tsx:170`: dropping a picked up row on its own spot is announced as "Move cancelled".
- ⚪ `apps/web/src/collections/use-collection-reorder.ts:1`: the two hooks are near copies; a later fix (such as the Major above) has to be made twice.
- ⚪ `apps/web/src/collections/use-collection-reorder.ts:119`: leaving by Back and re-entering while moves are still queued can load the order before they land, and nothing reloads it when they succeed.

## Strengths
- Migration: ownership check before any lock, child then parent lock order matching remove, `search_path = ''`, explicit revokes, and a deferrable unique constraint. A diff against spec 0073's functions shows only the intended ordering, clamp, and copy changes, and the rollback restores them exactly.
- Sending "move before neighbor" instead of numbers keeps mocktails mode and stale lists correct.
- The hook tests use the real query cache and mutation scope with only the Supabase calls mocked.

## Test coverage
Good: shared helpers, the analytics builder, both reorder hooks, the web list component, and a hand run SQL check (reported 24/24 live). Not covered: a move during the failure reload (the Major), two session races, and mobile UI (device verified by design).
