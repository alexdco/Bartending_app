# 0093. Rationale: hide ingredients from the unlock ranking

## Context

Spec 0070 added "One more ingredient" to the pantry page: missing ingredients ranked by how many drinks each would finish. The ranking is derived fresh on every read by `rank_unlock_ingredients` and stores nothing. So an ingredient a user has decided never to buy (a liqueur they dislike, something not sold where they live) keeps its spot at the top until they buy it or the catalog changes. 0070 recorded this as a known gap and deferred it (feature 124).

The forces: the ranking must keep its 0070 contract (exact counts, 20 rows, mocktails mode rules) for every ingredient the user has not ruled out. The app runs on anonymous Supabase sessions that upgrade to accounts with the same user id, so anything stored per user follows that id. Both apps ship together, and the scope's Done when asks for persistence across sessions, across devices once signed in, and a way back. Spec 0063 forbids showing alcoholic names in mocktails mode, which applies to any list of hidden ingredients as much as to the ranking.

Without a decision, the section loses trust: the top row is the one most often ignored, and there is no signal telling the team which ingredients people reject.

## Options considered

### Option 1: A dismissals table, filtered inside the ranking function

A new `unlock_dismissals (user_id, ingredient_id, created_at)` table with RLS. `rank_unlock_ingredients` skips dismissed ingredients before its limit, and a new `list_unlock_dismissals` serves the hidden list with today's counts through a new SQL helper.

**Pros**:
- Hiding happens before the 20 row limit, so Show more still fills, and "nothing qualifies" stays separable from "all hidden".
- Follows the user id, so it covers anonymous users, account upgrades, and multiple devices without extra work.
- Foreign keys clean up after deleted users and ingredients.
- Writes reuse the `pantry_items` upsert pattern; no new write function.

**Cons**:
- Changes a function that's in production (one added condition), and keeps two copies of the counting rules for a while.
- One more query on every pantry page load.

### Option 2: A uuid array on `user_preferences`

Add `dismissed_unlock_ingredient_ids uuid[]` to the existing preferences row, and filter against it.

**Pros**:
- No new table; it reuses a row each user may already have.

**Cons**:
- No foreign key, so a deleted ingredient leaves a dangling id.
- Every hide or restore rewrites the whole array, and two devices writing at once can lose an update.
- There's no natural place for when an item was hidden, which the hidden list order needs.

### Option 3: Device storage only

Keep hidden ids in `localStorage` or AsyncStorage and filter on the client.

**Pros**:
- No migration and no server change.

**Cons**:
- Fails the scope's "across devices when signed in".
- Filtering after the fetch shrinks the 20 rows, and can't tell an empty ranking apart from an all hidden one.

## Rationale

Option 1 is the only one that meets the scope's Done when as written: persistence follows the user id across devices, and the ranking contract from 0070 holds because the filter runs before the limit. The engineer chose the table, filtering in the function, direct writes under RLS, and an optimistic hide with an Undo line. Each choice keeps the feature inside patterns the codebase already uses (`pantry_items` for writes, the 0070 function shape for reads, the existing status line for feedback).

The hidden list must show "Makes N more drinks" with the same rules as the ranking, so I chose a helper, `unlock_recipe_pairs`, that returns which recipes each missing ingredient would finish. The cross check pointed out that rewriting `rank_unlock_ingredients` onto the helper in the same change risks a 0070 regression: the previews need joins back to recipes, and the qualified parameter references change. So this spec leaves the ranking body untouched apart from one `not exists` line, and only `list_unlock_dismissals` uses the helper. That accepts two copies of the counting rules for a while. In return, the ranking provably behaves as before, and a build step checks that the two copies agree. A Follow-up folds the ranking onto the helper later. The runner up was adding an `include_dismissed` flag to `rank_unlock_ingredients` and splitting its result on the client. That keeps one function but changes its return shape, and still can't list dismissals that no longer rank.

The hidden list's query key sits under the ranking's `["unlockIngredients"]` prefix. Sixteen files already invalidate that prefix after pantry and shopping list changes. A separate prefix would mean editing each of them, and missing one later would leave stale counts. The cost is that the optimistic update must match only ranking keys, which is one predicate.

The other small calls:
- **No extra index**: the primary key `(user_id, ingredient_id)` already serves both reads, and a user has at most one row per catalog ingredient. The runner up was `(user_id, created_at desc)` for the order, which buys nothing at this size.
- **No cap on dismissals**: the catalog itself bounds them. The runner up was a cap of 100, which would only add an error state.
- **Status line as a tagged union**: it keeps one line with a single owner on the page. The runner up was a separate toast, a new component on both apps and a second place for feedback to appear.
- **Staples left out of the hidden list**: a staple can never rank, so its Show again would do nothing.
