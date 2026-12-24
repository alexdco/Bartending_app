# 0087. Swap editing admin page

**Date**: 2026-12-06
**Status**: In Progress

## Summary

This adds a Swaps tab to the web admin. You can find any ingredient, then add, edit, reorder, and remove its swaps (the substitutes Quick Build and the mocktail switch suggest), with no review file and no SQL editor step. A save goes through one admin only database function that replaces the ingredient's whole swap list at once and marks it reviewed by an admin, so it shows on the next app load. The seed scripts learn to leave admin edited ingredients alone, so a later script run cannot silently wipe your edits.

## Requirements

**User stories**:
- As the catalog owner, I want to fix a bad swap or add a missing one in the admin, so I don't have to edit a review file and run SQL by hand for a one line change.
- As the catalog owner, I want to see which ingredients still need a swap review, which have no non alcoholic swap, and which notes still need translating, so I know where to spend my time.
- As the catalog owner, I want my admin edits to survive a later seed script run, so careful hand fixes are never lost.

**Acceptance criteria**:
- **AC-1 (access)**: The web admin nav gains a "Swaps" tab linking to `/admin/swaps`, placed after "Ingredients". `/admin/swaps` and `/admin/swaps/[id]` use `requireAdminPage`, so a guest, an anonymous session, or a non admin is redirected to the locale home before any admin markup or data renders. Every new RPC rejects a caller who is not an admin with `not authorized` (`42501`), whatever the client.
- **AC-2 (list)**: `/admin/swaps` lists ingredients sorted by English name, 50 per page, with a name search (case insensitive substring of the English name, resetting to page 1). Each row shows the English name, the category (the raw value, or "not set" when null), the bar swap count, the non alcoholic swap count (only for an ingredient whose category counts as alcoholic under `isAlcoholicCategory`, null included), the review state ("Not reviewed", "Reviewed by script", or "Reviewed by admin", the last two with the `substitutes_reviewed_at` date), and a "Translations pending" marker when the Translations pending rule below holds. Clicking a row opens `/admin/swaps/[id]`. A "Doesn't fit" marker shows when at least one stored swap breaks the placement rule under the categories as they are now (AC-13). Five filter checkboxes combine with AND and with the search, and each resets to page 1:
  - **Not reviewed**: `substitutes_reviewed_at is null`.
  - **Used in a live recipe**: at least one `recipe_ingredients` row links the ingredient to a recipe with `deleted_at is null`.
  - **Translations pending**: at least one of its swaps has a non null `note` and, for at least one non English locale in `public.supported_locales` (code `<> 'en'`, 8 today), no `ingredient_substitute_translations` row whose `source_note_hash` equals that swap's `note_hash`.
  - **Alcoholic, no non alcoholic swap**: the ingredient counts as alcoholic and has no swap at rank 6 to 8.
  - **Doesn't fit**: at least one stored swap breaks the placement rule as judged now: on a non alcoholic ingredient, a substitute that counts as alcoholic (null included); on an alcoholic ingredient, an alcoholic substitute at rank 6 to 8 or a non alcoholic one at rank 1 to 5.
  Loading, empty ("No ingredients match"), and error states each show a message, and the error state never shows stale rows as current.
- **AC-3 (editor layout)**: `/admin/swaps/[id]` shows the ingredient's English name, category, allergens (or "not set"), and review state, then its swaps in rank order. For an ingredient that counts as alcoholic there are two sections: "Bar swaps" (alcoholic substitutes, up to 5, ranks 1 to 5) and "Non alcoholic swaps" (non alcoholic substitutes, up to 3, ranks 6 to 8). For any other ingredient there is one section, "Swaps" (up to 5, ranks 1 to 5). A swap's section always follows the placement rule in `substituteRanks` (`packages/shared/src/ingredientSubstituteProposals.ts`), judged by the substitute's current category. An unknown or malformed id shows a "not found" message and a link back to the list.
- **AC-4 (swap row)**: Each row shows the substitute's English name and a category chip (raw category value, "not set" when null). It has a ratio select with the presets 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4 (default 1 for a new row). A loaded ratio that is not a preset shows as an extra "Custom ({value})" option, selected, and is saved unchanged unless you pick a preset. The row also has a note field (English, saved trimmed, blank means no note, at most 120 characters after trimming), move up and move down buttons that work within its section only, and a remove button. It shows the added allergen tags Quick Build would show: the substitute's `allergens` minus the original's (a null original counts as none), using the existing allergen labels from spec 0043. A substitute with null `allergens` shows "check allergens" instead. It also shows translation status: for a row with a loaded note, "Translated {n}/{total}", where total is the number of non English locales in `supported_locales` and n counts those whose translation row matches the loaded `note_hash`. A row with no note shows nothing. When the note field text differs from the loaded note, it shows "Translations update after translate-catalog" instead.
- **AC-5 (add a swap)**: Each editor has an "Add swap" type ahead combobox over every ingredient, matching a case insensitive substring of the English name and showing each option's category. It leaves out the ingredient itself and substitutes already in the list (saved or unsaved). These options show but are disabled, each with its reason: an alcoholic substitute (category alcoholic under `isAlcoholicCategory`) for a non alcoholic ingredient ("alcoholic"); a substitute with a null category ("category not set, classify it first"); an alcoholic substitute when the bar section already holds 5 ("bar swaps full"); a non alcoholic substitute for an alcoholic ingredient when the non alcoholic section already holds 3 ("non alcoholic swaps full"); and, for a non alcoholic ingredient, any substitute once the one section holds 5 ("swaps full"). A picked substitute is appended to the end of the section its category places it in, with ratio 1 and no note. Staples are allowed.
- **AC-6 (save)**: "Save" sends the ingredient's whole swap list in one call, which either applies fully or changes nothing. Ranks come from the order on screen: bar (or only) section 1 to n, non alcoholic section 6 to 5 + n. After a successful save, the ingredient's rows equal exactly the list that was sent. A kept swap (same substitute) is updated in place, so when its note text is unchanged its existing translations stay valid. A swap whose note changed keeps its translation rows, but they no longer match the new `note_hash`, so every locale falls back to English until `translate-catalog` runs. A removed swap is deleted, translations included. `substitutes_reviewed_at` is set to the save time and `substitutes_source` to `admin`, also when the list is empty (which then means "No good substitute" in Quick Build, spec 0065 AC-5). Saving an empty list for an ingredient that counts as alcoholic first asks for confirmation ("{ingredient} will show 'No good substitute', including for mocktails. Save anyway?"), because spec 0076 deliberately keeps that claim off spirits that have no non alcoholic option yet. Cancel saves nothing. On success the page shows "Saved" and reloads the ingredient from the database. On failure it shows the error message and keeps every unsaved edit on screen.
- **AC-7 (mark as not reviewed)**: For a reviewed ingredient, the editor offers "Mark as not reviewed" behind a confirm dialog. It sets `substitutes_reviewed_at` and `substitutes_source` to null and keeps every swap row, so the swaps still show in the apps, and the default `propose-ingredient-substitutes` run picks the ingredient up again. It is disabled while there are unsaved edits, so it never discards them silently. It is hidden for an ingredient that is not reviewed. The RPC is a no op (no error) on an ingredient that is already not reviewed.
- **AC-8 (shows on next load)**: A saved change needs no migration, no script, and no deploy to reach users. `fetch_recipe_detail` (mocktail `na_swaps`) returns it on the next recipe page load, and `fetch_bar_service_data` (Quick Build banner, Service menu hint) returns it on the next service data fetch, through their existing queries with no change to either function.
- **AC-9 (database rules)**: `admin_set_ingredient_substitutes` rejects, writing nothing, with `22023` and a message naming the problem: a null swap array; more than 8 entries; an unknown ingredient or substitute id; a self swap; the same substitute twice; a rank or ratio outside the existing table checks; a note over 120 characters after trimming; and ranks that break the placement rule. For an ingredient that counts as alcoholic, the alcoholic substitutes must hold exactly ranks 1 to a (a at most 5) and the non alcoholic ones exactly ranks 6 to 5 + n (n at most 3). For any other ingredient, every substitute must be non alcoholic, holding exactly ranks 1 to n (n at most 5). "Alcoholic" means `public.is_alcoholic_category(category)`, null included. The editor runs the same checks on the client through one shared validator before it calls the RPC, showing each problem next to its row. Direct `insert`, `update`, and `delete` on `ingredient_substitutes` stay revoked for `anon` and `authenticated`.
- **AC-10 (who reviewed)**: `ingredients.substitutes_source` is `script`, `admin`, or null. It is null exactly when `substitutes_reviewed_at` is null (database check). The migration backfills `script` wherever `substitutes_reviewed_at` is set. The apply script's SQL sets `script`, the admin save sets `admin`, and "Mark as not reviewed" sets null.
- **AC-11 (no clobber)**: `propose-ingredient-substitutes --all` leaves out ingredients whose `substitutes_source` is `admin`, and prints how many it skipped. With `--include-admin` (only valid with `--all`), it includes them and writes each one's current swaps into its review entry (`current`), so the review shows what applying would replace, and it prints a warning. `apply-ingredient-substitutes` writes SQL that, when you run it, first raises an exception and changes nothing if any ingredient in the file has `substitutes_source = 'admin'` at that moment. That includes an admin save made after the file was generated. The guard runs right after `begin;` and before any delete. It locks the listed ingredient rows (`select ... for update`), so no admin save can land between the check and the writes, and its message names every admin edited ingredient (`apply blocked: admin edited ingredients: Gin, Lime; regenerate or pass --include-admin`). Its review stamp becomes `set substitutes_reviewed_at = now(), substitutes_source = 'script'`, so it satisfies the AC-10 check. With `--include-admin`, apply leaves out that guard. The default propose run (only `substitutes_reviewed_at is null`) is unchanged, and it never sees admin edited ingredients because an admin save marks them reviewed.
- **AC-12 (unsaved edits and concurrency)**: Leaving the editor (link, back, tab close) with unsaved edits prompts through the existing `leave-guard.tsx`. Two saves of the same ingredient run one after the other (the RPC locks the ingredient row), and the later one replaces the earlier one completely (last write wins). Nothing is merged and no partial list is ever stored.
- **AC-13 (rows that no longer fit)**: A category can change after a swap was saved (on the Ingredients page or by `classify-ingredients`). When a loaded row breaks the placement rule (an alcoholic substitute, or one with a null category, on a non alcoholic ingredient), the editor lists it under a "Doesn't fit anymore" heading with its reason, and Save is disabled until you remove it. A loaded row whose substitute moved between alcoholic and non alcoholic on an alcoholic ingredient is shown in the section its current category places it in (at the end of that section, in its old rank order). The editor marks the list as changed, so the next save renumbers it.
- **AC-14 (strings)**: Every new user facing string (tab label, list headings, filters, review states, editor headings, section names, row labels, ratio "Custom" label, disabled reasons, translation status lines, messages, confirm dialog) exists in every web locale file the existing `admin` strings live in, with no missing key warnings. Category values and English ingredient names stay as literals, like the food group labels in spec 0085.

## Decision

**Chosen option**: Option 2: an admin editor that saves through one whole list `security definer` RPC, with a source column guarding the scripts.

A new Swaps tab and editor page in the web admin read the swap tables directly (they are already publicly readable) and list ingredients through one admin read RPC. They write only through `admin_set_ingredient_substitutes`, which replaces one ingredient's list in a single locked transaction, updating kept rows in place so translations survive. `ingredients.substitutes_source` records who last reviewed, and the seed scripts refuse to overwrite `admin` rows unless told to.

**Implementation skills**: `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`) · `nextjs-app-router-patterns` (`wshobson/agents`, `.agents/skills/nextjs-app-router-patterns/`) · `vitest` (`antfu/skills`, `.agents/skills/vitest/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch**:

| Table | Change | Column / object | Type | Null | Constraint / notes |
|---|---|---|---|---|---|
| `ingredients` | new column | `substitutes_source` | text | yes | `ingredients_substitutes_source_check`: `substitutes_source in ('script', 'admin')`; `ingredients_substitutes_source_paired_check`: `(substitutes_reviewed_at is null) = (substitutes_source is null)`; add column, backfill `script` where `substitutes_reviewed_at is not null`, then add the paired check, all in one transaction |
| `ingredient_substitutes` | constraint changed | `ingredient_substitutes_ingredient_rank_key` unique (`ingredient_id`, `rank`) | | | dropped and recreated with the same name, `deferrable initially deferred`, so one transaction can swap the ranks of kept rows. Safe for existing SQL: every `on conflict` on this table targets the PK (`ingredient_id`, `substitute_ingredient_id`), never this key, and a deferrable constraint only fails as an `on conflict` arbiter itself |
| `ingredient_substitutes` | unchanged | `rank` 1 to 8, `ratio` numeric(4,2) 0.25 to 4, `note` trimmed 1 to 120, not self, generated `note_hash`, `updated_at` trigger | | | the RPC relies on these checks too |
| `ingredient_substitute_translations` | unchanged | | | | rows survive an in place update; staleness is the existing hash rule |

Relationships are unchanged. An ingredient has 0 to 8 one way swap rows (1:N), and a swap has 0 to 8 translations (1:N, `on delete cascade` from the swap). No new index is needed: the list RPC scans about 400 ingredients, and the PK plus the existing `substitute_ingredient_id` index cover the joins.

**State transitions** (an ingredient's swap review):
- not reviewed (`reviewed_at` and `source` null) → reviewed by `script` (apply SQL) or `admin` (admin save)
- reviewed by `script` → reviewed by `admin` (admin save); → reviewed by `script` again (apply SQL, allowed)
- reviewed by `admin` → reviewed by `admin` (admin save); → reviewed by `script` only with `--include-admin`; → not reviewed (Mark as not reviewed)
- reviewed by `script` → not reviewed (Mark as not reviewed)

Rows are untouched by Mark as not reviewed. From this spec on, only these three paths write the columns. The earlier migrations that also wrote `substitutes_reviewed_at` (20261123130000 and the reset in 20261201140000) have already run and are not edited; the backfill covers their results. Any future reset, in a migration or by hand in the SQL editor, must clear both columns together or the paired check rejects it.

**API surface**:

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `admin_list_ingredient_substitutes` (new RPC, `stable`, `security invoker`, `set search_path = ''`) | `rpc` | `p_query text` (null or blank = all; matched with `strpos(lower(name), lower(btrim(p_query))) > 0`, so `%` and `_` are literal), `p_not_reviewed bool`, `p_used_live bool`, `p_translations_pending bool`, `p_missing_na bool`, `p_doesnt_fit bool`, `p_page int` (0 based) | rows of `id, name, category, bar_count int` (ranks 1 to 5), `na_count int` (ranks 6 to 8), `reviewed_at, source, translations_pending bool, doesnt_fit bool, total_count bigint` (window count), ordered by `lower(name), id`, `limit 50 offset p_page * 50`. A page past the end returns no rows; the client then clamps to the last page it knows from an earlier total | admin check (`user_preferences.is_admin` for `(select auth.uid())`) at the top; execute revoked from `public` and `anon`, granted to `authenticated` | `42501 not authorized`; `22023` on a negative page |
| `admin_set_ingredient_substitutes` (new RPC, `security definer`, `set search_path = ''`) | `rpc` | `p_ingredient_id uuid`, `p_swaps jsonb`: array of `{ substitute_ingredient_id uuid, rank int, ratio numeric, note text \| null }`. Parsing: a non array, a missing key, a non uuid id, a non integer rank, or a non number ratio is `22023` ("malformed swap at index {i}"); ratio is rounded to 2 decimals (as `roundRatio` in the scripts) before the range check; note is trimmed with the same whitespace set as the table check, and null or blank both mean no note | void | same admin check; `select ... from public.ingredients where id = p_ingredient_id for update` before writing; execute granted to `authenticated`, revoked from `anon`, `public` | `42501`; `22023` with one message per AC-9 rule, checked in this order and reporting the first failure: `malformed swap at index {i}`, `unknown ingredient`, `too many swaps`, `unknown substitute {id}`, `self swap`, `duplicate substitute {id}`, `ratio out of range at index {i}`, `note too long at index {i}`, `alcoholic substitute for non alcoholic ingredient`, `ranks break placement rule` (the sorted ranks of each group compared with `generate_series(1, a)` and `generate_series(6, 5 + n)`, or `generate_series(1, n)`; nothing written) |
| `admin_clear_ingredient_substitutes_review` (new RPC, `security definer`, `set search_path = ''`) | `rpc` | `p_ingredient_id uuid` | void; a no op when already not reviewed | same admin check and row lock; grants as above | `42501`; `22023` unknown ingredient |
| `fetchAdminSubstituteList(client, filters)` (new, `packages/shared/src/adminSubstitutes.ts`) | function | `{ query, notReviewed, usedLive, translationsPending, missingNa, page }` | `{ ok: true, rows, total } \| { ok: false, message }` | caller's session | explicit error return, never throws |
| `fetchAdminSubstituteDetail(client, ingredientId)` (new, same file) | function | ingredient id | `{ ok: true, ingredient: { id, name, category, allergens, reviewedAt, source }, swaps: [{ substituteIngredientId, name, category, allergens, rank, ratio, note, noteHash, currentTranslationCount }] } \| { ok: false, reason: 'not_found' \| 'error', message }` | caller's session; plain PostgREST selects (`ingredients`, `ingredient_substitutes` with the substitute's `ingredients` row and `ingredient_substitute_translations (locale, source_note_hash)`), all already readable | `not_found` for no row or a malformed uuid |
| `fetchSubstituteCandidates(client)` (new, same file) | function | none | `{ ok: true, items: [{ id, name, category, allergens }] } \| { ok: false, message }`, sorted by name | caller's session; select on `ingredients` ordered by `name, id` (a stable order, so range paging never skips or repeats a row), paged in 1000 row ranges until a short page, so a PostgREST row cap never truncates it | explicit error return |
| `validateSubstituteList(input)` (new pure function, same file) | pure | ingredient category, ordered swaps with each substitute's category, ratio, and note | `{ ok: true, ranked }` with ranks from `substituteRanks`, or `{ ok: false, errors: [{ index, reason }] }`; reasons `self`, `duplicate`, `category_not_set`, `alcoholic_for_non_alcoholic`, `bar_full`, `na_full`, `full`, `ratio_range`, `note_length` | none | never throws |
| `saveAdminSubstitutes(client, ingredientId, swaps)` / `clearAdminSubstitutesReview(client, ingredientId)` (new, same file) | function | as the RPCs | `{ ok: true } \| { ok: false, message }` | caller's session | explicit error return |
| `addedAllergens(original, substitute)` (extracted from `pickSubstitutes`, `packages/shared/src/substitutes.ts`) | pure | two `allergens` arrays (nullable) | `{ added: Allergen[], unknown: boolean }` | none | none; `pickSubstitutes` then calls it, so its output is unchanged |
| `SUBSTITUTE_RATIO_PRESETS` (new const, `substitutes.ts`) | const | | `[0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4]` | | the ratio phrase steps plus 1 |

The list RPC and the save RPC read alcoholic status through `public.is_alcoholic_category`, and the client through `isAlcoholicCategory`. Spec 0076 already keeps these two in step.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| List | name, category | `ingredients.name`, `ingredients.category` |
| List | bar count / non alcoholic count | count of `ingredient_substitutes` rows with rank 1 to 5 / 6 to 8 for the ingredient |
| List | whether to show the non alcoholic count | `isAlcoholicCategory(category)` on the client |
| List | review state and date | `ingredients.substitutes_source` (null → "Not reviewed") and `substitutes_reviewed_at` |
| List | translations pending | in the RPC: exists a swap with `note is not null` and a `supported_locales` code `<> 'en'` with no translation whose `source_note_hash = note_hash` |
| List | doesn't fit | in the RPC: `is_alcoholic_category` of the ingredient and of each substitute against the stored rank (AC-2 Doesn't fit rule) |
| List | used in a live recipe | `exists (recipe_ingredients ri join recipes r on r.id = ri.recipe_id where ri.ingredient_id = i.id and r.deleted_at is null)` |
| List | total for paging | `count(*) over ()` in the RPC |
| Editor | sections and their caps | `isAlcoholicCategory(ingredient.category)` and `SUBSTITUTE_RULES` (`maxPerIngredient` 5, `maxNonAlcoholic` 3, `firstNonAlcoholicRank` 6) |
| Editor | a row's section | `substituteRanks` given the ingredient category and the substitute's current `ingredients.category` |
| Editor | substitute name, category chip | the substitute's `ingredients.name`, `ingredients.category` |
| Editor | ratio options | `SUBSTITUTE_RATIO_PRESETS`, plus the loaded `ratio` as "Custom" when it is not a preset |
| Editor | added allergens / check allergens | `addedAllergens(ingredient.allergens, substitute.allergens)`; labels from `ALLERGENS` and the spec 0043 strings |
| Editor | translation status n / total | n: count of the swap's translation rows whose `source_note_hash = note_hash` (loaded); total: count of `supported_locales` with code `<> 'en'`, read once with the detail |
| Save | whether a kept row's note changed | in the RPC: the trimmed new note (blank → null) `is distinct from` the stored note; rank, ratio, and note are each written only when distinct, so an untouched row keeps its `note_hash` and `updated_at` |
| Save (empty list, alcoholic ingredient) | confirm text | the ingredient's English name and `isAlcoholicCategory(category)` |
| Editor | "update after translate-catalog" line | the note field text differs from the loaded `note` |
| Editor | disabled reasons in the picker | `isAlcoholicCategory` of ingredient and candidate, candidate `category is null`, and the current section counts on screen |
| Save | ranks sent | `validateSubstituteList` → `substituteRanks` over the on screen order |
| Save | review time and source | `now()` and the literal `'admin'`, set inside the RPC |
| Mark as not reviewed | cleared values | null for both columns, set inside the RPC |
| Apply SQL guard | which ingredients are admin edited | `ingredients.substitutes_source` read when the SQL runs (not when the file is generated) |
| Propose `--include-admin` | `current` entries | read only select of the ingredient's `ingredient_substitutes` rows |

**Key invariants**:
- An ingredient's stored swaps always satisfy the placement rule at the moment they were written. Only the admin RPC and the apply SQL write them, and both check it (apply in the script, admin in the RPC).
- `substitutes_source` is null exactly when `substitutes_reviewed_at` is null.
- A save is all or nothing. The stored list equals the sent list.
- An unchanged note keeps its translations valid across a save that reorders or edits other fields.
- No script run replaces an admin edited ingredient unless `--include-admin` was passed when generating the SQL.
- The placement rule exists once in TypeScript (`substituteRanks`, `SUBSTITUTE_RULES`), shared by the scripts and the editor. The SQL RPC is its one database side check.

**Security model**:
- Pages: `requireAdminPage` (server redirect) on both routes. No admin data is rendered for non admins.
- Writes: only through the two new `security definer` RPCs with the `is_admin` check that `admin_set_recipe_pairings` uses, plus the existing apply SQL you run in the SQL editor. Table writes stay revoked from `anon` and `authenticated`. Both RPCs pin `search_path = ''` and schema qualify every name.
- Every new RPC revokes execute from `public` and `anon` and grants it to `authenticated` only.
- Reads: the list RPC is `security invoker` with the admin check, because it only aggregates data that is already public. The editor's detail and candidate reads use existing public select policies.
- No personal data, no compliance scope. No analytics events.

**Configuration required**: none.

**Critical test scenarios**:
- Happy path: for Lime, reorder lemon below grapefruit, change grapefruit's ratio to 0.75, and save. Reload Quick Build with lime 86'd and see grapefruit first at the scaled amount, verifies **AC-6**, **AC-8**.
- Translations survive: reorder two swaps without touching notes, and Spanish notes still show. Edit one note: that row shows English in `es`, and the row says "Translations update after translate-catalog" before save and "Translated 0/8" after, verifies **AC-4**, **AC-6**.
- Placement: for Gin, add Non alcoholic gin and it lands in "Non alcoholic swaps" at rank 6. For Lime, an alcoholic candidate is disabled with "alcoholic", and a null category candidate shows "category not set", verifies **AC-3**, **AC-5**.
- Caps: with 5 bar swaps, alcoholic candidates show "bar swaps full". A direct RPC call with 6 alcoholic swaps, or ranks 1, 2, 4, is rejected with `22023` and nothing changes, verifies **AC-5**, **AC-9**.
- Empty save on a spirit: removing every Gin swap asks for confirmation first; cancel saves nothing, verifies **AC-6**.
- Apply guard race: start the apply SQL in one SQL editor tab holding its guard locks, admin save the same ingredient; the save waits and the apply's result stands, verifies **AC-11**.
- Empty save: remove every swap and save. The list shows "Reviewed by admin", and Quick Build shows "No good substitute", verifies **AC-6**, **AC-10**.
- Mark as not reviewed: the rows still show in Quick Build, the list shows "Not reviewed", and a default `propose` run includes the ingredient, verifies **AC-7**, **AC-11**.
- No clobber: generate apply SQL, then admin save one of its ingredients, then run the SQL. It raises and nothing changes. `propose --all` skips the admin ingredient and reports the count. `--include-admin` writes `current`, verifies **AC-11**.
- Doesn't fit: change a substitute's category to `liqueur` on a lime swap. The editor lists it under "Doesn't fit anymore" and Save is disabled until it's removed, verifies **AC-13**.
- Filters: each filter alone and combined returns the right rows on a fixture with known counts, including the pending rule across every non English `supported_locales` code and the Doesn't fit rule; a search for `50%` matches literally, verifies **AC-2**.
- Concurrency: two saves fired together end with exactly one of the two lists stored, never a mix, verifies **AC-12**.
- Auth: a signed in non admin calling each RPC gets `42501`. An anonymous visitor to `/admin/swaps` is redirected. An authenticated direct insert into `ingredient_substitutes` is rejected, verifies **AC-1**, **AC-9**.
- Leave guard: edit a note, click another admin tab, and get the prompt, verifies **AC-12**.

## Build plan

Tracer Bullet: the first slice takes one real edit from the admin page through the RPC into Quick Build, then each later slice thickens one segment.

1. Migration (one transaction, a file you run in the SQL editor, with a rollback file in `supabase/rollbacks/` that drops the two named checks and the column, and a check file in `supabase/tests/`): add `ingredients.substitutes_source`, backfill `script`, then add both named checks. Recreate `ingredient_substitutes_ingredient_rank_key` as `deferrable initially deferred`. Create `admin_set_ingredient_substitutes`, `admin_clear_ingredient_substitutes_review`, and `admin_list_ingredient_substitutes` with their grants and revokes. The save RPC locks the ingredient row, validates the whole array first, deletes rows whose substitute is not in the array, updates kept rows (rank, ratio, and note only when changed), inserts new ones, then stamps `now()` and `admin`. Regenerate `database.types.ts`, satisfies **AC-9**, **AC-10**, **AC-12**, and the data layer for **AC-2**, **AC-6**, **AC-7**.
2. `packages/shared`: `adminSubstitutes.ts` with the fetchers, `validateSubstituteList`, save and clear functions (explicit result unions, unit tested beside the source, exported through the barrel). Extract `addedAllergens` from `pickSubstitutes` (its tests must pass unchanged). Add `SUBSTITUTE_RATIO_PRESETS`, satisfies **AC-4**, **AC-6**, **AC-9**.
3. Web thin thread: `/admin/swaps/[id]` page (`requireAdminPage`) and `apps/web/src/admin/admin-substitute-editor.tsx` with the loaded rows in their sections, ratio select, note field, move up and down, remove, and Save through a TanStack Query mutation that invalidates the detail and list keys. English strings first. Prove it end to end with the Lime scenario in Quick Build, satisfies **AC-3**, **AC-4** (ratio, note, reorder, remove), **AC-6**, **AC-8**.
4. Add swap: the type ahead combobox over `fetchSubstituteCandidates` (TanStack Query, 5 minute `staleTime`), with exclusions, disabled reasons, and placement into the right section, satisfies **AC-5**.
5. Row helpers: category chip, added allergen tags through `addedAllergens`, and translation status lines, satisfies **AC-4**.
6. List page: the Swaps tab in `admin-nav.tsx`, `/admin/swaps` with search, five filters, the Doesn't fit marker, pages of 50, review state, and pending marker, through `fetchAdminSubstituteList` with `keepPreviousData`, satisfies **AC-1**, **AC-2**.
7. Editor safety: Mark as not reviewed with confirm, the empty save confirm for alcoholic ingredients, the `leave-guard.tsx` hookup, the "Doesn't fit anymore" list and re-sectioning on load, and the not found state, satisfies **AC-7**, **AC-12**, **AC-13**, **AC-3**.
8. Scripts: `propose-ingredient-substitutes.ts` gains the admin skip under `--all` and `--include-admin` with `current` entries and the warning. `SubstituteReviewEntrySchema` gains an optional `current` field (so `validateSubstituteReviewFile` accepts `--include-admin` files). `apply-ingredient-substitutes.ts` emits the locking run time admin guard after `begin;` (left out with `--include-admin`) and changes its review stamp to `set substitutes_reviewed_at = now(), substitutes_source = 'script'`. Tests in `ingredientSubstituteProposals.test.ts`, satisfies **AC-10**, **AC-11**.
9. Strings: every new `admin` key in all web locale files the existing admin strings live in, satisfies **AC-14**.

## Consequences

**Positive**:
- A one line swap fix takes a minute in the browser instead of a propose, review, apply, and SQL editor round.
- Reorders and edits keep the existing translations wherever the note text didn't change, so translation work isn't thrown away.
- The list filters turn the remaining catalog work (unreviewed, untranslated, missing non alcoholic swaps) into something you can see and work through.
- Scripts and admin edits can coexist safely, with the source column making ownership explicit.

**Negative / tradeoffs**:
- An edited note shows in English for every other locale until you run `translate-catalog` and apply its SQL. That step stays manual.
- The placement rule now has a second enforcement point, in SQL, beside `substituteRanks` in TypeScript. A future change to the caps or rank ranges must change both (the rank check, `SUBSTITUTE_RULES`, and the RPC).
- Making the rank uniqueness deferrable means a duplicate rank is caught at commit instead of at the statement. Errors from the apply SQL then surface at the end of its transaction.
- Last write wins: if two admins edit the same ingredient at once, one silently loses their edit.
- The paired check makes hand fixes stricter: an ad hoc `update ingredients set substitutes_reviewed_at = null` in the SQL editor now fails unless it also clears `substitutes_source`.
- The apply SQL now fails as a whole when any listed ingredient was admin edited, so a big seed run can be blocked by one admin edit until you regenerate it or pass `--include-admin`.
- Quick Build shows the change only on its next service data fetch, so a bartender with cached data keeps the old swaps until then (existing behavior).

**Neutral**:
- One migration, applied by you in the SQL editor, plus a regenerated `database.types.ts`.
- Web only. There is no mobile admin.
- Bar specific swaps (spec 0065 follow up) remain out of scope. This edits the shared catalog.

## Follow-up

- [ ] Translate on save (an admin only Edge Function calling Haiku) if waiting for `translate-catalog` turns out to be painful in practice.
- [ ] A reverse view ("where is X used as a substitute") if it becomes useful when renaming or merging ingredients.
- [ ] Stale save check (send the loaded `substitutes_reviewed_at` and reject when it changed) if more admins join.
- [ ] Spec 0065's follow up "An admin page to edit swaps" is closed by this spec. Mark it done there when this ships.
