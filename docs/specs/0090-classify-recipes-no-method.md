# 0090. Classify recipes with no method

**Date**: 2026-12-09
**Status**: In Progress

## Summary

48 published recipes have no build method, so the gear filter (spec 0075) can't tell which tool they need. This spec closes that gap in three ways. First, the method classifier reruns on just those recipes with a sharper prompt. Second, an admin can now mark a recipe as "No method" (for drinks like hot chocolate or homemade liqueur, where shake, stir, build, blend, and layer don't apply). Third, the admin recipe form (also used to approve user submissions) always requires a method pick, so admin saves and approvals never add a new gap. The mark reuses the existing `method_source` column (who set the method): `admin` with an empty method means "an admin confirmed no method applies". Users see no change.

## Context

Spec 0054 added `recipes.method` (shake, stir, build, blend, layer, or null) and `recipes.method_source` (`classifier` or `admin`, null exactly when method is null). Spec 0075 then turned the method into a tool requirement through `public.required_tool_of(method)`. A null method needs no tool, so a recipe with no method is never hidden by "Only drinks I can make with my gear" and never gets a "Needs a shaker" chip. On 2026-12-09 the live catalog has 48 published recipes (`deleted_at is null`) with a null method, out of 665.

They fall into two groups. 14 are admin added recipes created after the classifier last ran. They have no `method_source_name_hash`, and their instructions are clear ("Fill a mixing glass with ice… stir", "Shake vigorously"). The other 34 are catalog recipes the classifier already answered null for, and their hash is stamped, so a normal run skips them. About 22 of those aren't mixed drinks at all (hot chocolate, cooked egg nog, mulled wine, homemade Kahlua, Jello shots). The other 12 or so have vague instructions ("pour it in and mix it", "Mix it as a ordinary drink", "Prepare in a blender or shaker").

The scope's Done when (feature 143) is: no published recipe has a null method unless an admin marked it as unclassifiable, and the gear filter covers those recipes. Today that can't hold for two reasons. The database rule `recipes_method_source_pair_check` makes `method_source` null whenever `method` is null, so there's nowhere to store an admin's "no method" mark. And nothing stops new nulls from arriving: the admin form's Method field is optional (blank means "let the classifier fill it"), and approved user submissions arrive with no method too.

## Requirements

**User stories**:
- As an admin, I want to mark a drink that isn't mixed (hot chocolate, a homemade liqueur) as having no method, so it stops showing up as unfinished work and the classifier leaves it alone.
- As an admin, I want to list every recipe whose method isn't set yet, so I can finish them.
- As an admin, I want the recipe form to make me choose a method, so my saves never leave a gap.
- As a user with the gear filter on, I want every drink judged by the tool it really needs.

**Acceptance criteria**:
- **AC-1**: The pairing rule on `recipes` allows exactly four states: method null with source null (not set), method null with source `admin` (no method, an admin decided), a method with source `classifier`, and a method with source `admin`. A null method with source `classifier`, and a method with a null source, are rejected by a database check.
- **AC-2**: The method branch lives in `public._upsert_recipe_core`, shared by `admin_upsert_recipe` and `admin_approve_recipe_submission`, so both behave the same. When either is called with `p_set_method = true`, `p_method` (trimmed, blank treated as null) must be one of `shake`, `stir`, `build`, `blend`, `layer`, or `none`. The null check runs first and raises `choose a method`; any other value raises `method must be one of shake, stir, build, blend, layer, none`. A method is stored with source `admin`. `none` is stored as method null with source `admin` (the word `none` itself is never stored). A call with `p_set_method = false` (the default) leaves both columns untouched, as today. Both outer function signatures stay the same.
- **AC-3**: The admin recipe form's Method field (new and edit) starts on a "Choose a method" placeholder (`methodPlaceholder`) when the recipe has no method and no admin mark. It offers the five methods plus "No method" (the existing `methodNone` key, reworded from "Not set"). "Let the classifier decide" is gone. Saving with the placeholder still selected shows a field error (`errorMethodRequired`, validator reason `required`) and doesn't save. Editing a recipe already marked "No method" opens with "No method" selected. The hint text (`methodHint`, reworded) explains that "No method" is for drinks that aren't shaken, stirred, built, blended, or layered, and that the classifier never changes an admin pick. When editing, if the Method value is unchanged from what was loaded and the loaded recipe has a method or an admin mark, the save sends `p_set_method = false`, so an unrelated edit doesn't turn a classifier pick into an admin pick.
- **AC-11**: Submission approval uses the same form, so it requires a method pick too. The `admin-approve-submission` Edge Function passes the pick through unchanged (`'none'` included) with `p_set_method: true`, and maps `choose a method` to its existing 422 error. An approved recipe therefore never arrives with method and source both null.
- **AC-4**: The classifier never changes a recipe whose source is `admin`, including one marked "No method", on a normal run, `--all`, or `--null-only`. Straining and aliases are still written for those recipes, as today.
- **AC-5**: `pnpm classify-method-and-aliases --null-only` classifies every published recipe with method null and source null, ignoring the hash (filtered in the query with `method_source is null`, `method is null`, and `deleted_at is null`), and writes results the same way a normal run does (method with source `classifier`, or both null; straining; generated aliases replaced; the hash stamped). When it finishes it queries again and prints the names still Not set (which includes any failed batches) beside the count per method. Passing both `--all` and `--null-only` stops with an error before any call.
- **AC-6**: The classifier prompt (used by every run) adds these rules. Instructions that say to pour or mix in the serving glass (with no shaker, mixing glass, or blender) mean `build`. Instructions that offer a blender or a shaker mean `blend`, because the blender is the stricter tool. A shot or a short drink that is only poured means `build`. Drinks cooked, heated, steeped, infused, aged, or batched off the bar, and instructions with no preparation step at all, stay null.
- **AC-7**: The admin recipes list has a Method filter with these choices: Any (default), Not set, No method, Shake, Stir, Build, Blend, Layer. It's kept in the URL (`method`) like the other filters, an unknown value falls back to Any, it goes into the list's query key, and it works together with search, status, sort, and the date filters. Not set shows exactly the recipes with method null and source null; No method shows method null with source `admin`; a method choice matches that method. The list rows don't change (no new badge).
- **AC-8**: A recipe marked "No method" behaves for users exactly like a null method does today: `required_tool_of` returns null, the gear filter never hides it, no tool chip shows, and the batch calculator uses its existing default for no method. No user facing screen on web or mobile changes.
- **AC-9**: After the build, the backfill runs once against the live project (`--null-only`), and an admin then sets a method or "No method" on every recipe still listed under Not set. The check `select count(*) from recipes where deleted_at is null and method is null and method_source is null` returns 0.
- **AC-10**: Every new or changed admin string (`methodPlaceholder`, the reworded `methodNone` and `methodHint`, `errorMethodRequired`, the filter label and its eight choices) exists in all nine web locale files.

**Out of scope**: classifying on save (no Edge Function), a sixth method value, any user facing "prepared, not mixed" label, strainer and muddler as gear (feature 144), and changes to mobile.

## Options considered

### Option 1: Admin source with a null method

Loosen the pairing rule so `method_source = 'admin'` may go with a null method, meaning "an admin confirmed no method applies". No new column.

**Pros**:
- `method_source = 'admin'` already means "an admin decided, the classifier keeps out", and the classifier already checks it. The new state fits that meaning, so the classifier needs no new guard.
- No change to `RECIPE_METHODS`, the method labels, the batch calculator, `required_tool_of`, or AI drink ideas.
- No generated type change, since column types stay the same.

**Cons**:
- A null method now means two things, told apart only by `method_source`. Any future reader of `method` alone has to remember that.

### Option 2: A separate boolean column

Add `recipes.method_unclassifiable boolean not null default false`, true only when method is null.

**Pros**:
- Very explicit. A reader of the table sees the mark by name.

**Cons**:
- It repeats what `method_source = 'admin'` would say, so it needs its own pairing rule with both `method` and `method_source`, and the classifier needs a second guard.
- A new column means regenerating types and touching every admin read.

### Option 3: A sixth method value

Add a value such as `prepare` to the method list for cooked, infused, or batched drinks.

**Pros**:
- The gap gets a real name, which could be shown to users later.

**Cons**:
- It touches `RECIPE_METHODS`, the method labels in nine locales on both apps, the batch calculator's per method dilution defaults, `required_tool_of`, and the AI drink idea method enum. That's a lot of change for an admin only mark.
- The classifier would start picking it for vague recipes, blurring "can't tell" and "not mixed".

## Decision

**Chosen option**: Option 1: Admin source with a null method, plus a one time `--null-only` classifier rerun with a sharper prompt, a required Method pick in the admin form, and a Method filter on the admin list.

Change only the pairing rule and the method branch of `_upsert_recipe_core` in the database, keep both outer signatures, and add `'none'` as an input value that the core stores as a null method with source `admin`.

**Implementation skills**: `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`) · `nextjs-app-router-patterns` (`wshobson/agents`, `.agents/skills/nextjs-app-router-patterns/`) · `vitest` (`antfu/skills`, `.agents/skills/vitest/`)

## Rationale

The force that matters most is that the classifier already treats `method_source = 'admin'` as off limits (`methodColumnsUpdate` returns no change for it). An admin's "no method" is an admin decision, so storing it as admin plus null puts it under a guard that already exists and is already tested. Option 2 would store the same fact twice and need its own pairing rules. Option 3 spreads an admin bookkeeping mark into every user facing method consumer, and the batch calculator and AI drink ideas would need a decision about it that nobody has asked for. The one cost of Option 1, a null method meaning two things, only matters to code that reads `method_source`, which today is just the classifier and the admin form.

On the 34 recipes, a sharper prompt alone fixes the vague ones without manual work, and the drinks that really aren't mixed are exactly the ones an admin should look at. A fallback rule ("anything unclear is build") would wrongly say Bora Bora needs no tool. Requiring a pick in the admin form (and in the shared database core, so another caller can't undo it) stops the gap reopening from the path that produced 14 of the 48, and because submission review reuses that form, approvals are closed too at no extra cost. Only a future catalog import can still add nulls. The Not set filter makes those visible, and another `--null-only` run clears them without a new background job or AI call path.

## Feature design

**Data model sketch**:

`recipes` (existing, no new columns, column types unchanged):
- `method text null`: check unchanged (`shake`, `stir`, `build`, `blend`, `layer`, or null).
- `method_source text null`: check unchanged (`classifier`, `admin`, or null).
- `recipes_method_source_pair_check` is replaced with:
  `check ((method is not null and method_source is not null) or (method is null and (method_source is null or method_source = 'admin')))`
- The column comment on `method_source` is updated to describe the "admin with null method" state.

| method | method_source | Meaning |
|---|---|---|
| null | null | Not set: the classifier's queue and the admin Not set filter |
| null | `admin` | No method: an admin confirmed none applies |
| a method | `classifier` | Set by the classifier |
| a method | `admin` | Set by an admin |

**API surface**:

| Surface | Kind | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `public._upsert_recipe_core` (internal, called by both RPCs below) | function body change | `p_set_method boolean`, `p_method text` (five methods or `none`) | recipe id | callers check `is_admin` | `choose a method` (null or blank with `p_set_method`), `method must be one of shake, stir, build, blend, layer, none` |
| `public.admin_upsert_recipe` | RPC (signature unchanged) | passes method params to the core | recipe id | `is_admin` | the core's errors, `not authorized` |
| `public.admin_approve_recipe_submission` | RPC (signature unchanged) | passes method params to the core | recipe id | `is_admin` | the core's errors |
| `admin-approve-submission` Edge Function | unchanged contract | `method` now one of the five or `'none'` | as today | admin session | `choose a method` mapped to 422 |
| `fetchAdminRecipes` (`packages/shared/src/adminRecipes.ts`) | shared read | new `method?: AdminMethodFilter` (`any`, `not_set`, `none`, or a method) | unchanged rows | admin page session gate | Supabase error thrown, as today |
| `fetchAdminRecipe` (same file, near lines 275 and 319) | shared read | unchanged | `AdminRecipe` gains `methodSource: "classifier" \| "admin" \| null` | as today | as today |
| `saveAdminRecipe` / `validateAdminRecipe` (same file) | shared write and validator | `AdminRecipeFormValues.method: RecipeMethod \| "none" \| null`, plus `setMethod: boolean` | errors `{ field: "method", reason: "required" \| "invalid" }` | as today | `required` when null |
| `classifyMethodAndAliases` options | shared script logic | `nullOnly?: boolean` (with `reprocessAll` it throws) | log counts and the names still Not set | service role key | as today |

**Value sourcing**:

| Action | Value produced or displayed | Source |
|---|---|---|
| Admin save | stored `method` | form pick: the method, or null for `none` |
| Admin save | stored `method_source` | always `admin` when `p_set_method` is true |
| Admin save | `p_set_method` | false when editing and the pick equals the loaded state (a method, or "No method"); true otherwise |
| Submission approval | stored method and source | the review form's pick, through the Edge Function to the core |
| Form open | selected option | `recipes.method`; "No method" when method is null and `method_source = 'admin'`; the placeholder when both are null |
| Admin list Not set / No method | which rows match | `method is null` plus `method_source is null` / `= 'admin'` |
| Admin list filter state | the chosen filter | the URL search param `method` (default `any`) |
| `--null-only` run | which rows to send | `deleted_at is null and method is null and method_source is null`, hash ignored |
| Classifier write | `method`, `method_source` | `methodColumnsUpdate(currentSource, classified)`, unchanged |
| Gear filter | required tool | `required_tool_of(method)`, unchanged (null method gives null) |
| AC-9 check | count of unfinished rows | the SQL in AC-9, in `supabase/tests/classify_recipes_no_method_check.sql` |

**Key invariants**:
- A null method with source `classifier` never exists (database check).
- The classifier never writes to `method` or `method_source` on a row whose source is `admin`.
- Every `_upsert_recipe_core` call with `p_set_method = true` leaves source `admin`.
- The catalog import job never writes method columns (it doesn't today, and that stays).

**Security model**: unchanged. `admin_upsert_recipe` stays `security definer` and checks `is_admin` first; grants stay `authenticated` only. The admin list keeps its page level admin gate (RLS lets anyone read recipes, and nothing new is exposed). The script uses the service role key, as today.

**Configuration required**: none new. The backfill uses the existing `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `ANTHROPIC_API_KEY` from `packages/shared/.env`.

**Critical test scenarios**:
- Happy path: an admin opens a null recipe, sees the placeholder, picks "No method", saves; the row reads method null with source `admin`; it drops out of Not set and shows under No method. Verifies **AC-2**, **AC-3**, **AC-7**.
- Failure case: saving with the placeholder shows the field error with no request sent; calling the RPC directly with `p_set_method = true` and a null method raises `choose a method`; a direct `update` setting method null with source `classifier` fails the check. Verifies **AC-1**, **AC-2**, **AC-3**.
- Classifier guard: `methodColumnsUpdate("admin", "shake")` and `methodColumnsUpdate("admin", null)` both return no change; a `--null-only` run skips admin rows and admin "No method" rows. Verifies **AC-4**, **AC-5**.
- Gear: a "No method" recipe is returned by `search_recipes` with `use_gear` and `only_my_gear` on for a user with `tools = {}`. Verifies **AC-8**.
- Auth: a non admin calling `admin_upsert_recipe` gets `not authorized`. Verifies **AC-2**.
- Approval: approving a submission with "No method" stores method null with source `admin`; approving with the placeholder is blocked in the form, and a direct Edge Function call with a null method gets 422. Verifies **AC-11**.
- Unchanged method: editing only the name of a classifier set recipe keeps source `classifier`. Verifies **AC-3**.

## Build plan

Tracer Bullet: the first slice proves one recipe can go from Not set to No method through the database, the shared save, and the form; then the list, the classifier, and the live backfill thicken it.

1. Thin thread. Add migration `supabase/migrations/<timestamp>_classify_recipes_no_method.sql`: replace `recipes_method_source_pair_check`, update the `method_source` comment, and `create or replace` `public._upsert_recipe_core` with the same signature, copying its latest body (from `20261204160000_admin_taste_axis.sql`; grep for any later redefinition first) and changing only the method validation and the final method branch for `none` and the required pick. The two wrappers need no change. Add the matching `supabase/rollbacks/<timestamp>_classify_recipes_no_method_down.sql`, in one transaction: set `method_source = null` where method is null, then restore the old check and the old core body. Update `AdminRecipe`, `AdminRecipeFormValues`, `validateAdminRecipe`, `saveAdminRecipe`, and `fetchAdminRecipe` in `packages/shared/src/adminRecipes.ts`, and the Method select, its initial state, the unchanged method rule, and the error mapper in `apps/web/src/admin/admin-recipe-form.tsx`. Check `admin-approve-submission`'s method validation accepts `'none'`. Satisfies **AC-1**, **AC-2**, **AC-3**, **AC-8**, **AC-11**.
2. Admin list filter: `method` in `FetchAdminRecipesParams` and `fetchAdminRecipes`, the `AdminRecipeFilters` type and `adminRecipesQueryKey` in `apps/web/src/admin/use-admin-recipes.ts`, the select in `admin-recipe-list.tsx`, and the URL param on the admin recipes page. Satisfies **AC-7**.
3. Classifier: the `--null-only` flag in `packages/shared/scripts/classify-method-and-aliases.ts` and `classifyMethodAndAliases` (a `nullOnly` option that swaps the hash filter for the null filter, and errors with `--all`), the prompt rules from AC-6, the closing query and list of names still Not set, and the header comments in both files (a null result no longer stays null until the instructions change). `methodColumnsUpdate` needs no change. Satisfies **AC-4**, **AC-5**, **AC-6**.
4. Strings: every new or changed admin key in all nine `apps/web/messages/*.json`. Satisfies **AC-10**.
5. SQL check: `supabase/tests/classify_recipes_no_method_check.sql` covering the four allowed states, the two rejected ones, the RPC's `none`, required pick, and `p_set_method = false` paths, and the AC-9 count. Satisfies **AC-1**, **AC-2**, **AC-9**.
6. Backfill: with your approval, run the migration in the dashboard SQL editor (per the project's live write practice), then `pnpm --filter @bartendingapp/shared classify-method-and-aliases --null-only` against the live project, report what's still null, and hand that list to an admin to finish in the Not set filter. Then run the AC-9 check. Satisfies **AC-9**.

## Migration plan

**Strategy**: single migration, no live data transformed by the migration itself (the backfill is a separate script run).
**Phases**:
1. Apply the migration first (the new form sends `'none'`, which the old core rejects). The new check accepts every existing row, since it only adds an allowed state. The old admin form and the submission review send a null method with `p_set_method = true` and get `choose a method` until the new form is deployed, so deploy the web app in the same window.
2. Deploy the web app (form, list, strings).
3. Run the `--null-only` backfill, then finish the leftovers by hand.
**Rollback**: run the down file. It converts every "No method" row back to Not set (both columns null) before restoring the old check, so the mark is lost but no row breaks the check.
**Risks**: if the migration lands well before the web deploy, admins can't save a recipe whose Method is blank; keep the gap short. A rerun with the sharper prompt could flip a few catalog recipes the old prompt left null into a method an admin disagrees with; an admin pick fixes any of them permanently.

## Consequences

**Positive**:
- The Done when becomes true and checkable with one query.
- The gear filter judges about two thirds of the 48 by a real tool.
- Admin saves can't create new gaps.

**Negative / tradeoffs**:
- A null method now has two meanings, separated only by `method_source`.
- A future catalog import can still add recipes with no method until someone runs `--null-only` or sets them by hand. The Not set filter is the only signal.
- Approving a submission now takes one more choice from the admin.
- Changing a classifier set method in the form makes it an admin pick for good (an unrelated edit no longer does, per AC-3).
- About five Haiku calls for the backfill.

**Neutral**:
- The prompt change applies to every future run, not only `--null-only`.
- No generated type change, since column types are unchanged.

## Follow-up

- [ ] Spec 0075 Follow-up item "run the existing method classifier on the 42 recipes with a null method" is covered by this spec.
