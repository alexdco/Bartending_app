# 0072. Party planner

**Date**: 2026-11-30
**Status**: In Progress

## Summary

A party planner lets anyone, guest or signed in, save named plans of 1 to 5 drinks with a guest count. The app then shows one batch sheet (each drink scaled with the existing batch engine) and one merged shopping list, where alcohol rounds up to whole 750 ml bottles. Ticked lines go to the shopping list in one step, with their quantities. It adds two small tables and a few quantity columns on the shopping list. All the maths lives once in `packages/shared` and runs at read time, so nothing derived is stored.

## Requirements

**User stories**:
- As a host (guest or signed in), I want to save a party plan with a guest count and a few drinks, so I can come back to it before the party.
- As a host, I want each drink batched for my crowd, so I can prep pitchers ahead.
- As a host, I want one combined list of what to buy, with spirits in whole bottles, so I shop once and buy enough.
- As a host, I want to send that list to my shopping list with quantities, without adding what I already own unless I choose to.
- As a host on web, I want to print the plan as a clean sheet to keep behind the bar.

**Acceptance criteria**:
- **AC-1**: From the Party plans page (web `/party`, linked in the Pantry / Shopping list nav group; mobile, a stack screen opened from a "Party plans" button in the shopping list screen header), a guest or signed in user can create a plan with a name (1 to 80 characters, required), an optional party date, a guest count (whole number 1 to 200, default 10), drinks per guest (whole number 1 to 10, default 2), and a unit (`oz`/`ml`/`cl`/`l`, default `oz`). Out of range or empty values show an inline error and are not saved.
- **AC-2**: The Party plans page lists every plan the user owns, most recently updated first, with name, date (if set), and drink count, and shows an empty state with a "New plan" action when there are none. The user can edit a plan's header fields and delete a plan after a confirm prompt. Deleting a plan deletes its drinks. Shopping list rows it set keep their quantity, and their plan link is cleared.
- **AC-3**: On a plan, the user can add drinks through a recipe search inside the plan and remove drinks. A plan holds 1 to 5 drinks: when 5 are present the add action is disabled with a message saying the plan is full. Adding a recipe already in the plan is a no op that points to (scrolls to) the existing card.
- **AC-4**: On the recipe page (web and mobile), an "Add to party" action opens a chooser listing the user's plans plus "New plan". Choosing a plan adds the recipe. A plan that already holds this recipe shows as added. A full plan shows as disabled. "New plan" creates a plan with a default localized name and the AC-1 defaults, adds the recipe, and offers a link to open it.
- **AC-5**: The plan's total planned servings is guest count × drinks per guest. Each drink without a servings override gets an even share of that total across the plan's counting drinks (AC-12, AC-13; a drink with an override still takes a slot), in the order the drinks were added, with any remainder going one each to the earliest drinks. The user can set a per drink servings override (whole number 1 to 500), which is kept until cleared, and clearing it returns that drink to its even share. Setting one drink's override does not change the other drinks. The plan header shows the planned total and the actual sum of servings across counting drinks.
- **AC-6**: Each drink card shows its servings, its dilution control (starting at the recipe method's default per spec 0054, changeable to none/15/20/25/custom 0 to 50 and saved), and its batch, computed by `computeBatch` with that serving count, scope `everything`, the plan unit, the default part size, and the current locale: every batched line (including counted lines, ranges, and unscaled lines exactly as the recipe page's batch panel shows them), the water line, and the total volume.
- **AC-7**: A drink whose serving count is 0 shows "No servings, raise the guest count or drinks per guest". A drink whose serving count is over 500 shows "Over 500 servings, add a drink or lower the guest count". Either drink is left out of the merged list, and with any over 500 drink present the send action is disabled. Nothing is silently clamped.
- **AC-8**: Below the drink cards, the merged shopping list has one line per ingredient across all counting drinks, merged by ingredient id. It leaves out staple ingredients (`isStaple`, for example ice and water) and the dilution water line, and each line names the drinks that use it. For volume: ranges count at their high end. `spirit`, `liqueur`, and `wine_beer` lines show whole 750 ml bottles (the total rounded up) plus the total amount. `citrus`, `other`, and unclassified (null category) lines show the total amount in the plan unit, with no bottle rounding. A batch line that carries a count (dash, splash, drop, each) contributes only to the count, never to the volume or bottles. Counts of the same ingredient and counted unit sum into one count (for example "120 dashes", "18"); each drink's count is already rounded, so the sum is a sum of rounded counts. An ingredient whose lines are only unscaled shows "as needed". An ingredient with a volume or count in one drink and an unscaled line in another shows its total plus "+ as needed". An ingredient that has a volume in one drink and a count in another shows both. An ingredient appearing twice in one recipe sums within that drink, and each drink name is listed once. Bottle sizes always show in ml ("750 ml"), whatever the plan unit.
- **AC-9**: A merged line whose ingredient is in the user's pantry carries an "In your pantry" tag and starts unticked. Every other line starts ticked. The user can tick and untick any line. Tick state is screen state only, keyed by ingredient id: a user's tick survives quantity changes, and only an ingredient newly appearing on the list gets the default tick.
- **AC-10**: "Add to shopping list" sends every ticked line in one atomic action. A line not yet on the list is added. A line already on the list has its quantity replaced by the plan's (never summed) and its plan link set to this plan. "As needed" lines are sent with no quantity. On success a notice names how many items were sent. On failure nothing changes, an inline error shows, and sending again is safe (the same plan state gives the same list).
- **AC-11**: The shopping list (web and mobile) shows a sent row's quantity, formatted for the current locale: bottle lines as the bottle count with size (for example "2 × 750 ml"), volume lines in the unit they were sent in, and counts with their counted unit word. It also shows a "for <plan name>" label linking to the plan while that plan exists. Rows with no quantity (added by hand, or "as needed") look exactly as they do today, and buying a row behaves exactly as today (spec 0031 AC-4).
- **AC-12**: In mocktails only mode (spec 0063), the in-plan search and the recipe page "Add to party" action only offer mocktail safe recipes. A drink already in the plan that is not mocktail safe shows the mode's hidden notice instead of its batch and is left out of the even split, the merged list, and the send.
- **AC-13**: A drink whose recipe can no longer be read (detail returns nothing, for example a moderated user submitted recipe) shows "This drink is no longer available" with a Remove action, and is left out of the even split, the merged list, and the send. A hard deleted recipe disappears from every plan (cascade), and the plan keeps working.
- **AC-14**: Every plan edit (header fields, add or remove a drink, servings override, dilution) saves automatically with an optimistic update. Number and text fields save on blur or after a short pause. On failure the change rolls back with an inline error and the rest of the screen keeps working. Every change is reflected in every other open view of that plan, the plans list, and the shopping list in the same session, with no manual refresh.
- **AC-15**: Plans are private: no client can read or write another user's `party_plans` or `party_plan_drinks` rows, and no client can set a shopping list row's plan link to a plan it does not own. A guest's plans stay with the account when the guest signs up (same user id, spec 0008). Signing into a different existing account leaves them behind, matching spec 0008's existing rule for pantry.
- **AC-16**: The database rejects a 51st plan for one user and a 6th drink in one plan, and enforces every field range in AC-1, AC-5, and AC-6, so a tampered client cannot bypass the limits. The app shows the 50 plan limit as an inline message.
- **AC-17**: On web, a Print action prints the plan as a clean sheet: header, drink cards with their batches, and the merged list, with no nav, controls, checkboxes, or buttons (same `print:hidden` approach as spec 0071).
- **AC-18**: The app sends `party_plan_created`, `party_plan_drink_added` (with `source`: `recipe_page` or `plan_search`), `party_list_sent` (with `line_count`), and `party_plan_printed` through the shared `analytics.ts` builders, with no free text or plan names in any property.
- **AC-19**: Every new user facing string exists in all nine locales (`en`, `es`, `pt`, `fr`, `ru`, `hi`, `ja`, `ko`, `zh`) on web and mobile, and every number and amount uses the locale aware formatting from spec 0055. The `/party` pages are marked `noindex` and are not in the sitemap.

## Decision

**Chosen option**: Option 1: Two owner scoped tables, quantity columns on the shopping list, all merging computed in `packages/shared`

Plans and their drinks are stored as `party_plans` and `party_plan_drinks` with the same RLS model as the pantry. The batch sheet and merged list are computed at read time by new pure functions in `packages/shared/src/partyPlan.ts`, built on `computeBatch`. One new Postgres function, `send_party_list`, writes the ticked lines into `shopping_list_items` atomically, using its new nullable quantity columns.

**Implementation skills**: `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`) · `vitest` (`antfu/skills`, `.agents/skills/vitest/`) · `posthog-instrumentation` (`posthog/posthog-for-claude`, `.agents/skills/posthog-instrumentation/`) · `nextjs-app-router-patterns` (`wshobson/agents`, `.agents/skills/nextjs-app-router-patterns/`) · `react-native-best-practices` (`callstackincubator/agent-skills`, `.agents/skills/react-native-best-practices/`)

**Settled during design (pick, why, runner up)**:
- **Overrides don't rebalance** (AC-5): each non overridden drink keeps its share of the whole total, and the header shows planned vs actual. Predictable, with no field moving under the user. Runner up: split the remainder among non overridden drinks, which makes one edit change other cards and can go negative.
- **Ranges shop at the high end** (AC-8): buying short is the expensive mistake at a party. Runner up: the low end, matching the batch total's first number.
- **Unclassified category is volume, not bottles** (AC-8): never guess a bottle for an unknown ingredient. Runner up: treat null as alcohol, like `isAlcoholicCategory` does. That fails closed for the age posture, but the result here is a shopping quantity, not a gate.
- **Plan data loads through `fetch_recipe_detail` per drink** with TanStack Query `useQueries`, sharing the recipe page cache. Runner up: a new `fetch_party_plan` RPC (one round trip, but it duplicates the detail shape and translation).
- **`send_party_list` is `security invoker`**, with a new owner scoped UPDATE policy on `shopping_list_items` (`USING` and `WITH CHECK` on `auth.uid()`), so RLS still guards every row. Runner up: `security definer` with hand written ownership checks (more power than it needs).
- **Ownership of `party_plan_id` is checked in the shopping list insert and update policies** (null, or a plan the caller owns), because a foreign key alone proves the plan exists, not that it is yours.
- **Limits are enforced by `before insert` triggers** (50 plans per user, 5 drinks per plan) plus check constraints for ranges. Runner up: checking in the client only (bypassable).
- **Concurrent edits from two devices**: last write wins per field. There is no collaborative editing (plans are single owner), so conflicts are rare and harmless.
- **Shopping list volume needs a display unit**: `amount_unit` (the plan's batch unit at send time) is stored with `amount_ml`, so AC-11 can format volume without the plan, which may be deleted later. This is one column added to the confirmed model.
- **Analytics** goes through the existing `packages/shared/src/analytics.ts` builder pattern, with no plan names or free text.

## Feature design

**Data model sketch**:

| Entity | Primary key | Fields | Foreign keys | Cardinality |
|---|---|---|---|---|
| `party_plans` (new) | `id` uuid, default `gen_random_uuid()` | `name` text not null, check length 1 to 80 after trim · `party_date` date null · `guest_count` int not null default 10, check 1 to 200 · `drinks_per_guest` int not null default 2, check 1 to 10 · `unit` text not null default `'oz'`, check in (`oz`,`ml`,`cl`,`l`) · `created_at` timestamptz not null default now() · `updated_at` timestamptz not null default now(), bumped by trigger on update and on any child drink change | `user_id` uuid not null → `auth.users` (on delete cascade) | user 1:N plans, at most 50 (trigger) |
| `party_plan_drinks` (new) | (`plan_id`, `recipe_id`) | `servings_override` int null, check 1 to 500 · `dilution_level` text null, check in (`none`,`15`,`20`,`25`,`custom`), null means the method default · `custom_dilution_percent` numeric null, check 0 to 50, not null exactly when `dilution_level = 'custom'` · `created_at` timestamptz not null default now() (drink order is `created_at, recipe_id`; no position column) | `plan_id` → `party_plans` (cascade) · `recipe_id` → `recipes` (cascade) | plan 1:N drinks, at most 5 (trigger); index on `recipe_id` |
| `shopping_list_items` (altered) | (`user_id`, `ingredient_id`), unchanged | adds `amount_ml` numeric null, check > 0 · `amount_unit` text null, check in batch units, not null exactly when `amount_ml` is not null · `bottle_ml` int null, check > 0, set only together with `amount_ml` · `count` numeric null, check > 0 · `count_unit` text null, check in (`dash`,`splash`,`drop`,`each`) (`COUNTED_UNITS`), not null exactly when `count` is not null | adds `party_plan_id` uuid null → `party_plans` (on delete set null), indexed | unchanged; existing rows get all nulls |

Derived and never stored: the even split, each drink's batch, the merged lines, bottle counts, pantry tags, and tick state.

**State transitions**: none. A plan exists or is deleted. A drink is in a plan or not. A drink's display state (`ok`, `zero_servings`, `over_cap`, `unavailable`, `mocktail_hidden`) is computed at read time (AC-7, AC-12, AC-13).

**API surface**:

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| List plans: `party_plans` select with embedded `party_plan_drinks(recipe_id)`, order `updated_at desc` | SELECT | `auth.uid()` via RLS | `{ id, name, partyDate, recipeIds, updatedAt }[]`; drink count = `recipeIds.length` (includes hidden or unavailable drinks); `recipeIds` drives the recipe page chooser's added and full states (at most 50 plans, so no pagination needed) | anonymous or signed in session | empty list is not an error |
| Get plan: `party_plans` by id with its `party_plan_drinks` ordered by `created_at, recipe_id` | SELECT | `id: uuid` | plan header plus `{ recipeId, createdAt, servingsOverride, dilutionLevel, customDilutionPercent }[]` | session, owner via RLS | 0 rows means not found (another user's plan looks the same) |
| Create plan | INSERT `party_plans` | `name` (req), `party_date`, `guest_count`, `drinks_per_guest`, `unit` (opt, defaults) | the row | session | `23514` check violation, `P0001` plan limit (trigger), network |
| Update plan header | UPDATE `party_plans` | `id`, any header field | the row | session, owner | `23514`, 0 rows (gone) |
| Delete plan | DELETE `party_plans` | `id` | rows affected | session, owner | 0 rows is a no op |
| Add drink | INSERT `party_plan_drinks`, `on conflict (plan_id, recipe_id) do nothing` | `plan_id`, `recipe_id` | the row, or none if already present | session, owner of the plan (RLS `exists`) | `P0001` drink limit (trigger), `23503` unknown recipe |
| Update drink | UPDATE `party_plan_drinks` | `plan_id`, `recipe_id`, `servings_override` (nullable), `dilution_level`, `custom_dilution_percent` | the row | session, owner | `23514` |
| Remove drink | DELETE `party_plan_drinks` | `plan_id`, `recipe_id` | rows affected | session, owner | 0 rows is a no op |
| Drink recipe data | existing `fetch_recipe_detail` per recipe, through `useQueries` | `recipe_id`, locale | `RecipeDetail` (ingredients with parsed amounts, `category`, `isStaple`, `method`, `mocktailSafe`) or null | public read, unchanged | null means unavailable (AC-13) |
| In plan recipe search | existing recipe search with the mocktails only flag | query, locale, `mocktails_only` | recipe results | unchanged | unchanged |
| `send_party_list(p_plan_id uuid, p_items jsonb)` (new, `security invoker`) | RPC | `p_plan_id` (req, must be the caller's), `p_items`: array of 1 to 100 `{ ingredient_id, amount_ml, amount_unit, bottle_ml, count, count_unit }` (quantity fields nullable) | number of rows written (= array length) | session | `P0002` plan not found or not owned, `22023` invalid items (see below), `23503` unknown ingredient; the whole call rolls back on any error |
| Shopping list read: `fetch_shopping_list_items(p_locale text, p_mocktails_only boolean)` (current signature, from `20261119150000_mocktails_only_lists.sql`) | RPC | locale, mocktails flag | adds `amount_ml`, `amount_unit`, `bottle_ml`, `count`, `count_unit`, `party_plan_id`, `party_plan_name` (left join on `party_plans`) | unchanged | unchanged |

`send_party_list` details:
- Validation raises `22023` when: the array is empty or over 100 items; any `ingredient_id` repeats in the array (one upsert statement cannot touch the same row twice); `amount_ml` and `amount_unit` are not both set or both null; `bottle_ml` is set without `amount_ml`; `count` and `count_unit` are not both set or both null; or any amount, count, or bottle size is 0 or below. The items are read with `jsonb_to_recordset` and typed columns.
- Write: `insert ... on conflict (user_id, ingredient_id) do update set` every quantity column and `party_plan_id` from `excluded` (replace, never sum, never `coalesce`), so re-sending an "as needed" line clears an old quantity. `user_id = (select auth.uid())` inside the function.

`fetch_shopping_list_items` return shape changes, so the migration must `drop function` and `create` it again, keeping its current grants, its `order by created_at, ingredient_id`, its mocktail filter, and its `resolve_locale` name handling. Follow the repo convention of a matching file in `supabase/rollbacks/` and a checks file. The whole migration is one `begin; ... commit;` script, run by hand in the dashboard SQL editor. Shared client: `packages/shared/src/partyPlans.ts` (data access) and `packages/shared/src/partyPlan.ts` (pure maths: `splitServings`, `planDrinkBatches`, `mergePartyList`, `BOTTLE_ML_BY_CATEGORY`, `toSendItems`).

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Create plan | `user_id` | `auth.uid()` from the session bootstrapped by `ensureAnonymousSession` (spec 0005), never sent by the client |
| Create plan | default name for "New plan" from the recipe page | localized message key (for example "My party"), all nine locales |
| Create plan | default `unit` | column default `oz`, matching the recipe page's starting unit (spec 0021 AC-4) |
| Add drink | drink order | `created_at` default at insert, ties broken by `recipe_id` |
| Even split | total planned servings | `guest_count × drinks_per_guest` from `party_plans` |
| Even split | which drinks count | drinks whose `RecipeDetail` loaded, and that are mocktail safe when the mode is on (mode from the existing preferences / mocktails mode hook, spec 0063) |
| Even split | each drink's servings | `servings_override` if set, else `splitServings(total, countingDrinkCount)[index]` (floor share, remainder one each to the earliest added counting drinks; overridden drinks still take a slot) |
| Drink batch | dilution | `dilution_level`/`custom_dilution_percent` if set, else `defaultDilutionFor(recipe.method)` (spec 0054) |
| Drink batch | batch lines, water line, total | `computeBatch(recipe.ingredients, { servings, scope: "everything", unit: plan.unit, dilutionLevel, customDilutionPercent, partSize, locale })` |
| Drink batch | part size | when `hasPartIngredient(recipe.ingredients)`: `{ value: DEFAULT_PART_SIZE[u], unit: u }` with `u = partSizeUnitFor(plan.unit)` (oz stays oz; ml, cl, and l use ml), the same helper the recipe page's batch panel uses; else null |
| Merged line | volume needed | sum over included drinks of `BatchLine.amountMlMax ?? amountMl` for lines with that ingredient id and `count === null` (high end of ranges; lines carrying a count never add volume); water line excluded |
| Merged line | bottle size and count | `BOTTLE_ML_BY_CATEGORY[category]` (`spirit`, `liqueur`, `wine_beer`: 750; others absent) from `RecipeIngredientDetail.category`; count = `ceil(amountMl / bottleMl - 1e-6)`, so float noise (750.0000001) never adds a bottle |
| Merged line | count and unit | sum of `BatchLine.count.maxValue ?? count.value` (already rounded per drink) per ingredient id and `count.unit` |
| Merged line | "as needed" / "+ as needed" | all of that ingredient's lines are `unscaled` → "as needed"; some are → total plus "+ as needed" |
| Merged line | ingredient name | the first contributing `BatchLine.name` (the localized ingredient name) |
| Merged line | drink names | `RecipeDetail.name` (localized) of each contributing drink, listed once each in drink order |
| Merged line | tick state | a map keyed by ingredient id; ids already in it keep their tick; new ids start ticked unless in the pantry |
| Merged line | excluded staples | `RecipeIngredientDetail.isStaple` |
| Merged line | "In your pantry" tag and initial tick | membership in the existing `usePantry()` ingredient id set |
| Send | which lines | the screen's tick state at the moment of sending |
| Send | quantity columns | from the merged line: `amount_ml` (unrounded need), `amount_unit` = plan unit, `bottle_ml` (bottle lines only), `count`, `count_unit`; all null for "as needed" |
| Shopping list row | formatted quantity | bottle rows: `ceil(amount_ml / bottle_ml - 1e-6)` × `bottle_ml` ml (always ml); volume rows: `formatBatchAmount(amount_ml, amount_unit, locale)`; counts: count with the plural word from the message catalog (spec 0054 pattern) |
| Shopping list row | "for <plan name>" | join `party_plan_id` → `party_plans.name` in `fetch_shopping_list_items`; hidden when null |
| Plans list | drink count | `recipeIds.length` from the list query |
| Recipe page chooser | added / full state per plan | `recipeIds` includes this recipe → added; `recipeIds.length === 5` → full |
| Plans list | order by recently updated | `party_plans.updated_at`, bumped by a `before update` trigger on the plan and by an `after insert or update or delete` trigger on `party_plan_drinks` that touches the parent (skipping silently when the parent is already gone during a cascade delete) |
| Analytics | `source`, `line_count` | entry point of the add action; number of items in `p_items` |
| Analytics | `party_plan_printed` | fired from the Print button, and from the window `beforeprint` event for browser print shortcuts, once per print |

**Key invariants**:
- At most 50 plans per user and 5 drinks per plan, enforced by `before insert` triggers that serialize concurrent inserts: the drink trigger locks the parent plan row (`select ... for update`) before counting, and the plan trigger takes `pg_advisory_xact_lock(hashtext(user_id::text))` before counting. `(plan_id, recipe_id)` is unique.
- Autosave writes one mutation per field, serialized per plan (TanStack Query mutation `scope` id = plan id), with a 500 ms pause for typed fields and an immediate write on blur. Optimistic updates invalidate the query keys `["party-plans"]`, `["party-plan", id]`, and `["shopping-list"]` after a send. Sync is within one session only; no Realtime.
- No derived quantity is ever stored except the snapshot written to `shopping_list_items` by an explicit send.
- `send_party_list` is all or nothing, and the same input sent twice leaves the same rows (replace, not add).
- Batch maths never forks: every per drink batch goes through `computeBatch`. `partyPlan.ts` only sums, rounds bottles, and merges. Rounding happens once, at display, from unrounded ml (spec 0035 invariant).
- A drink that is unavailable, mocktail hidden, at 0 servings, or over 500 contributes nothing to the merged list or the send.
- A shopping list row's `party_plan_id` always points to a plan its own user owns, or is null.
- Existing shopping list behavior (add, remove, buy, rows with no quantity) is unchanged.

**Security model**:
- `party_plans`: RLS on, `to authenticated` (anonymous sessions included, as for the pantry). SELECT, INSERT, UPDATE, and DELETE all require `(select auth.uid()) = user_id`; UPDATE uses both `USING` and `WITH CHECK`.
- `party_plan_drinks`: all four policies require `exists (select 1 from party_plans p where p.id = plan_id and p.user_id = (select auth.uid()))`; UPDATE uses both clauses.
- `shopping_list_items`: new UPDATE policy (`USING` and `WITH CHECK` on `auth.uid() = user_id`). The INSERT and UPDATE `WITH CHECK` also require `party_plan_id is null or exists (owned plan)`.
- `send_party_list`: `security invoker`, `set search_path = ''`, `execute` granted to `authenticated` only. It raises `P0002` unless `p_plan_id` belongs to `auth.uid()`.
- No PII beyond a free text plan name, which stays owner private and is never sent to analytics. No new secrets. Account deletion and the idle anonymous cleanup (spec 0017) remove plans through the `auth.users` cascade.

**Configuration required**: none. No new env vars, secrets, or services.

**Critical test scenarios**:
- Happy path: create a plan for 20 guests × 3 drinks with a Negroni, a Daiquiri, and a Margarita. Each gets 20 servings. The merged list shows gin, Campari, and sweet vermouth in whole 750 ml bottles and lime juice as a volume, and sending writes rows with quantities that the shopping list shows, verifies **AC-1**, **AC-5**, **AC-6**, **AC-8**, **AC-10**, **AC-11**
- Split maths: 61 servings over 3 drinks gives 21, 20, 20. An override of 40 on the second leaves 21 and 20 on the others with planned 61 and actual 81. 1 guest × 1 drink over 3 drinks gives 1, 0, 0, with the 0 drinks showing the no servings message, verifies **AC-5**, **AC-7**
- Merge: two drinks with the same ingredient id sum into one line naming both. A `2-3 oz` range uses 3 oz. Dashes sum as a count and add no ml or bottles (a dash of absinthe never makes a bottle). A garnish only line shows "as needed". Volume in one drink plus unscaled in another shows "+ as needed". 3 × 250 ml of gin is exactly 1 bottle. Ice is absent, verifies **AC-8**
- Ticks: untick a line, change the guest count, and the line stays unticked, verifies **AC-9**
- Concurrency: two simultaneous 5th and 6th drink inserts leave exactly 5 drinks, verifies **AC-16**
- Send validation: a duplicate `ingredient_id` in `p_items`, an empty array, or `count` without `count_unit` returns `22023` and writes nothing, verifies **AC-10**
- Over cap: 200 × 10 on one drink shows the over 500 error, leaves it out of the list, and disables send, verifies **AC-7**
- Pantry: a gin in the pantry starts unticked with its tag, and sending leaves it off the list, verifies **AC-9**, **AC-10**
- Re-send: sending twice yields identical rows. Editing guests then sending replaces the quantity. A hand added row gains a quantity and plan link, verifies **AC-10**
- Failure: a send whose RPC fails leaves the shopping list unchanged and shows the error. A failed autosave rolls back, verifies **AC-10**, **AC-14**
- Limits: a 6th drink insert and a 51st plan insert straight against PostgREST are rejected. `guest_count = 0` is rejected, verifies **AC-16**
- Auth/permission: user B cannot select, update, or delete user A's plan or drinks (0 rows), cannot call `send_party_list` with A's plan (`P0002`), and cannot insert a shopping list row pointing at A's plan (RLS violation), verifies **AC-15**
- Lost recipe: a drink whose detail returns null shows the unavailable card and the split recomputes over the rest. Deleting the recipe removes the drink row, verifies **AC-13**
- Mocktails mode: with the mode on, search offers only mocktail safe recipes and an existing alcoholic drink shows the hidden notice and is excluded, verifies **AC-12**
- Plan deletion: deleting a plan that sent rows keeps the rows with quantities and removes the "for" label, verifies **AC-2**, **AC-11**

## Build plan

Tracer Bullet: the first slice is one thin, real thread from database to screen on web (create a plan, add a drink, see its batch, send one line). Later slices thicken the maths, the second platform, and the edges.

1. Thread, schema and shared core: one `begin`/`commit` migration (run by hand in the dashboard) with `party_plans`, `party_plan_drinks` (constraints, locking limit triggers, `updated_at` triggers, RLS), the `shopping_list_items` quantity columns plus the UPDATE policy and plan ownership checks, `send_party_list` with its validation, and `fetch_shopping_list_items` dropped and recreated with the new shape, plus its rollback and checks files. Regenerate `database.types.ts` and update both apps' shopping list hooks for the new shape. Add `partyPlans.ts` data access and `partyPlan.ts` with `splitServings` and a first `mergePartyList` (volume and bottles), with vitest tests, satisfies **AC-1**, **AC-5**, **AC-8**, **AC-10**, **AC-15**, **AC-16**
2. Thread, web screens: `/party` list and `/party/[id]` plan pages (`apps/web/src/party/`, `noindex`), nav link in the Pantry / Shopping list group, create and edit header with autosave, in plan recipe search, drink cards running `computeBatch` through `useQueries` on `fetch_recipe_detail`, the merged list with ticks and pantry tags, and the send action. `en` strings first, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-6**, **AC-9**, **AC-10**, **AC-14**, **AC-19**
3. Shopping list shows quantities on web: formatted quantity and the "for <plan name>" link, satisfies **AC-11**
4. Thicken the maths: counted line sums, "as needed", ranges at the high end, staples and water excluded, unclassified as volume, the per drink overrides and dilution saved, the 0 and over 500 states with the send block, and the full test matrix in `partyPlan.test.ts`, satisfies **AC-5**, **AC-6**, **AC-7**, **AC-8**
5. Recipe page "Add to party" chooser on web (existing plans, added and full states, "New plan" with the default name), satisfies **AC-4**
6. Edges: unavailable recipe card, mocktails only mode filtering and hidden card, plan limit message, delete with confirm, satisfies **AC-2**, **AC-12**, **AC-13**, **AC-16**
7. Web print styles for the plan page (the Print button stays disabled until every drink's detail has loaded), satisfies **AC-17**
8. Mobile: "Party plans" button in the shopping list header, plans list (`party/index`) and plan (`party/[id]`) stack screens, the "Add to party" chooser on the recipe screen, and shopping list quantities, all reusing the shared hooks and maths, satisfies **AC-1** to **AC-14**
9. Analytics builders in `analytics.ts` and call sites on web and mobile, satisfies **AC-18**
10. Strings in all nine locales on web and mobile, with plural forms for counts, and locale formatting checks, satisfies **AC-19**
11. RLS and limit tests in `supabase/tests/` (cross user denial, plan ownership on shopping list rows, triggers), satisfies **AC-15**, **AC-16**

## Consequences

**Positive**:
- One batch engine. The planner gets every past batch fix (counted lines, ranges, method dilution) for free.
- The shopping list gains quantities that any future feature (home bar starter kit, row 99) can reuse.
- Guests get the full feature, and it carries over on sign up with no migration.

**Negative / tradeoffs**:
- Category level bottle sizes are coarse. Beer rounds to 750 ml, and 375 ml or 1 l bottles are ignored. The "total amount" shown beside the bottle count lets users judge.
- Up to 5 parallel detail requests per plan open. That's fine at this size, but slower than one RPC on a poor connection.
- The shopping list quantity is a snapshot. Editing the plan after sending does not update the list until the user sends again.
- `shopping_list_items` gains its first UPDATE policy, so the table now allows in place updates where it allowed none before.
- Mobile has no print path.

**Neutral**:
- One migration touches an existing table (additive, nullable columns only).
- `fetch_shopping_list_items` changes its return shape, so both apps' shopping list hooks update together.

## Follow-up

- [ ] Plan sharing with a co-host by link, after named collections (row 96) settles a link sharing pattern.
- [ ] Per ingredient bottle sizes (a nullable `bottle_size_ml` on `ingredients` with the category fallback) if users report wrong bottle counts.
- [ ] Citrus as an estimated fruit count ("about 24 limes"), declined for now. It needs a juice per fruit table.
- [ ] Mobile print or a share as image of the sheet.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).
