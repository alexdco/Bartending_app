# 0093. Let users hide ingredients from the unlock ranking

**Date**: 2026-12-14
**Status**: In Progress

## Summary

The "One more ingredient" section on the pantry page (spec 0070) keeps ranking an ingredient someone will never buy. This adds a small hide button to each row. A hidden ingredient leaves the ranking at once, an Undo line appears, and a "Hidden (N)" toggle under the section lists everything hidden with a Show again button. Hidden ingredients are stored in a new `unlock_dismissals` table (one row per user and ingredient), so they stay hidden across sessions, and across devices once signed in. Nothing else in the app changes: drink ideas, the starter kit, and search still see every ingredient.

## Requirements

**User stories**:
- As a home bartender, I want to hide an ingredient I will never buy from the unlock ranking, so that the list shows purchases I would actually make.
- As a home bartender who hid something by mistake or changed my mind, I want to bring it back in one tap, so that hiding never feels permanent.
- As a signed in user, I want what I hid on my phone to stay hidden on the web, so that I only decide once.

**Acceptance criteria** (the contract):
- **AC-1**: Every ranked row in the "One more ingredient" section (web and mobile) shows a small hide icon button (an × icon) as the third button, after "Add to shopping list" and "I have it". Its accessible label names the ingredient ("Hide Campari from suggestions"). On mobile its touch target is at least 44 points square. It uses the existing button tokens from `docs/design/design.md`; the exact visual treatment is left to `/develop`. While any action on that row is saving, all three buttons on the row are disabled.
- **AC-2**: Tapping hide removes the row from the ranking at once (an optimistic update: the list changes before the server answers) and stores a dismissal for that user and ingredient. A double tap stores one dismissal. No confirm dialog shows.
- **AC-3**: After a hide, the page's status line (the one spec 0070 AC-7 uses for "Unlocked N drinks") reads "Campari hidden" followed by an Undo button. It replaces any line already there and clears under the 0070 AC-7 rules (the next ranking action, or leaving the page). It also clears when mocktails mode or the mocktails filter changes, so an alcoholic name never stays on screen in the mode. Only the most recent hide can be undone from it: hiding A, then B, leaves A restorable only from the hidden list. If "Show again" restores the ingredient the line names, the line clears too, so one restore fires one event.
- **AC-4**: Undo deletes that dismissal. After the refetch the ingredient is back in the ranking at its normal position, and the status line clears.
- **AC-5**: `rank_unlock_ingredients` leaves out the caller's dismissed ingredients before its 20 row limit, so "Show more" can still reach 20 rows. The order, the counts, and the previews of the rows that remain are exactly as before this change.
- **AC-6**: Dismissals belong to the user id. They survive a reload and a new session. A signed in user sees the same dismissals on every device. An anonymous user keeps theirs when upgrading to an account (same user id). Signing out starts a fresh anonymous user with none. Signing in to an existing account from an anonymous session switches to that account's user id, so dismissals made while anonymous stay with the anonymous user, exactly as the pantry does. Another device picks up changes on its next ranking fetch (a reload, or the TanStack Query refetch on window focus); there is no live push.
- **AC-7**: Under the ranking, a "Hidden (N)" toggle shows, collapsed by default, whenever the hidden list has at least one entry, and is not rendered when it has none. N is the number of entries in the hidden list. Its data loads with the page, not on first open. While that data is loading, the toggle is not rendered, so it never shows a guessed count.
- **AC-8**: The hidden list shows every dismissal of the user except those whose ingredient is a staple. With mocktails only mode or the adult mocktails filter on (spec 0063), it shows only mocktail visible ingredients. Entries are ordered most recently hidden first, then by localized name, then by ingredient id. Each entry shows the localized ingredient name, then "Makes N more drinks" (same plural phrase as 0070 AC-4) only when that ingredient would rank today, and a "Show again" button.
- **AC-9**: "Show again" deletes the dismissal. The entry leaves the hidden list, N drops by one, and the ingredient returns to the ranking if it qualifies under 0070 AC-2 and falls within the top 20. The button is disabled while it saves. The toggle stays open after a Show again, and disappears only when N reaches 0.
- **AC-10**: The section renders by this table (rows checked top to bottom; "pantry empty" always wins, per 0070 AC-1):

  | Pantry | Ranking query | Hidden list query | Section shows |
  |---|---|---|---|
  | empty | any | any | nothing (known limit: with an empty pantry nothing can rank, so hidden entries are restorable once the pantry has an item again) |
  | has items | loading | any | the 0070 spinner, no toggle |
  | has items | error | any | the 0070 error with Retry, no toggle |
  | has items | at least one row | loading | the rows, no toggle yet |
  | has items | at least one row | loaded or error | the rows, then the toggle (AC-7, AC-12) |
  | has items | no rows | loaded, some entry would rank today | slim form: heading, "You've hidden every suggestion", the toggle |
  | has items | no rows | any other state | nothing (0070 AC-1) |

  Hiding the last ranked row must go straight to the slim form with no flash: the hide adds the entry (with its known count) to the cached hidden list at the same moment it removes the row from the cached ranking.
- **AC-11**: A dismissal stands on its own. Adding a dismissed ingredient to the pantry or the shopping list from anywhere else does not remove the dismissal, and removing it from the pantry later leaves it hidden. Dismissing changes nothing in the pantry, the shopping list, drink ideas, the starter kit (spec 0077), recommendations, or search.
- **AC-12**: If a hide fails, the row returns to its place in the ranking with an inline error under it, and its buttons return to their previous state. If Undo fails, the status line stays, with an inline error after the Undo button. If Show again fails, the entry stays in the hidden list with an inline error under it. If the hidden list fails to load, the toggle shows without a count, and opening it shows an error with a Retry button. The slim section (AC-10) is then not rendered, and the rest of the page keeps working.
- **AC-13**: Hide, Undo, and Show again refresh the ranking and the hidden list. Every pantry or shopping list change that already refreshes the ranking (0070 AC-9) also refreshes the hidden list, so its "Makes N more drinks" never stays stale once the refetch lands. This holds automatically because the hidden list's query key sits under the ranking's `["unlockIngredients"]` prefix.
- **AC-14**: Each event fires once, after the write succeeds; a failed write sends nothing. Hide fires `unlock_ingredient_dismissed` with `ingredient_id`, `unlock_count`, and `rank` (as defined in 0070 AC-11), both captured at tap time, before the row leaves the list. Undo and Show again fire `unlock_ingredient_restored` with `ingredient_id`, `unlock_count` (the count shown at tap time, sent as `null` when the entry showed none), and `source` (`undo` or `hidden_list`). Nothing else about the user is sent. Both go through the same capture path and consent handling as the 0070 events.
- **AC-15**: A user can read, add, and delete only their own dismissals. Calls without a session are refused. The hidden list function raises `28000` with no session, as `rank_unlock_ingredients` does.
- **AC-16**: Every new string is translated in all nine live locales on both apps (next-intl on web, i18next on mobile), beside the existing `pantry.unlock*` keys. The keys are `pantry.unlockHide` (the accessible label, with `{name}`), `pantry.unlockHidden` (the status line, with `{name}`), `pantry.unlockUndo`, `pantry.unlockHiddenToggle` (with the count N: an ICU `plural` on web, `_one`/`_other` plus any `_few`/`_many` a locale needs on mobile), `pantry.unlockShowAgain`, `pantry.unlockAllHidden`, `pantry.unlockHideFailed`, `pantry.unlockRestoreFailed`, `pantry.unlockHiddenLoadError`, and `pantry.unlockRetry` (or the existing shared Retry key if one is already used). Each web key is added to `messages.d.ts` and `apps/web/src/i18n/placeholderMessages.ts`, and each mobile key to `apps/mobile/src/i18n/placeholderMessages.ts`. The "Makes N more drinks" phrase reuses `pantry.unlockCount`. Ingredient names fall back to English like every other read.

## Decision

**Chosen option**: Option 1: a dismissals table, filtered inside the ranking function.

Store one row per user and ingredient in a new `unlock_dismissals` table, apply it in `rank_unlock_ingredients` before the limit, and serve the hidden list from a new read only function that shares the ranking's counting logic.

**Implementation skills**: `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`) · `react-native-best-practices` (`callstackincubator/agent-skills`, `.agents/skills/react-native-best-practices/`) · `posthog-instrumentation` (`posthog/posthog-for-claude`, `.agents/skills/posthog-instrumentation/`) · `vitest` (`antfu/skills`, `.agents/skills/vitest/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch** (confirmed with the engineer):

| Table | Column | Type | Rules |
|---|---|---|---|
| `unlock_dismissals` (new) | `user_id` | uuid, not null | PK part 1 · FK `auth.users(id)` on delete cascade |
| | `ingredient_id` | uuid, not null | PK part 2 · FK `public.ingredients(id)` on delete cascade |
| | `created_at` | timestamptz, not null | default `now()` |

- One user has many dismissals; one ingredient has many dismissals. The primary key `(user_id, ingredient_id)` allows one dismissal per pair.
- No extra index: the primary key starts with `user_id`, which serves both the ranking's `not exists` lookup and the hidden list read (at most one row per catalog ingredient per user).
- RLS lets a user insert a dismissal for any ingredient id, including a staple. That is harmless: staples never rank and the hidden list leaves them out.
- No changes to `pantry_items`, `shopping_list_items`, or `user_preferences`.
- Retention: a row lives until the user restores it, the user is deleted, or the ingredient is deleted. No cap is needed, because one row per catalog ingredient is the most a user can have.

**State transitions** (per user and ingredient):
`visible` → (hide) → `hidden` → (Undo or Show again) → `visible`. Owning the ingredient does not change the state (AC-11). A row in `hidden` whose ingredient is now owned, a staple, or no longer finishes a drink just doesn't rank; it stays restorable (staples aside, AC-8).

**API surface**:

| Surface | Kind | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `unlock_recipe_pairs(p_mocktails_only boolean)` (new, SQL helper) | `language sql`, `stable`, `security invoker`, `set search_path = ''` | `p_mocktails_only` | `ingredient_id uuid`, `recipe_id uuid`: one row per live recipe whose only missing non staple ingredient is `ingredient_id` | caller's `auth.uid()` | none (no session gives no pantry, callers guard first) |
| `rank_unlock_ingredients(result_limit, locale, mocktails_only)` (changed, same signature and return shape) | RPC | unchanged | unchanged | session required | `28000` with no session |
| `list_unlock_dismissals(locale text default 'en', mocktails_only boolean default false)` (new) | RPC, `stable`, `security invoker`, `set search_path = ''` | `locale`, `mocktails_only` | `ingredient_id uuid`, `name text`, `unlock_count integer` (null when it would not rank), `dismissed_at timestamptz`, ordered per AC-8 | session required | `28000` with no session |
| `unlock_dismissals` table | PostgREST via supabase-js | `user_id`, `ingredient_id` | none | RLS | RLS denial |
| `fetchUnlockDismissals(client, { locale, mocktailsOnly })` (new, shared) | function | as the RPC | `readonly UnlockDismissal[]` (`ingredientId`, `name`, `unlockCount: number \| null`, `dismissedAt`) | as the RPC | throws the Supabase error, like `fetchUnlockIngredients` |
| `dismissUnlockIngredient(client, ingredientId)` (new, shared) | function | `ingredientId` | void | the session, read inside the function as `pantry.ts` does | throws `"No active session"` with no session, else throws the Supabase error |
| `restoreUnlockIngredient(client, ingredientId)` (new, shared) | function | `ingredientId` | void | as above | as above |

SQL shape for `/develop`:
- `unlock_recipe_pairs` is a copy of the counting logic in `rank_unlock_ingredients` today: the `recipe_totals` and `recipe_missing` CTEs (with the pantry join's mocktails visible ingredient condition) and the `unlocked` filter (`r.deleted_at is null`, `non_staple_count > 0`, `missing_count = 1`, and in the mode `r.id in mocktail_safe_recipes`). It returns `missing_ingredient_id as ingredient_id, r.id as recipe_id`. Every reference is schema qualified, and the mode reads its own parameter `p_mocktails_only`. The helper owns those recipe filters only. Its callers own the ingredient filters (`not i.is_staple`, and in the mode `i.id in mocktail_visible_ingredients`).
- `rank_unlock_ingredients` is changed with `create or replace` (same signature and return type), and its body stays exactly the 0070 body apart from one added condition in the final `where`, before `order by` and `limit`: `and not exists (select 1 from public.unlock_dismissals d where d.user_id = auth.uid() and d.ingredient_id = i.id)`. It does not call the helper yet (see Follow-up). This keeps the 0070 output provably unchanged.
- `list_unlock_dismissals` starts with the same `auth.uid() is null` → `28000` guard and `public.resolve_locale(locale)` call. It selects the caller's `unlock_dismissals` joined to `ingredients` (`not i.is_staple`; in the mode `i.id in mocktail_visible_ingredients`), left joined to `count(distinct recipe_id)::integer` per ingredient from `public.unlock_recipe_pairs(mocktails_only)`, with the translation fallback, ordered `d.created_at desc, coalesce(it.name, i.name) asc, i.id asc`.
- Grants, for each of the three functions (`unlock_recipe_pairs`, `rank_unlock_ingredients`, `list_unlock_dismissals`): `revoke execute ... from public`, then `grant execute ... to anon, authenticated, service_role`, as spec 0070 did. The helper needs the grant because `list_unlock_dismissals` runs as the caller. Exposing it is safe: it is `security invoker` and only reflects the caller's own pantry. Add a rollback file under `supabase/rollbacks/` that restores the 0070 body of `rank_unlock_ingredients`, then drops the two new functions and the table.
- Shared writes follow `pantry.ts`: read the user id from `client.auth.getSession()`, throw when there is none, then `.upsert({ user_id, ingredient_id }, { onConflict: "user_id,ingredient_id", ignoreDuplicates: true })`. `ignoreDuplicates` is required (there is no update policy, so a conflict update would be refused), and a wrapper test pins it. Restore is a `.delete()` matching both columns.

Client state (both apps, in the existing `pantry/` folder):
- `use-unlock-dismissals.ts` exports `unlockDismissalsQueryKey(locale, mocktailsOnly)` = `["unlockIngredients", "hidden", locale, { mocktailsOnly }]`, under the ranking's existing prefix, enabled under the same rule as `useUnlockIngredients`. Every existing invalidation of `unlockIngredientsQueryKeyPrefix` therefore refreshes it with no edits (AC-13), and hide, Undo, and Show again need one invalidation of that prefix.
- `use-dismiss-unlock.ts`, `onMutate`:
  - `cancelQueries` on the `["unlockIngredients"]` prefix.
  - Remove the row with `setQueriesData` over every cached ranking variant, matching only ranking keys (a predicate that skips keys whose second element is `"hidden"`).
  - Add the entry (name, `unlockCount`, `dismissedAt` now) to the front of every cached hidden list variant, so the slim section shows with no flash (AC-10).
- `use-dismiss-unlock.ts`, `onError`: invalidate the prefix rather than restoring a whole snapshot, so another hide that succeeded meanwhile is never brought back.
- `use-dismiss-unlock.ts`, `onSettled`: invalidate the prefix.
- `use-restore-unlock.ts` disables its button while saving and invalidates the prefix on settle. "Show more", the first five rows, and `rank` stay derived from the cached list, never stored, so they stay right after an optimistic removal.
- The status line on `pantry-page-client.tsx` (web) and `app/pantry.tsx` (mobile) becomes a small union: `{ kind: "unlocked", count }` or `{ kind: "hidden", ingredientId, name, unlockCount, undoError }`. The section calls `onHidden` the way it calls `onUnlocked` today. The page clears the line when the mocktails flag changes, and when a Show again succeeds for the same `ingredientId` (AC-3).

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Hide | `user_id` written | the session's user id, read inside `dismissUnlockIngredient` by `client.auth.getSession()`, checked by RLS `with check` |
| Hide | `ingredient_id` written | the tapped row's `ingredientId` from `rank_unlock_ingredients` |
| Hide | `created_at` | column default `now()` |
| Hide | the name in "Campari hidden" | the tapped row's localized `name`, held in the status line state |
| Hide event | `unlock_count`, `rank` | the tapped row's `unlockCount`, and its 1 based index in the full ranking (0070 AC-11) |
| Hidden list (optimistic entry) | name, count, time | the tapped row's `name` and `unlockCount`, and the client clock, until the refetch replaces it |
| Undo event | `unlock_count` | the count held in the status line state at hide time |
| Show again event | `unlock_count` | the entry's `unlockCount` from `list_unlock_dismissals`, null if null |
| Restore events | `source` | which control fired it: `undo` or `hidden_list` |
| Hidden list | entry name | `ingredient_translations.name` for `resolve_locale(locale)`, else `ingredients.name` |
| Hidden list | "Makes N more drinks" | `count(distinct recipe_id)` from `unlock_recipe_pairs(mocktails_only)`, shown only when not null |
| Hidden list | order | `unlock_dismissals.created_at desc`, then name, then id |
| Toggle | N | the length of the `list_unlock_dismissals` result |
| Slim section | "would rank today" | some entry has a non null `unlockCount` |
| Mocktails filter | `mocktails_only` | the same flag `useUnlockIngredients` reads (spec 0063) |
| Locale | `locale` | the app's current locale, as `useUnlockIngredients` reads it |

**Key invariants**:
- At most one dismissal per user and ingredient (primary key).
- The ranking never returns a dismissed ingredient for that user. Rows that aren't dismissed rank exactly as under spec 0070 (AC-5).
- For now the ranking and the helper hold two copies of the same counting rules. Any change to one changes both in the same migration, until the Follow-up folds the ranking onto the helper.
- A dismissal is never created or removed as a side effect of a pantry or shopping list write (AC-11).
- In mocktails mode, no alcoholic ingredient name appears in the ranking or the hidden list.

**Security model**:
- RLS is enabled on `unlock_dismissals`, with three policies for the `authenticated` role (anonymous sign ins use it too): `select` using `user_id = (select auth.uid())`, `insert` with check `user_id = (select auth.uid())`, `delete` using `user_id = (select auth.uid())`. There is no update policy.
- `grant select, insert, delete on public.unlock_dismissals to authenticated`. Nothing is granted to `anon` (the role without a session).
- All three functions (`unlock_recipe_pairs`, `rank_unlock_ingredients`, `list_unlock_dismissals`) are `security invoker`, so RLS applies inside them. No personal data beyond ingredient ids is stored. The analytics events carry no user details (AC-14).

**Configuration required**: none.

**Critical test scenarios**:
- Happy path: hide the top row on web, see "Campari hidden · Undo", reload, and the row is still gone and appears under "Hidden (1)"; Show again brings it back in place, verifies **AC-1**, **AC-2**, **AC-3**, **AC-6**, **AC-7**, **AC-9**.
- Undo: hide then Undo returns the row at its old position and fires `unlock_ingredient_restored` with `source: "undo"`, verifies **AC-4**, **AC-14**.
- Limit: with 25 qualifying ingredients, hiding 3 still lets Show more reach 20 rows, verifies **AC-5**.
- Regression: for the test account, `rank_unlock_ingredients` output (ids, counts, previews, order) is identical before and after the migration when there are no dismissals, verifies **AC-5**.
- Cross device: hide on mobile, signed in; the web ranking leaves it out, verifies **AC-6**.
- All hidden: hide every ranked row; the slim section shows with the "hidden every suggestion" line and the toggle, verifies **AC-10**.
- Independence: add a hidden ingredient through pantry search, then remove it; it stays in the hidden list and out of the ranking, verifies **AC-11**.
- Mocktails: hide an alcoholic and a mocktail visible ingredient, then turn on mocktails mode; only the mocktail visible one is listed, verifies **AC-8**.
- Failure: block the network and hide; the row returns with an inline error, verifies **AC-12**.
- Auth/permission: a user cannot select or delete another user's dismissal (0 rows), and `list_unlock_dismissals` with no session raises `28000`, verifies **AC-15**.
- Strings: the key coverage tests on both apps find every new key in all nine locales, verifies **AC-16**.

## Build plan

Tracer Bullet: one hide on web travels end to end through a real table and the real ranking first, then the slice gets thicker.

1. [x] Thin thread on web: the migration (`unlock_dismissals` with RLS and grants; `unlock_recipe_pairs`; the one line `not exists` change to `rank_unlock_ingredients`; `list_unlock_dismissals`; execute grants on all three functions) plus its rollback file and a `supabase/tests/unlock_dismissals_check.sql` covering RLS and the `28000` guard. You run it in the dashboard SQL editor, then regenerate `database.types.ts`. Then add shared `unlockDismissals.ts` (fetch, dismiss, restore) with tests, and the web hide icon calling a plain mutation that invalidates the ranking, satisfies **AC-1**, **AC-2**, **AC-5**, **AC-6**, **AC-15**.
2. [x] Regression check on the ranking: compare `rank_unlock_ingredients` output for the test account before and after the migration with no dismissals. Also check that, for every ranked ingredient, `unlock_count` equals the count `unlock_recipe_pairs` gives (the two copies agree), satisfies **AC-5**, **AC-8**.
3. [x] Web hide flow: the optimistic update (cancel, remove from every ranking variant, add to every hidden list variant, invalidate on error), the status line union with "hidden · Undo" and its clearing rules, Undo and its error, and the hidden list query under the `["unlockIngredients"]` prefix, satisfies **AC-2**, **AC-3**, **AC-4**, **AC-12**, **AC-13**.
4. [x] Web hidden list: the "Hidden (N)" toggle, entries with counts and Show again, the slim section, and the error and Retry state, satisfies **AC-7**, **AC-8**, **AC-9**, **AC-10**, **AC-12**.
5. [x] Analytics: add `unlockIngredientDismissed` and `unlockIngredientRestored` to `packages/shared/src/analytics.ts` with typed property builders, wired on web, satisfies **AC-14**.
6. [x] Mobile: the same icon, optimistic hide, status line, Undo, hidden list toggle in the `FlatList` footer, slim section, and events, satisfies **AC-1** to **AC-4**, **AC-7** to **AC-10**, **AC-12** to **AC-14**.
7. [x] Strings in all nine locales on both apps, with each app's key coverage test extended, listed for a native speaker check, satisfies **AC-16**.
8. [x] Check that nothing else moved: drink ideas, the starter kit, and recommendations are unchanged with a dismissal present, satisfies **AC-11**.

## Consequences

**Positive**:
- The ranking stops repeating an ingredient the user has ruled out, so its top rows stay useful.
- The new `unlock_recipe_pairs` helper is a first step toward the scope's "Shared matching CTE" item.
- Keying the hidden list under the ranking's prefix means none of the 16 files that refresh the ranking today need to change.
- The dismissed and restored events give the usage data spec 0070's follow up asked for.

**Negative / tradeoffs**:
- The pantry page makes one more query (the hidden list) on every load, even for users who never hide anything. It's small (an indexed lookup on the user's rows), but it's always there.
- The counting rules live in two places until the follow up folds the ranking onto the helper. A rule change made in one place and not the other would make the hidden list's counts disagree with the ranking. Build step 2 checks they agree today; the Follow-up removes the copy.
- With an empty pantry the section never renders, so hidden entries can't be restored until the pantry has an item again (AC-10). Accepted, because nothing can rank then anyway.
- The hidden list's counts run the full unlock computation a second time per page load. That's fine at today's catalog size, but it would be the first thing to merge into a single call if the pantry page gets slow.
- The status line becomes a small union type on both apps instead of a number.

**Neutral**:
- Dismissals are a new kind of per user data. Account deletion removes them through the cascade.
- Signing out drops access to the dismissals of the account just left, as with the pantry.

## Follow-up

- [ ] Fold `rank_unlock_ingredients` onto `unlock_recipe_pairs`, so the counting rules live once, proven by the same before and after output comparison as build step 2. Do this with the "Shared matching CTE" item, or before feature 116 changes the rules.
- [ ] If the "Shared matching CTE" item is picked up, fold `match_recipes_to_pantry` into `unlock_recipe_pairs` or a sibling, so drink ideas share the same rules.
- [ ] Feature 116 (substitute aware matching) changes how `unlock_recipe_pairs` decides "missing"; design it against the helper, not the old inline CTE.
- [ ] Review the dismiss rate per ingredient after launch; a widely dismissed ingredient may point to a catalog or ranking problem.
