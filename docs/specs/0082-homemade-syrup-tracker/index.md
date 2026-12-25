# 0082. Homemade syrup tracker

**Date**: 2026-12-04
**Status**: In Progress

## Summary

Homemade syrups spoil, and the app once told people simple syrup keeps forever. This feature lets you mark a syrup in your pantry as homemade, record the day you made it, and see how old it is. Each row shows Fresh, Use soon, or Past safe window, and a banner at the top of the pantry names anything past its window, with one tap to log a fresh batch or remove it. Building it takes one new column on `ingredients`, one small owner only table, an extended pantry read, a pure age function in `packages/shared`, pantry UI on both apps, and a small admin control. There is no push, no email, and no change to drink matching.

## Requirements

**User stories**:
- As a home bartender who makes syrups, I want to log the day I made a batch so I don't have to remember it.
- As that bartender, I want a clear warning when a syrup is past its safe window, and a heads up shortly before, so I don't serve spoiled syrup.
- As that bartender, I want one tap to log a fresh batch or toss the old one, right where the warning is.
- As someone who buys grenadine at the store, I want no false alarms on bottles I didn't make.
- As the catalog owner, I want to choose which ingredients count as trackable syrups, and I want the windows to rest on sources I can check.

**Acceptance criteria**:

- **AC-1 (trackable rows)**: On the pantry (web `apps/web/src/pantry/pantry-page-client.tsx`, mobile `apps/mobile/src/app/pantry.tsx`), a row whose ingredient has a non null `syrup_kind` and no batch shows a quiet "Made it? Add date" link. A row whose ingredient has a null `syrup_kind` looks exactly as it does today. Nothing changes in the add flow.
- **AC-2 (editor)**: The link opens a small editor (a popover or sheet). It has a date made field defaulting to the device's local today, and for kind `simple` only, a type choice of "1:1" (default) or "Rich 2:1". Save writes the batch. A date after local today, or more than 365 days before it, is rejected inline with a message, and Save stays disabled until the date is valid.
- **AC-3 (age display)**: A tracked row shows its age ("Made today", "Made yesterday", "Made N days ago", using the plural forms helper), a state label (Fresh, Use soon, Past safe window), and the window ("keeps about W days"). The state is shown as text and an icon, never by color alone.
- **AC-4 (freshness math)**: The windows are `simple`/`standard` 30, `simple`/`rich` 180, `grenadine` 7, `honey` 30, `orgeat` 14, `flavored` 7 days (the last three may only change as AC-14 allows). With `ageDays = localToday − madeOn` (whole calendar days) and `daysLeft = windowDays − ageDays`: the state is **Past safe window** when `daysLeft ≤ 0`, **Use soon** when `1 ≤ daysLeft ≤ max(1, ceil(windowDays × 0.2))`, and **Fresh** otherwise. One pure function in `packages/shared` computes this for both apps.
- **AC-5 (banner)**: When at least one tracked syrup in the fetched pantry list is past its window, a banner at the top of the pantry names each one, for example "Grenadine is past its safe window (made 9 days ago, keeps about 7)", with two actions per syrup: "Made a fresh batch" and "Remove". Entries are ordered most overdue first (lowest `daysLeft`, then name). The day counts use plural forms keys in every locale, and long names wrap rather than truncate. Use soon syrups appear on their rows only, not in the banner. With nothing past its window, the banner does not render.
- **AC-6 (fresh batch)**: "Made a fresh batch" sets `made_on` to local today and keeps the variant. The row turns Fresh and the syrup leaves the banner. The update is optimistic and rolls back with an inline error if the write fails.
- **AC-7 (remove)**: "Remove" in the banner removes the pantry item through the existing remove path. Its batch goes with it (database cascade). The update is optimistic with rollback, the same as the existing pantry remove.
- **AC-8 (edit and untrack)**: Tapping a tracked row's age opens the same editor, prefilled. The user can change the date and the type (simple only) and save, or choose "Not homemade", which deletes the batch so the row returns to the AC-1 state.
- **AC-9 (matching unchanged)**: A syrup past its window still counts as owned in recipe matching, drink ideas, recommendations, the shopping list, and every other pantry consumer. No existing RPC except `fetch_pantry_items` changes.
- **AC-10 (server rules)**: The database rejects, whatever the client: a batch for an ingredient not in the caller's pantry (FK), a batch whose ingredient has a null `syrup_kind`, variant `rich` on any kind except `simple`, a `made_on` after `current_date + 1` (one day of slack for time zones ahead of UTC), and a `made_on` before `current_date − 366`. The shared write functions return explicit `Result` errors (`not_in_pantry`, `not_a_syrup`, `invalid_variant`, `invalid_date`, `unknown`) and never throw for these.
- **AC-11 (data lifecycle)**: Removing a pantry item deletes its batch. Deleting an account deletes its batches. A guest who signs up keeps their batches, because sign up upgrades the anonymous user in place with the same id.
- **AC-12 (admin)**: The web admin ingredient editor (`apps/web/src/admin/admin-ingredient-list.tsx`) shows a "Syrup kind" select (None, Simple, Grenadine, Honey, Orgeat, Flavored) on each row and saves through `admin_set_ingredient_syrup_kind`. A non admin caller gets an error and nothing changes.
- **AC-13 (seed)**: `/develop` drafts `docs/specs/0082-homemade-syrup-tracker/syrup-kind-proposals.json` (ingredient name → kind) from the live catalog. The engineer reviews it before anything is applied. A seed migration then tags exactly the approved rows by `normalized_name`. Junk measure rows ("Simple Syrup (a Dash, Estimated)") and branded store bought products are left untagged unless the engineer approves them.
- **AC-14 (sourced windows)**: Before the feature ships, the `honey`, `orgeat`, and `flavored` windows each cite a reputable source in `rationale.md` (under *Window sources*) and in a comment beside `SYRUP_KINDS`. A source may support a shorter window than proposed. A longer one needs the engineer's sign off. `simple` (30 and 180) and `grenadine` (7) match the fact checked Learn article.
- **AC-15 (mocktails only mode)**: The tracker works the same in mocktails only mode. The banner is built from the same fetched list as the rows, so it never names a syrup the list hides.
- **AC-16 (analytics)**: PostHog events, all with a `platform` property: `homemade_batch_saved` {`kind`, `variant`, `action`: `set` | `edit` | `fresh_batch`, `surface`: `row` | `banner`}, `homemade_batch_untracked` {`kind`}, `syrup_window_warning_shown` {`past_count`, `soon_count`} once per pantry screen mount, on the first successful load where either is above zero (a ref guards it, so later refetches after mutations don't fire it again), and `syrup_removed_from_warning` {`kind`}. No ingredient names or dates are sent.
- **AC-17 (locales and accessibility)**: Every new string exists in every supported locale. Editor controls have labels, banner actions name their syrup for screen readers ("Remove Grenadine"), and everything works by keyboard on web.
- **AC-18 (kind cleared later)**: If an admin clears an ingredient's `syrup_kind`, `fetch_pantry_items` returns that row with null syrup data, so the row shows nothing new. The stored batch is ignored, not deleted, and returns if the kind is set again.

## Decision

**Chosen option**: Option 2: Curated syrup kinds with an opt in batch table.

Trackable syrups are chosen by an admin through a new `ingredients.syrup_kind` column, whose windows live in one `SYRUP_KINDS` constant in `packages/shared`. A user opts each homemade syrup in by recording a batch in a new owner only `homemade_batches` table that cascades from `pantry_items`. Age and state are computed on the client in the user's local day, and the reminder is in app only.

**Implementation skills**: `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`) · `react-native-best-practices` (`callstackincubator/agent-skills`, `.agents/skills/react-native-best-practices/`) · `nextjs-app-router-patterns` (`wshobson/agents`, `.agents/skills/nextjs-app-router-patterns/`) · `vitest` (`antfu/skills`, `.agents/skills/vitest/`) · `posthog-instrumentation` (`posthog/posthog-for-claude`, `.agents/skills/posthog-instrumentation/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch**:

`ingredients` (existing, one new column)

| Column | Type | Rule |
|---|---|---|
| `syrup_kind` | `text` null | `check (syrup_kind in ('simple','grenadine','honey','orgeat','flavored'))`. Null means not trackable. Public catalog fact. |

`homemade_batches` (new)

| Column | Type | Rule |
|---|---|---|
| `user_id` | `uuid` not null | PK part |
| `ingredient_id` | `uuid` not null | PK part, plus a plain index for the join |
| `made_on` | `date` not null | bounds enforced by trigger (AC-10). A `check` can't use `current_date`, because Postgres assumes check constraints are immutable |
| `variant` | `text` not null default `'standard'` | `check (variant in ('standard','rich'))`. The kind rule is enforced by trigger |
| `created_at` | `timestamptz` not null default `now()` | |
| `updated_at` | `timestamptz` not null default `now()` | the existing `public.set_updated_at()` trigger |

- Primary key `(user_id, ingredient_id)`: at most one batch per pantry row.
- `foreign key (user_id, ingredient_id) references public.pantry_items (user_id, ingredient_id) on delete cascade`. Removing the item or deleting the account (`auth.users` → `pantry_items` cascade) removes the batch.
- A `BEFORE INSERT OR UPDATE` trigger, `homemade_batches_validate`, reads the ingredient's `syrup_kind`. It raises with `raise exception using errcode = '23514', message = '<key>'`, where the key is `not_a_syrup`, `invalid_variant`, or `invalid_date`, when the AC-10 rules fail. The kind and variant rules run on every insert and update. The date rule runs only when `TG_OP = 'INSERT'` or `new.made_on is distinct from old.made_on`, so a type only edit on an old batch is never rejected. The server's "today" is `(now() at time zone 'utc')::date`, never the session time zone. Bounds: `made_on <= today + 1` and `made_on >= today − 366`.
- Error mapping in the shared write functions: `23503` → `not_in_pantry`. `23514` whose `message` is exactly one of the three keys → that key. Any other `23514` (for example the `variant` check constraint) → `invalid_variant` if the message names `homemade_batches_variant_check`, else `unknown`. Anything else → `unknown`. The admin RPC raises `not_admin`, `invalid_kind`, and `not_found` the same way, and `setIngredientSyrupKind` maps them by message.
- Writes send `user_id` from the current session, exactly as `addPantryItem` does, and upsert with `onConflict: 'user_id,ingredient_id'`.
- `pantry_items` is unchanged and keeps its deliberate "no update policy".

`SYRUP_KINDS` (TypeScript constant in `packages/shared/src/homemadeSyrup.ts`, not a table)

| Kind | Variants (window days) | Basis |
|---|---|---|
| `simple` | `standard` 30, `rich` 180 | Learn article (fact checked) |
| `grenadine` | `standard` 7 | Learn article (fact checked) |
| `honey` | `standard` 30 | proposed, source owed (AC-14) |
| `orgeat` | `standard` 14 | proposed, source owed (AC-14) |
| `flavored` | `standard` 7 | proposed, source owed (AC-14) |

The SQL check list and `SYRUP_KINDS` keys are twins, pinned together by `supabase/tests/homemade_syrup_check.sql` and `homemadeSyrup.test.ts` (the same pattern as `is_alcoholic_category`).

**State transitions** (one pantry syrup row):
- Untrackable (`syrup_kind` null): no tracker. The admin sets a kind → Untracked.
- Untracked (kind set, no batch) → "Made it? Add date" → Tracked.
- Tracked: Fresh → Use soon → Past safe window, as days pass (derived at read time, never stored).
- Tracked (any state) → "Made a fresh batch" or Edit → Tracked (state recomputed).
- Tracked → "Not homemade" → Untracked (batch deleted).
- Any → "Remove" → gone (pantry row and batch both deleted).
- Admin clears the kind → Untrackable (batch kept but ignored, AC-18).

**API surface**:

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `rpc fetch_pantry_items` (changed: drop and recreate, same grants) | POST | `p_locale text`, `p_mocktails_only boolean` | adds `syrup_kind text`, `made_on date`, `variant text` (left join; the batch fields are null when there is no batch or `syrup_kind` is null) | session (anonymous or signed in) | none new |
| `homemade_batches` upsert (`onConflict: user_id,ingredient_id`) | POST | `ingredient_id uuid` (req), `made_on 'YYYY-MM-DD'` (req), `variant` (opt, default `standard`) | none | owner RLS | `23503` → `not_in_pantry`, `23514` + message → `not_a_syrup` / `invalid_variant` / `invalid_date` |
| `homemade_batches` delete `eq(ingredient_id)` | DELETE | `ingredient_id` | none | owner RLS | none (deleting nothing succeeds) |
| `rpc admin_set_ingredient_syrup_kind` (new, `security definer`) | POST | `p_ingredient_id uuid`, `p_kind text` (null clears it) | none | `user_preferences.is_admin` checked inside | `not_admin`, `invalid_kind`, `not_found` (raised as message keys, mapped like the batch errors) |

Shared functions in `packages/shared/src/homemadeSyrup.ts`: `SYRUP_KINDS`, `syrupWindowDays(kind, variant)`, `localToday(now: Date): string`, `syrupFreshness(madeOn, kind, variant, today) → { state, ageDays, windowDays, daysLeft }`, `validateMadeOn(madeOn, today)`, `setHomemadeBatch(client, input) → Promise<Result<void, HomemadeBatchError>>`, `deleteHomemadeBatch(client, ingredientId) → Promise<Result<void, HomemadeBatchError>>`, `setIngredientSyrupKind(client, ingredientId, kind | null)`. `PantryItem` gains `syrup: { kind: SyrupKind; batch: { madeOn: string; variant: SyrupVariant } | null } | null`. `fetchPantryItems` maps the flat RPC columns into it: an unknown or null `syrup_kind` gives `syrup: null`, and a stored `variant` that isn't valid for the current kind (for example `rich` left over after an admin changes a kind away from `simple`) is read as `standard`.

Date math rules (all in `homemadeSyrup.ts`, pure and tested):

- `localToday(now)` builds `YYYY-MM-DD` from the local getters (`getFullYear`, `getMonth`, `getDate`), never from `toISOString`.
- Day differences parse both `YYYY-MM-DD` strings with `Date.UTC(y, m − 1, d)` and divide by 86 400 000, so daylight saving changes never skew the count.
- `validateMadeOn` accepts `today − 365 ≤ madeOn ≤ today`, both inclusive.
- A negative age (a date one day ahead, which the server's slack allows) is clamped to 0 and shown as "Made today".

Client mutations (both apps, TanStack Query): set, edit, fresh batch, and untrack each `cancelQueries` on the pantry prefix, then patch only the affected row's `syrup.batch` in every cached pantry key in `onMutate`. They roll back in `onError` and invalidate only `pantryQueryKeyPrefix` in `onSettled`. Drink ideas, recommendations, and unlock queries are not touched, because freshness doesn't affect them (AC-9). Each mutation takes `{ ingredientId, kind, variant }` from the row, so analytics never needs a refetch. The action's button is disabled while its mutation is pending, so quick double taps can't race. Banner "Remove" reuses the existing `useRemovePantryItem` mutation unchanged, and the banner fires `syrup_removed_from_warning` itself on success. A failed write shows its error next to the control the user tapped (the banner entry or the row).

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Row render | is trackable | `fetch_pantry_items.syrup_kind` not null |
| Row render | kind label ("Simple syrup", "Grenadine"…) | `syrup_kind` → i18n key `homemadeSyrup.kind.<kind>` |
| Row render | date made | `fetch_pantry_items.made_on` |
| Row render | "today" | `localToday(new Date())`: device clock and time zone, computed each render (mobile also on screen focus), so a page left open past midnight updates on its next render |
| Row render | age in days | derived: `localToday − made_on` in whole calendar days |
| Row render | window days | `SYRUP_KINDS[syrup_kind][variant]` |
| Row render | state | `syrupFreshness` (AC-4 thresholds) |
| Banner | which syrups, and their names | the same fetched list filtered to state Past. The name is the RPC's localized `name` |
| Editor | default date | `localToday` |
| Editor | type choice shown | `syrup_kind === 'simple'` |
| Editor | default type | stored `variant` when editing, else `standard` |
| Fresh batch | new `made_on` | `localToday` |
| Fresh batch | variant | the stored `variant` (unchanged) |
| Server check | "today" bound | `current_date` (UTC) + 1 day of slack. The strict local check runs on the client |
| Admin select | current kind | `ingredients.syrup_kind`, added to `fetchAdminIngredients` |
| Analytics | `platform` | the existing analytics helper's platform value |

**Key invariants**:
- At most one batch per (user, ingredient), and a batch exists only for an item in that user's pantry (PK + FK).
- A batch is shown only when the ingredient's `syrup_kind` is non null. `rich` only pairs with `simple`.
- State is never stored. It is always derived from `made_on`, the window, and the local today.
- The SQL kind list equals the `SYRUP_KINDS` keys.
- Freshness never changes what counts as owned (AC-9).

**Security model**: `homemade_batches` has RLS enabled with four policies (select, insert, update, delete) `to authenticated using / with check ((select auth.uid()) = user_id)`. Anonymous guest sessions use the `authenticated` role, so guests get the full feature. No `anon` grants. `fetch_pantry_items` stays `security invoker`, filtered by `auth.uid()`. `syrup_kind` is public catalog data on the already readable `ingredients` table. It is written only by `admin_set_ingredient_syrup_kind` (`security definer`, `set search_path = ''`, a `user_preferences.is_admin` check, the same pattern as `admin_set_ingredient_strength`, execute granted to `authenticated` only) or by the seed migration. A date made is low sensitivity personal data, owner only, with no PII in analytics. No compliance scope is triggered.

**Configuration required**: none. There are no new environment variables, secrets, or services.

**Critical test scenarios**:
- Happy path: tag Simple Syrup, add it to the pantry, add a date 25 days ago with 1:1 → the row shows "Use soon" and "keeps about 30 days". Set the date 30 days ago → it shows "Past safe window" and the banner lists it. Tap "Made a fresh batch" → it shows Fresh and the banner is gone. Verifies **AC-1**, **AC-3**, **AC-4**, **AC-5**, **AC-6**
- Boundaries: `syrupFreshness` for grenadine at ages 4, 5, 6, 7 → Fresh, Use soon, Use soon, Past. Rich at age 143 → Fresh, at 144 → Use soon, at 180 → Past. Verifies **AC-4**
- Failure case: a fresh batch write fails (network) → the row and banner roll back and an error shows. Verifies **AC-6**
- Server rules: a direct upsert with `rich` on grenadine, a date two days ahead, a date 400 days back, an ingredient not in the pantry, and an untagged ingredient are each rejected with the mapped error. Verifies **AC-10**
- Cascade: remove a tracked syrup from the pantry → its batch row is gone. Verifies **AC-7**, **AC-11**
- Auth/permission: user B selects, updates, or deletes user A's batch → zero rows. A non admin calls `admin_set_ingredient_syrup_kind` → `not_admin`. Verifies **AC-10**, **AC-12**
- Matching: a past window syrup still satisfies a recipe in `match_recipes_to_pantry`. Verifies **AC-9**
- Kind cleared: the admin clears the kind → the RPC returns a null batch and the row shows nothing. Setting it again brings the batch back. Verifies **AC-18**

## Build plan

Tracer Bullet: one syrup, one platform, end to end first, then thicken.

1. **Thin thread (web, Simple Syrup only)**: migration `homemade_syrup_tracker` adds `ingredients.syrup_kind` with its check, the `homemade_batches` table, its FK, index, RLS policies, the `set_updated_at` and validation triggers, and the extended `fetch_pantry_items` (`drop function public.fetch_pantry_items(text, boolean)` and `create` in the same migration, re-granted to `anon, authenticated, service_role` exactly as today). It tags only `Simple Syrup` for now. Regenerate `database.types.ts`. Add `homemadeSyrup.ts` (constants, `localToday`, `syrupFreshness`, `validateMadeOn`, set and delete with `Result` errors) with `homemadeSyrup.test.ts`, and extend `PantryItem` and `fetchPantryItems`. On the web pantry row: the "Made it? Add date" link, the editor, and the age plus state display. Satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-10**
2. **SQL checks**: `supabase/tests/homemade_syrup_check.sql` covers RLS isolation, every trigger rejection, a type only update on a batch older than 366 days succeeding, the FK and the cascade on pantry remove, the kind list twin, the AC-18 null projection (clearing the kind keeps the batch row, and setting it again brings it back), and a past window syrup still matching. Update `supabase/tests/mocktails_only_lists_check.sql` for the new `fetch_pantry_items` return shape. Satisfies **AC-9**, **AC-10**, **AC-11**, **AC-18**
3. **Web banner and actions**: the banner listing past window syrups, "Made a fresh batch" (optimistic, with rollback) and "Remove" (reuses the pantry remove mutation). Satisfies **AC-5**, **AC-6**, **AC-7**
4. **Web edit and untrack**: open the editor prefilled from the age chip, save edits, and "Not homemade". Satisfies **AC-8**
5. **Mobile**: the same row link, editor (a sheet using `@react-native-community/datetimepicker`, already installed at 9.1.0, so no dev client rebuild, with `maximumDate` today and `minimumDate` today − 365), age display, banner, and actions, in `apps/mobile/src/app/pantry.tsx` and `apps/mobile/src/pantry/`. Satisfies **AC-1** to **AC-8**
6. **Windows and seed**: find and cite sources for the honey, orgeat, and flavored windows (in `rationale.md` *Window sources* and a `SYRUP_KINDS` comment), shortening if needed. Draft `syrup-kind-proposals.json` from the live catalog, **stop for the engineer's review**, then write the seed migration that tags the approved rows by `normalized_name`. Satisfies **AC-13**, **AC-14**
7. **Admin**: the `admin_set_ingredient_syrup_kind` RPC, `syrup_kind` in `fetchAdminIngredients`, and the select in the web admin ingredient editor. Satisfies **AC-12**
8. **Finish** (it can't be marked done until step 6's sources are in): the PostHog events (`analytics.ts` plus tests), strings in every locale, the accessibility pass, and a mocktails only mode check. Satisfies **AC-15**, **AC-16**, **AC-17**

## Consequences

**Positive**:
- It closes the food safety gap the Learn fact check exposed, using the same numbers the article now gives.
- No new infrastructure: no push, no cron, no email, no new service. It works the same for guests and signed in users.
- The `pantry_items` "no update" rule survives, and matching, ideas, and the shopping list are untouched.
- Removing an item can't leave orphaned batches, because the database cascades them.

**Negative / tradeoffs**:
- In app only: a user who never opens the pantry never sees the warning. Push or a home page nudge is a later choice (see Follow-up).
- Tracking is opt in. A user who never taps "Made it?" gets no protection, so a homemade syrup they forget to mark looks the same as a store bought one.
- Windows ship in code. Changing one takes a deploy, which is intended for sourced safety numbers but slower to tune.
- One batch per item. Someone with an old and a new bottle tracks only one of them.
- Changing `fetch_pantry_items`'s return type means drop and recreate, and every consumer of the shared fetcher gets the new field. The migration and the web and mobile builds should go out together. An older mobile build keeps working, because it ignores the extra columns.
- Someone has to keep tagging: new syrup rows from future imports stay untracked until an admin tags them.

**Neutral**:
- The migrations are applied by the engineer in the Supabase SQL editor, per the project's usual practice for the live project.
- Server date bounds have one day of slack. The client enforces the strict local rule, so a crafted request could store "tomorrow", which only makes the syrup look fresher by a day.
- Batches for a cleared kind stay stored but are invisible (AC-18).

## Follow-up

- [ ] After launch, look at `syrup_window_warning_shown` versus pantry visits. If warnings go unseen, consider a home page nudge (spec 0017 personalized homepage), and only then mobile push.
- [ ] Consider tagging new imported syrup rows during the catalog import, or adding a "syrup kind not reviewed" filter to the admin editor, so new rows aren't missed.
- [ ] Rich honey syrup (2:1 or 3:1) and shrubs or cordials were left out for lack of a sourced window. Revisit if users ask.
- [ ] The Learn article covers simple syrup and grenadine only. Consider adding the sourced honey, orgeat, and flavored guidance to it, so the article and the tracker agree.
