# 0024. Recipe rating

**Date**: 2026-09-16
**Status**: In Progress
**Amended**: 2027-01-01, the AC-8 write gate (Build plan step 8)

## Summary

This spec lets a signed in user rate a recipe from 1 to 5 stars on the recipe detail page. Their own ratings then feed back into the existing "You may also like" recommendation engine (spec 0009), so a user who rates recipes highly sees more recipes with similar ingredients. Guests can see a recipe's average rating but cannot rate.

## Requirements

**User stories**:
- As a signed in user, I want to rate a recipe from 1 to 5 stars, so I can record what I liked and get better recommendations.
- As a signed in user, I want to change my rating on a recipe I already rated, so a misclick or a change of mind is not permanent.
- As any user (guest or signed in), I want to see a recipe's average rating and how many people rated it, so I get a quick read on quality before trying it.
- As a signed in user, I want recipes similar to the ones I rated highly to show up more in my recommendations, so the app gets smarter about my taste over time.

**Acceptance criteria**:
- **AC-1**: A signed in user can submit a 1 to 5 star rating for a recipe from its detail page.
- **AC-2**: Submitting a new rating for a recipe the user already rated overwrites the old rating (one rating per user per recipe); there is exactly one row per (user, recipe) pair.
- **AC-3**: A guest (anonymous session) sees the star picker disabled or hidden, with a sign in prompt, and cannot submit a rating; an attempted direct write from a guest session is rejected by the database, not just hidden by the UI.
- **AC-4**: The recipe detail page shows the recipe's average rating and total rating count to every viewer (guest or signed in); when the signed in viewer has rated the recipe, their own rating is highlighted or pre filled in the star picker.
- **AC-5**: A recipe with zero ratings shows a neutral "no ratings yet" state instead of an average of zero or a blank space.
- **AC-6**: `recommend_recipes` includes the requesting signed in user's own 4 and 5 star rated recipes as a weighted ingredient source (5 star weight 1.0, 4 star weight 0.6), alongside the existing pantry (1.0), favorites (0.75), and recently viewed (0.5) signals; a 1, 2, or 3 star rating contributes no weight (neither boosts nor suppresses).
- **AC-7**: Any recipe the requesting user has rated (any score) is excluded from their own scored candidates and from the fallback list, the same way favorited and currently viewed recipes are excluded today.
- **AC-8**: A soft deleted recipe (`deleted_at` set) can never be rated, never appears with a rating UI, and its existing ratings are excluded from any average rating or recommendation scoring.
- **AC-9**: A malformed or out of range score (not an integer 1 to 5) is rejected by the database with a clear constraint violation, never silently clamped or stored.

## Decision

**Chosen option**: Option 1: New `ratings` table, blended into `recommend_recipes` as a weighted signal

Add a `public.ratings` table (`user_id`, `recipe_id`, `score`, `created_at`, `updated_at`) and extend `recommend_recipes` so a 5 star rated recipe's ingredients contribute weight 1.0 and a 4 star rated recipe's ingredients contribute weight 0.6; 1 to 3 star ratings contribute nothing. Rated recipes (any score) are excluded from that user's own candidates, matching how favorites are excluded today.

**Implementation skills**: `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`)

Full context, options considered, and rationale: [rationale.md](rationale.md).

## Feature design

**Data model sketch**:

| Entity | Field | Type | Nullable | Notes |
|---|---|---|---|---|
| `ratings` | `user_id` | uuid | not null | FK `auth.users(id)`, `on delete cascade` |
| `ratings` | `recipe_id` | uuid | not null | FK `public.recipes(id)`, `on delete cascade` (a rating has no meaning once its recipe is gone) |
| `ratings` | `score` | smallint | not null | `check (score between 1 and 5)` |
| `ratings` | `created_at` | timestamptz | not null | `default now()` |
| `ratings` | `updated_at` | timestamptz | not null | `default now()`, bumped by trigger on update |

Primary key: `(user_id, recipe_id)`, matching the `pantry_items`/`favorites` pattern (one row per pair, upsert target for AC-2). Index on `recipe_id` for the average rating read path (matching `favorites_recipe_id_idx`). No new column on `recipes`; average and count are computed on read (Option chosen in the design conversation over a stored, trigger maintained aggregate, since the catalog is still small per spec 0022's own scale note and a computed read avoids trigger drift risk for a first version).

**State transitions**: none beyond upsert (insert or update the one row per user per recipe) and delete on `recipe_id` cascade; no rating specific state machine.

**API surface**:
| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `public.ratings` (direct PostgREST upsert) | POST (upsert, `on conflict (user_id, recipe_id) do update`) | `recipe_id: uuid`, `score: smallint` (1 to 5); `user_id` supplied as `auth.uid()` by the client, never trusted from the request body via RLS `with check` | the upserted row (`user_id`, `recipe_id`, `score`, `updated_at`) | signed in, non anonymous session required | RLS denial for a guest/anonymous session or a mismatched `user_id`; `23514` check constraint violation for an out of range `score` |
| `recipe_rating_summary` (Postgres function via Supabase RPC) | POST (RPC) | `recipe_id: uuid` | `{ average: real \| null, count: int }` | none required (public read, matches `recipes`/`recipe_ingredients` today) | none beyond an unknown `recipe_id` returning `{ average: null, count: 0 }` |
| `recommend_recipes` (existing function, extended) | POST (RPC) | unchanged signature (`recent_recipe_ids`, `current_recipe_id`, `page_limit`, `page_offset`) | unchanged output shape; scoring now also folds in the requesting user's own ratings | session required (unchanged) | unchanged (`28000` for no session) |

**Value sourcing**:
| Action | Value produced / displayed | Source |
|---|---|---|
| Submit a rating | The rating owner | `auth.uid()` inside the RLS policy, never a client supplied `user_id` (same pattern as `pantry_items`/`favorites`) |
| Submit a rating | Whether the session may write at all | `(select auth.jwt() ->> 'is_anonymous') = 'false'`, the same non anonymous gate `bar_members` already uses (spec 0023) |
| Submit or change a rating | Whether the recipe may be rated | `exists (select 1 from public.recipes r where r.id = recipe_id and r.deleted_at is null)` inside the insert and update `with check`, the same gate `comments_insert`/`comments_update` use (AC-8) |
| Show average + count | The average and count values | `recipe_rating_summary(recipe_id)`, computed from `public.ratings` filtered to that `recipe_id`, joined to `public.recipes` to exclude a `deleted_at` recipe's ratings (AC-8) |
| Show average + count | The "no ratings yet" neutral state | Client renders it when `recipe_rating_summary` returns `count = 0` (AC-5); no new column needed |
| Show the user's own rating in the star picker | The pre filled score | A client side fetch of the signed in user's own row from `public.ratings` for `(auth.uid(), recipe_id)`, allowed by the existing owner scoped RLS select policy |
| Score recommendations | Which of the user's rated recipes count, and at what weight | `recommend_recipes`, reading `public.ratings` filtered to `user_id = auth.uid()` and `score >= 4`, weight `1.0` for `score = 5` and `0.6` for `score = 4` (this spec's Decision) |
| Score recommendations | Excluding rated recipes from that user's own candidates | `recommend_recipes`, a `not exists` clause against `public.ratings` for `auth.uid()`, added alongside the existing `favorites` exclusion |

**Key invariants**:
- Exactly one `ratings` row per `(user_id, recipe_id)` pair (primary key enforced), so AC-2's overwrite semantics hold without an explicit delete step.
- `score` is always an integer 1 to 5, enforced by a check constraint, never validated only in application code (AC-9).
- A rating on a since soft deleted recipe never contributes to `recipe_rating_summary`'s average/count or to `recommend_recipes`'s scoring (AC-8); both queries join through `public.recipes` with `deleted_at is null`.
- No `ratings` row can be inserted, or changed, for a soft deleted recipe; RLS refuses the write with `42501` (AC-8). Rows that already exist when a recipe is soft deleted stay in place, hidden from every read path, and count again if the recipe is restored (the catalog import clears `deleted_at`).
- `recommend_recipes` skips soft deleted recipes in every weighted signal (favorites, recent and ratings each join `public.recipes` on `deleted_at is null`), so a recipe that is gone never steers anyone's recommendations.
- Only a non anonymous, signed in session may insert or update a `ratings` row; RLS enforces this at the database layer regardless of what the client UI allows (AC-3).
- `recommend_recipes`'s total order (`score desc, name asc, id asc` when scoring, `name asc, id asc` for the fallback) is unchanged; the new rating signal only changes which candidates score above zero and how they compare, never the tie breaking or pagination shape.

**Security model**:
`ratings` follows the exact RLS shape of `bar_members`'s non anonymous gate combined with `favorites`'s ownership shape: select is open to the row's own `user_id` (`auth.uid() = user_id`) so the client can pre fill the star picker; insert and update both require `auth.uid() = user_id`, `(select auth.jwt() ->> 'is_anonymous') = 'false'`, and a live recipe (`exists` on `public.recipes` with `deleted_at is null`, matching `comments`); delete is not exposed (no requirement to delete a rating, only to overwrite it, per AC-2). `recipe_rating_summary` is `security invoker` but requires no session, matching the existing public read policy on `recipes`. `recommend_recipes` keeps its existing `security invoker`, session required behavior; the new rating read inside it is scoped to `auth.uid()` exactly like the existing pantry and favorites reads, so a client can never see or influence another user's ratings through it.

**Configuration required**: none, no new environment variables or credentials.

**Critical test scenarios**:
- Happy path: a signed in user submits a 5 star rating, sees it reflected in the star picker and in the recipe's average, verifies **AC-1**, **AC-4**
- Overwrite: the same user submits a different score for the same recipe; exactly one row exists afterward with the new score, verifies **AC-2**
- Guest blocked: an anonymous session's direct insert attempt against `ratings` is rejected by RLS, verifies **AC-3**
- Cold start: a recipe with no ratings shows the neutral "no ratings yet" state, not `0.0` or a blank, verifies **AC-5**
- Scoring blend: a user with a 5 star rated recipe sees candidates sharing that recipe's ingredients scored higher than a user with no ratings, all else equal, verifies **AC-6**
- Neutral rating: a user with only 1 to 3 star ratings sees no scoring change from those ratings versus having none at all, verifies **AC-6**
- Self exclusion: a recipe the user rated (any score) never appears in their own recommendations, verifies **AC-7**
- Soft delete: a rating on a since soft deleted recipe is excluded from both the average rating and `recommend_recipes` scoring, verifies **AC-8**
- Deleted recipe blocked: a signed in user's insert, and a change to an existing rating, on a soft deleted recipe are both rejected with `42501`, and the existing row is left untouched, verifies **AC-8**
- Favorites on a deleted recipe: a favorited recipe that gets soft deleted adds no weight to `recommend_recipes`, verifies the favorites invariant above
- Invalid input: an upsert attempt with `score = 0` or `score = 6` is rejected with a constraint violation, verifies **AC-9**

## Build plan

1. Write the `ratings` table migration (table, primary key, check constraint, `recipe_id` index, `updated_at` trigger reusing the project's existing trigger function if one exists, RLS enabled with the select/insert/update policies above) plus regenerate shared TypeScript types, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-9**
2. Write the `recipe_rating_summary` Postgres function (average and count over non deleted recipes, `security invoker`, no session required) migration, satisfies **AC-4**, **AC-5**, **AC-8**
3. Extend `recommend_recipes` (new `create or replace function` migration) to fold in the requesting user's own 4 and 5 star rated recipes at weights 0.6 and 1.0, and to exclude any recipe the user has rated from their own candidates and fallback list, satisfies **AC-6**, **AC-7**, **AC-8**
4. Add a shared `ratings.ts` module in `packages/shared` (pure helpers: score validation, the upsert payload shape) plus a per app `useRecipeRating(recipeId)` hook wrapping the upsert and the summary fetch, satisfies **AC-1**, **AC-2**, **AC-4**
5. Build the star rating UI on the recipe detail page (web and mobile): the average + count display with the neutral zero state, and the interactive picker gated on session (disabled/hidden with a sign in prompt for a guest, pre filled with the user's own rating when signed in and already rated), satisfies **AC-1**, **AC-3**, **AC-4**, **AC-5**
6. Wire the rating mutation to invalidate the existing recommendations query key (spec 0009's pattern, alongside the pantry and favorites mutations), so a new rating updates "You may also like" without a manual refresh
7. Cross platform parity check: confirm both apps share the same query keys, validation, and gating behavior for the rating UI, satisfies **AC-1** through **AC-9**
8. (Amendment, 2027-01-01) One migration, with a rollback: recreate `ratings_insert` and `ratings_update` with the live recipe `exists` clause in `with check`, and `create or replace` `recommend_recipes` adding `join public.recipes ... and deleted_at is null` to the favorites branch (pantry has no recipe, and recent is already filtered through `capped_recent_ids`). Extend the soft delete check script `supabase/tests/recipe_rating_soft_delete_check.sql` with the insert and update refusals and the favorites case, then run the security advisor. No client change: the detail page of a deleted recipe never renders the picker. Satisfies **AC-8**

## Consequences

**Positive**:
- Gives the recommendation engine a genuine explicit taste signal for the first time, on top of three implicit ones, without inventing a new scoring model.
- Reuses three already proven patterns end to end (the `favorites`/`pantry_items` owned row shape, the `bar_members` non anonymous RLS gate, and spec 0009's weighted ingredient union), so the team is not learning anything structurally new.
- The average rating display is useful on its own, independent of the recommendation change, and costs nothing extra to add now that the table exists.

**Negative / tradeoffs**:
- `recommend_recipes` now unions four weighted signal sources instead of three; reasoning about why a specific recipe scored the way it did gets slightly harder (mitigated by keeping `score` in the RPC output, as today).
- Rated recipes (any score, not just low ones) are excluded from the user's own recommendations, which means a 5 star recipe cannot be "recommended back" as a reminder; acceptable for now since the goal is discovery of new recipes, not resurfacing known favorites.
- Ratings of 1 to 3 stars are collected but contribute nothing to scoring yet; if usage shows most ratings cluster at 3 and below, revisit whether a neutral floor still makes sense in Follow-up.

**Neutral**:
- Ratings on a soft deleted recipe are kept, not deleted: they are already invisible, and keeping them means a restored recipe gets its ratings back. Deleting them would need a trigger on `recipes` and lose data for no user benefit.
- The favorites fix in step 8 goes past this spec's own rating signal. It rides along because it is the same function and the same one line join, and a separate spec would cost more than it saves.
- No changes to `recipes`, `pantry_items`, or `favorites`; this is purely additive (`ratings` table) plus one function replace (`recommend_recipes`), which keeps blast radius small and fully revertable by rolling back the migrations.

## Follow-up

- [ ] If rating volume grows large enough that `recipe_rating_summary`'s on read average/count becomes measurably slow, revisit the deferred stored aggregate (columns on `recipes`, maintained by trigger), the way spec 0009 deferred a real popularity signal until usage existed.
- [ ] Once a recipe's own average rating is a meaningful signal (enough ratings to trust it), revisit whether it should factor into `recommend_recipes` globally (a tie breaker or quality floor), not just as each user's personal signal; this spec deliberately scoped that out, mirroring spec 0009's own deferred popularity follow up.
- [ ] Consider whether a 3 star rating should eventually contribute a small positive weight (weaker than 4 stars) once real usage data shows how ratings actually distribute; this spec treats 1 to 3 uniformly as neutral for simplicity at launch.
