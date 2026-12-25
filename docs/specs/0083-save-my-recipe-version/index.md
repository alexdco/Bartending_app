# 0083. Save my version of a recipe

**Date**: 2026-12-05
**Status**: In Progress

## Summary

Anyone using the app, guest or signed in, can save their own private version of a catalog recipe ("Spicy Margarita"): change amounts, swap, add, or remove ingredients, and rewrite the method. Each version is a full copy (a snapshot) kept in two new owner only tables, so it never changes on its own. It remembers which recipe it came from, and it says so when that original is later edited. The recipe page gets an "Original | My version" switcher, and the unit toggle, strength estimate, and batch calculator all work on the version. A signed in user can send a version into the existing review queue (spec 0064). If the admin approves it, the new public recipe shows "A riff on Margarita".

## Requirements

**User stories**:
- As a home bartender, I want to save my own tweak of a recipe (less sugar, mezcal for tequila) so I can make my way again without remembering it.
- As that bartender, I want to switch between the original and my version on the recipe page, with my changes marked, so I can compare them at a glance.
- As someone who riffs a lot, I want several named versions per drink and one place to find them all.
- As someone who turned a cocktail into a mocktail, or swapped an 86'd (out of stock) ingredient during a shift, I want to keep that result as my version.
- As a proud author, I want to submit my version for review and have the published recipe credit the original it came from.
- As a privacy minded user, I want my versions to be visible to no one else, the admin included, until I choose to submit one.

**Acceptance criteria** (the contract, each criterion is IDed and independently checkable):

- **AC-1 (start from the recipe page)**: On the web recipe page and the mobile recipe screen, any session (guest or signed in) sees a "Make my version" action near the ingredient list on any catalog, admin, or community recipe. It opens the version editor (web `/[locale]/recipes/[slug]/my-version`, mobile stack screen `recipe/[id]/my-version`), prefilled with the name "My {recipe}" (translated string, recipe name in the current locale, cut to 100 characters), the recipe's ingredient lines in order (the localized ingredient name, linked to its catalog ingredient, plus the measure text), and the localized instructions. The editor and the version views are client rendered with `robots: { index: false }` and never appear in the sitemap.
- **AC-2 (editing lines)**: In the editor the user can change any line's name and measure, add a line, remove a line, and move a line up or down. A line's name field autocompletes from the ingredient catalog (the spec 0064 autocomplete). Picking a suggestion links the line to that ingredient. Typing a name that is not picked from the list keeps the line as free text with no link, and editing the text of a linked line removes its link until a suggestion is picked again. A free text line shows a small "Not in our ingredient list" hint and is skipped by pantry, allergen, and strength data. Measures are parsed with the shared `parseMeasure` (in `units.ts`) as the user types, exactly as recipe lines are, so units, ranges, and counted units behave the same.
- **AC-3 (limits)**: The form and the database enforce, after trimming (blank counts as empty): name 1 to 100 characters, instructions 1 to 2,000, 1 to 20 lines, line name 1 to 80, measure up to 50 or empty. These match spec 0064 AC-2, so every version fits the submit form. A violation shows a field error and nothing is saved. When a prefill (AC-1, AC-11, AC-12) already breaks a limit (an original with more than 20 lines, a long line name, measure, or instructions), the editor opens with those field errors shown and Save blocked until the user fixes them; nothing is cut silently except the name prefill. Every version text (name, line names, measures, instructions) is shown as plain text with line breaks kept, never as HTML or markdown.
- **AC-4 (caps)**: A user can keep at most 5 versions of one recipe and 100 in total. Creating a 6th version of a recipe fails with "You already have 5 versions of {recipe}"; creating the 101st fails with "You've reached 100 saved versions". The "Make my version" action stays visible and the message shows on save. Two racing creates never both pass a cap.
- **AC-5 (save, edit, leave)**: Save stores the version and returns to the recipe page with that version selected (AC-6). While saving, Save is disabled. A failed save keeps everything typed and shows "Couldn't save your version, try again". Edit (from the version header or My versions) opens the same editor with the saved content. Leaving the editor with unsaved changes asks "Discard your changes?" first (browser `beforeunload` plus in app navigation on web, the screen's back action on mobile).
- **AC-6 (switcher)**: When the user has at least one version of the recipe visible in the current mode (AC-13), the recipe page shows a switcher above the ingredient list: "Original" followed by each version's name, oldest first. It starts on Original. Selecting a version replaces the ingredient list and instructions with the version's, shows "Your version of {recipe}" with Edit, Delete, and Submit actions (AC-15), and marks lines against the original: "changed" (a matched line whose measure differs), "added" (a version line with no match), and a "Removed: {ingredient}" list under the ingredients for original lines with no match. Lines are matched by ingredient first (a linked line to an original line with the same ingredient, a free text line to an original line whose localized name is equal ignoring case and surrounding spaces), pairing duplicates in order, and only the lines left over are paired by position, so inserting or moving one line never marks the others. A linked line shows its ingredient's name in the current locale; a free text line shows its stored text; the Removed list uses the original's localized names. The image, glass, tips, ratings, comments, and My notes panel (spec 0079) stay the original's. On web the selection is `?version=<id>` (updated with `router.replace`, kept across the slug redirect like `mocktail=1` in spec 0076 AC-2); on mobile it is the `version` route param. An unknown id, another user's id, or a version hidden in the current mode is ignored and Original shows. Versions load on the client after the page renders and never appear in server rendered or cached HTML; while they load, no switcher shows, and a failed load shows nothing beyond a quiet "Couldn't load your versions" with Retry in the switcher's place.
- **AC-7 (tools on a version)**: With a version selected, the unit toggle (spec 0035 and 0054 formatting), the strength estimate (spec 0078), and the batch calculator (spec 0054) all compute from the version's lines. A free text line counts for strength exactly like an alcoholic line whose ABV is not reviewed (category null, `abv` null), so it gets the spec 0078 handling for that case. For batch it is a normal line. Any line, linked or free text, whose measure doesn't parse behaves like any unparsed amount in those features. Per line pantry and shopping list buttons are not shown on version lines. Share, Print, the shopping list's "add all", Quick Build, and the mocktail switch always act on the original: the mocktail switch is hidden while a version is selected, and selecting a version turns it off.
- **AC-8 (original changed notice)**: At save, the version stores a fingerprint of the original's English instructions and ingredient lines. When the original's current fingerprint differs, the version shows "The original has changed since you saved this version" with "View original" (selects Original) and "Dismiss" (stores the current fingerprint, so the notice goes away until the next change). Changes to the image, fame, region, tags, or translations never trigger it; an ingredient merge by the import job does, and that is accepted. The notice shows only while the original is readable. Saving an edit also stores the current fingerprint, so an edit clears a pending notice (intended: the user has just reviewed the version). When the original is unreadable at save time, the stored fingerprint is kept unchanged. Dismiss does not change the version's `updated_at`, so it never makes an open editor stale.
- **AC-9 (original unavailable)**: When the original is soft deleted, no longer visible to the user, or hard deleted, the version is kept. It opens in the standalone version view (web `/[locale]/saved/versions/[id]`, mobile `saved/versions/[id]`), which shows the version's name, lines, instructions, units, strength, batch, Edit, Delete, and Submit, with "Based on {original name} (no longer available)" (the name stored at save) and the placeholder glass image. If the original becomes visible again, the version links back to it.
- **AC-10 (My versions)**: The Saved screen (spec 0073) shows a "My versions" row pinned directly under the "Made it" row, with the visible version count ("3 versions", plural through i18n) and the image of the original of the most recently updated visible version (placeholder glass when it has none or there are no versions). The row always shows, reading "0 versions" when empty, and cannot be renamed, deleted, or shared. It opens `/[locale]/saved/versions` (web) or `saved/versions` (mobile): versions grouped under their original's translated name (or the stored name plus "no longer available"), groups ordered by their most recent `updated_at`, versions inside a group by `updated_at` newest first, each row showing the version name, "Updated {date}" (the locale's date format, as spec 0079 dates), and its submission status (AC-16). The row and list show for guests too, and both count only versions visible in the current mode (AC-13). A row opens the recipe page with that version selected when the original is visible in the current mode, and the standalone view otherwise. With none it shows "No versions yet. Tap Make my version on any recipe." A failed load shows "Couldn't load your versions" with Retry.
- **AC-11 (start from a mocktail)**: With the spec 0076 mocktail switch on, the recipe page shows "Save as my version" beside it. It opens the editor prefilled with the mocktail version as shown: each swapped line uses the selected swap's ingredient (linked) and its adjusted amount as measure text, lines with no swap keep the original, the name prefill is "My {recipe} mocktail", and the instructions are the original's. The version records origin `mocktail`.
- **AC-12 (start from a swap)**: In the Quick Build 86'd banner (spec 0065), on web and mobile, each listed swap shows "Save as my version" when the open recipe is a catalog, admin, or community recipe, never for a house recipe. It opens the editor prefilled with the original recipe and only that line swapped: the swap's ingredient (linked) and its adjusted amount (the spec 0065 ratio applied through `formatSubstituteAmount`; an unparseable amount keeps the original measure text). The version records origin `substitution`.
- **AC-13 (mocktails only mode)**: In mocktails only mode (spec 0063), a version is shown only when every one of its lines is linked to an ingredient that the spec 0063 mocktail safe rule accepts. Other versions stay stored but are hidden from the switcher, My versions, and the Saved row count and image, and come back when the mode is turned off. An alcohol free version of an alcoholic original opens in the standalone view in this mode.
- **AC-14 (delete)**: Delete (from the version header, the standalone view, or the editor) asks "Delete {name}? This can't be undone." Confirming deletes the version and its lines, selects Original, and refreshes the switcher and My versions. A failed delete keeps the version and shows "Couldn't delete your version, try again". A submission made from the version is not affected (its link to the version becomes empty).
- **AC-15 (submit)**: Submit on a version is shown outside mocktails only mode; in that mode no session, guest or signed in, sees it (spec 0064 AC-20). A guest (anonymous session) gets "Sign in to submit your version", linking to sign in. For a signed in user it opens the spec 0064 submit form (web `/[locale]/my-recipes/new?fromVersion=<id>`, the matching mobile screen) prefilled with the version's name, lines (name and measure), and instructions, the original's glass, and an alcoholic status of "Non alcoholic" when every line is linked and mocktail safe, else the original's status. Every spec 0064 rule applies (display name, pending cap, daily cap, block, duplicate name warning, optional photo and note). The submission's `locale` is the current UI locale, as in spec 0064 AC-1. The saved submission records the version it came from and the version's original recipe, set once when the submission is created and never changed by any later edit or resubmit.
- **AC-16 (submission status on the version)**: The version header and its My versions row show the status of the version's newest submission: "Waiting for review", "Published" (linking to the live recipe, or "Removed from the catalog" as in spec 0064 AC-6), or "Not accepted" with the reason. While one is pending, Submit is replaced by "Waiting for review" and a second pending submission from the same version is refused (`version_pending`). On a rejected one, "Submit again" opens that submission's spec 0064 edit form with name, lines, and instructions refreshed from the version's current content, keeping the submission's photo, glass, note, alcoholic status, and its link to the original (also when the version is later deleted, since the link was set at create). After one is published, Submit creates a new submission. Withdrawing a submission (spec 0064) removes the status. Editing the version never changes a submission already sent.
- **AC-17 (riff credit)**: Approving a submission that records an original copies it to the new recipe. On web and mobile, that recipe's detail page shows "A riff on {original}" (translated name, linking to it) next to the "Submitted by" line, only while the original is visible to the reader; otherwise no riff line shows. On web the Recipe JSON-LD gets `isBasedOn` with the original's canonical URL when it is visible. The admin review screen (spec 0064 AC-11) shows "Based on {original}" with a link. Spec 0030 admin edits and every import or cleanup job never change it.
- **AC-18 (conflicts)**: Saving an edit sends the `updated_at` the editor loaded. If the version changed on another device meanwhile, the save fails with "This version changed on another device. Reload to see it" plus a Reload action, and the typed edits stay in the form until the user reloads. The switcher and My versions refetch when the window or screen regains focus.
- **AC-19 (privacy)**: Another user's session cannot read, create, change, or delete a user's versions or their lines through the table API or any function: it sees zero rows. No admin policy exists. A client cannot write a row with another user's `user_id` or attach lines to another user's version. Version content never appears in comments, ratings, collections, the print view, share cards, Open Graph images, or the sitemap. The admin sees a version's content only as the copy inside a submission.
- **AC-20 (account lifecycle)**: Deleting an account, including idle guest cleanup (spec 0017), deletes all of that user's versions and lines; their submissions follow spec 0064 AC-17. Upgrading a guest to a new account keeps the same user and so keeps the versions. A guest who switches to an existing account leaves the guest's versions on the abandoned guest account (the existing guest data warning covers it), as spec 0079 AC-9 does.
- **AC-21 (database rules)**: Clients cannot insert or update either table directly; the only write paths are the database functions below. The database enforces every AC-3 limit, the AC-4 caps (two racing creates never both pass), line `sort_order` 0 to 19 and unique per version, a known `amount_unit` when set, `amount_value` above 0 when set, `amount_max_value` above `amount_value` when set and only with a value, `origin` in (`recipe_page`, `mocktail`, `substitution`), at most one pending submission per version, that a version's original never changes after creation (except becoming empty when the original is hard deleted), and that a submission's `source_version_id` and `based_on_recipe_id` never change after its creation.
- **AC-22 (analytics)**: Through new builders in the shared `analytics.ts`, after the write succeeds, the app sends `recipe_version_saved` (`action`: `created` or `updated`, `origin`, `recipe_id`, `line_count`, `free_text_line_count`), `recipe_version_deleted` (`recipe_id`), and `recipe_version_submit_opened` (`recipe_id`, `resubmit` boolean). No version name, line text, or instructions go in any property.
- **AC-23 (strings and accessibility)**: Every new string exists in all 9 web and mobile locale files (machine drafts allowed for unlaunched locales, spec 0045 flow). The switcher is a labelled tab list (web `role="tablist"`, mobile accessible role `tab` with selected state). "changed", "added", and "Removed" marks are text, not color alone. The editor's move up and move down buttons name the line ("Move {ingredient} up"), and every field has a label.

## Decision

**Chosen option**: Option 1: Two owner only snapshot tables written through a checked save function, linked to submissions by id

A version is a full copy in `recipe_versions` plus `recipe_version_ingredients`. Clients can read and delete their own rows under row level security (database rules that limit each row to its owner) but cannot insert or update them; every write goes through one security definer `save_recipe_version` function (it runs with the table owner's rights and checks the caller itself), which enforces the limits and caps and replaces the lines in one transaction. Reads go through security invoker functions (they run as the caller), so recipe visibility and ownership come from the existing policies. Submissions gain `source_version_id` and `based_on_recipe_id`, and approved recipes gain `based_on_recipe_id`.

**Implementation skills**: `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`) · `nextjs-app-router-patterns` (`wshobson/agents`, `.agents/skills/nextjs-app-router-patterns/`) · `react-native-best-practices` (`callstackincubator/agent-skills`, `.agents/skills/react-native-best-practices/`) · `posthog-instrumentation` (`posthog/posthog-for-claude`, `.agents/skills/posthog-instrumentation/`) · `vitest` (`antfu/skills`, `.agents/skills/vitest/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch**:

`recipe_versions` (new)

| Column | Type | Null | Rules |
|---|---|---|---|
| `id` | uuid PK | no | `default gen_random_uuid()`; the client supplies it on create so a retried create cannot make two rows |
| `user_id` | uuid FK → `auth.users(id)` **on delete cascade** | no | `default auth.uid()` |
| `recipe_id` | uuid FK → `recipes(id)` **on delete set null** | yes | set at create; a trigger rejects any update that changes it except to null (so the hard delete's `set null` works) |
| `original_name` | text | no | the original's English `recipes.name` at create, for the "no longer available" label |
| `original_fingerprint` | text | yes | `recipe_content_fingerprint(recipe_id)` at create, then at each save or Dismiss when that value is not null (a null result keeps the stored value); null only when the original was unreadable at create |
| `name` | text | no | check trimmed, 1 to 100 |
| `instructions` | text | no | check trimmed, 1 to 2,000 |
| `origin` | text | no | check in (`recipe_page`, `mocktail`, `substitution`) |
| `created_at`, `updated_at` | timestamptz | no | `default now()`; `updated_at` is set explicitly by `save_recipe_version` (no generic trigger, so a Dismiss never moves it); it is the AC-18 concurrency token |

Indexes: `(user_id, recipe_id, created_at)` for the switcher and the per recipe cap, `(user_id, updated_at desc)` for My versions, `(recipe_id)` for the FK.

`recipe_version_ingredients` (new)

| Column | Type | Null | Rules |
|---|---|---|---|
| `version_id` | uuid FK → `recipe_versions(id)` **on delete cascade** | no | PK part |
| `sort_order` | smallint | no | PK part, check 0 to 19 |
| `ingredient_id` | uuid FK → `ingredients(id)` **on delete set null** | yes | null means a free text line |
| `name` | text | no | check trimmed, 1 to 80 |
| `measure` | text | yes | check null or trimmed 1 to 50 |
| `amount_value` | numeric | yes | check null or above 0 |
| `amount_max_value` | numeric | yes | same check as `recipe_ingredients` (`validAmountMax`): null, or above `amount_value` with `amount_value` set |
| `amount_unit` | text | yes | same check as `recipe_ingredients.amount_unit` (the `RECOGNIZED_UNITS` list) |

Index: `(ingredient_id)` for the FK. No `user_id` column: ownership comes from the parent version through RLS.

`recipe_submissions` (changed): `+ source_version_id uuid null` FK → `recipe_versions(id)` **on delete set null**; `+ based_on_recipe_id uuid null` FK → `recipes(id)` **on delete set null**. Both are set only when the submission row is created; a trigger rejects any later change except to null (the FK actions). Partial unique index `(source_version_id) where status = 'pending'` (AC-16, AC-21).

`recipes` (changed): `+ based_on_recipe_id uuid null` FK → `recipes(id)` **on delete set null**; check `based_on_recipe_id is null or source = 'community'`; check `based_on_recipe_id <> id`. Index on it.

Relationships: user 1:N versions · recipe 1:N versions (zero after a hard delete) · version 1:N lines (1 to 20) · ingredient 1:N lines · version 1:N submissions (at most one pending) · original recipe 1:N community recipes through `based_on_recipe_id`.

Derived at read time, never stored: whether a version is mocktail safe (AC-13), its alcoholic status prefill (AC-15), its newest submission's status (AC-16), whether the original changed (AC-8), and the changed/added/removed marks (AC-6).

**State transitions**: a version has no status column. Its lifecycle is created → edited (any number of times) → deleted. Its displayed submission state is derived from its newest linked submission, whose own machine is spec 0064's (`pending` → `approved` | `rejected`, `rejected` → `pending`, withdrawn deletes it). From the version: none or withdrawn → Submit; `pending` → "Waiting for review" (Submit blocked); `rejected` → "Submit again" (reopens that row); `approved` → Submit (new row).

**API surface**:

All new functions are `set search_path = ''`, have `execute` revoked from `anon` and `public` and granted to `authenticated` (guests are anonymous sessions in the `authenticated` role, as in spec 0079), and raise explicit codes (`raise exception using errcode = 'P0001', message = '<code>'`) that `packages/shared/src/recipeVersions.ts` maps to typed results, the project's error return pattern.

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `save_recipe_version` | rpc, plpgsql, **security definer** (checks `auth.uid()` itself) | `p_id` uuid (req, new or existing), `p_recipe_id` uuid (req on create, ignored on update), `p_name`, `p_instructions`, `p_lines` jsonb (array of `{ingredient_id \| null, name, measure \| null, amount_value, amount_max_value, amount_unit}` in order), `p_origin` (create only), `p_expected_updated_at` (null on create, req on update) | `{ id, updated_at }` | any session (owner) | `invalid_name`, `invalid_instructions`, `invalid_lines`, `invalid_line` (with index), `recipe_not_found` (original not visible at create), `recipe_cap`, `total_cap`, `stale`, `not_found` |
| `delete from recipe_versions` | table API under RLS | `id` | | owner | 0 rows deleted → `not_found` |
| `acknowledge_recipe_version_original` | rpc, plpgsql, security definer | `p_id` | `{ original_fingerprint_set boolean }`; sets `original_fingerprint` to the current value when not null, leaves `updated_at` alone | owner (`user_id = auth.uid()` checked) | `not_found` |
| `fetch_recipe_versions` | rpc, sql stable, security invoker | `p_recipe_id`, `p_locale`, `p_mocktails_only` | rows: `id`, `name`, `instructions`, `origin`, `updated_at`, `original_changed` bool, `lines` jsonb (each line plus the linked ingredient's `category`, `is_staple`, `allergens`, `abv`, `volume_role`), `submission` jsonb or null (`id`, `status`, `rejection_reason`, `approved_recipe_id`, `approved_recipe_removed`) | any session | none (empty when nothing or the recipe isn't visible) |
| `fetch_recipe_version` | rpc, sql stable, security invoker | `p_id`, `p_locale`, `p_mocktails_only` (a version hidden by AC-13 returns `not_found`) | one row: the `fetch_recipe_versions` fields plus `recipe_id`, `original_name`, `original_visible` bool, the original's translated name, slug, glass, `alcoholic_status`, `image_url` when visible, and `mocktail_safe` bool | owner | `not_found` |
| `fetch_my_recipe_versions` | rpc, sql stable, security invoker | `p_locale`, `p_mocktails_only` | up to 100 rows: `id`, `name`, `updated_at`, `recipe_id`, `original_visible` (visible to the caller and, in mocktails only mode, mocktail safe), the original's translated name (else `original_name`), slug, `image_url`, `submission` jsonb as above | any session | none |
| `my_version_submissions` | sql stable, **security definer** (internal helper), `execute` granted to `authenticated` only | `p_version_ids uuid[]` | per version, the submission with the latest `submitted_at` (ties by `id`) among rows where `author_id = auth.uid()` (the filter is written in the body, not left to RLS): `source_version_id`, `id`, `status`, `rejection_reason`, `approved_recipe_id`, `approved_recipe_removed` (true when the approved recipe is missing or its `deleted_at` is set, as spec 0064 AC-6). Never screening fields | called by the three reads above | none |
| `recipe_content_fingerprint` | sql stable, security invoker | `p_recipe_id` | `md5(jsonb_build_array(btrim(r.instructions), coalesce(jsonb_agg(jsonb_build_array(ri.sort_order, ri.ingredient_id, coalesce(ri.measure, '')) order by ri.sort_order), '[]'))::text)` over the English `recipes.instructions` column (never a translation row) and its `recipe_ingredients`; null when the recipe isn't readable by the caller | internal | none |
| `version_is_mocktail_safe` | sql stable, security invoker | `p_version_id` | true when the version has no free text line and every linked ingredient passes the same per ingredient test `mocktail_safe_recipes` uses (extract that test into a shared SQL function if it isn't one yet, and make the view use it) | internal | none |
| `save_recipe_submission` (changed) | rpc, unchanged security | adds `p_source_version_id uuid default null`, read only when the call creates the row; on an edit it is ignored and the stored link is kept | unchanged | unchanged | adds `invalid_version` (on create, not the caller's version), `version_pending` (a `unique_violation` on the partial index, caught on both the insert and the rejected to pending update) |
| `fetch_my_recipe_submission` (changed) | unchanged | unchanged | adds `source_version_id` | unchanged | unchanged |
| `admin_fetch_recipe_submission` (changed) | unchanged | unchanged | adds `based_on` (`id`, name, slug, or null) | admin | unchanged |
| `admin_approve_recipe_submission` (changed) | unchanged | unchanged | copies the submission's `based_on_recipe_id` into the new recipe | admin | unchanged |
| `fetch_recipe_detail` (changed) | unchanged | unchanged | adds `based_on` (`id`, translated name, slug) when the recipe has one and it is visible to the caller, else null | unchanged | unchanged |

`save_recipe_version` steps, in order:
0. `auth.uid()` null → `not_found`. Because the function is security definer, RLS does not apply inside it: every read filters `user_id = auth.uid()` explicitly, and "the original is readable" means the same predicate the `recipes_select` policy uses (put it in one SQL function, `recipe_is_visible(p_recipe_id)`, used here and by `acknowledge_recipe_version_original`, so the rule lives once). The fingerprint is computed only when that predicate holds.
1. Validate every field and line (AC-3, AC-21); on failure raise the matching `invalid_*` code.
2. Take `pg_advisory_xact_lock(hashtextextended('recipe_versions:' || auth.uid()::text, 0))` so cap checks and the insert run one at a time per user (the spec 0079 limit pattern).
3. Look up `p_id` without the owner filter. A row owned by someone else → `not_found` (checked before any insert, so no `unique_violation` path exists).
4. No row: it is a create. The original must be visible (else `recipe_not_found`). Count the caller's versions of that recipe (≥ 5 → `recipe_cap`) and in total (≥ 100 → `total_cap`), then insert with `user_id = auth.uid()`, `original_name`, `original_fingerprint`, `origin`, and `updated_at = now()`.
5. The caller's row exists and `p_expected_updated_at` is null: it is a retried create. Return the stored `{ id, updated_at }` without writing.
6. The caller's row exists and `p_expected_updated_at` is set: different from `updated_at` → `stale`. Otherwise update `name`, `instructions`, `updated_at = now()`, and `original_fingerprint` only when the original is visible (else keep it).
7. On a create or update, delete the version's lines and insert `p_lines` with `sort_order` = array index.
8. Return `id` and `updated_at`.

Client side (shared `recipeVersions.ts`): types (`RecipeVersion`, `RecipeVersionLine` with `ingredientId: string | null`), form validation mirroring AC-3, line building with `parseMeasure`, the AC-6 diff (`diffVersionLines(original, version)`: pass 1 pairs each linked version line with the first unpaired original line of the same `ingredient_id`, and each free text line with the first unpaired original line whose localized name matches after `trim` and `toLocaleLowerCase`, both in order; pass 2 pairs the leftovers by position; a pair whose measure differs (compared after trim) → changed; an unpaired version line → added; an unpaired original line → removed), adapters from version lines to the strength and batch inputs, the prefill builders for AC-1, AC-11, and AC-12, the alcoholic status prefill for AC-15, and error code mapping. Query keys on both apps: `['recipe-versions', recipeId, locale, mocktailsOnly]`, `['recipe-version', id, locale]`, `['my-recipe-versions', locale, mocktailsOnly]`; any save, delete, or Dismiss refreshes all three for that recipe, and a submission save also refreshes them.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Editor prefill (AC-1) | name, lines, linked ingredient ids, measures, instructions | the already loaded `fetch_recipe_detail` in the current locale; "My {recipe}" from the locale messages |
| Editor prefill (AC-11) | swapped lines and amounts | the page's `buildMocktailVersion` result (spec 0076) with the current picks |
| Editor prefill (AC-12) | the swapped line's ingredient and amount | the banner's picked substitute (spec 0065) and `formatSubstituteAmount` on the original line |
| Save | `amount_value`, `amount_max_value`, `amount_unit` per line | `parseMeasure(measure)` on the client, checked by the database |
| Save | `original_name` | `recipes.name` (English) read inside the function |
| Save, Dismiss | `original_fingerprint` | `recipe_content_fingerprint(recipe_id)` inside the function |
| Cap check | counts | `count(*)` over the caller's `recipe_versions` under the advisory lock |
| Switcher | which versions, their order | `fetch_recipe_versions`, `created_at` ascending |
| Switcher | selected version | web `?version` query, mobile `version` route param |
| Version view | changed/added/removed marks | `diffVersionLines` over the original detail lines and the version lines |
| Version view | line names | linked line: the ingredient's name in `p_locale`, joined in the fetch (same resolution as `fetch_recipe_detail`); free text line: the stored `name` |
| Version view | strength, batch, unit display | the version's lines plus the joined ingredient `abv`, `volume_role`, `category` (free text: all null) |
| Notice (AC-8) | original changed | `original_changed` = `current is not null and original_fingerprint is distinct from current`, where `current = recipe_content_fingerprint(recipe_id)`; so false when the original isn't readable (AC-9 covers that) |
| Submit (AC-15) | submission `locale` | the current UI locale, as spec 0064 |
| Standalone view (AC-9) | "Based on {name} (no longer available)" | `original_visible` false, `original_name` |
| Mocktails only (AC-13) | hide or show | `p_mocktails_only` from the existing spec 0063 preference, as the collections screens pass it, and `version_is_mocktail_safe` |
| Saved row (AC-10) | count, image | length of `fetch_my_recipe_versions` (at most 100, so the list call serves both), image of the first row |
| Submit prefill (AC-15) | name, ingredients, instructions | `fetch_recipe_version` |
| Submit prefill (AC-15) | glass, alcoholic status | the original's glass and `alcoholic_status` from `fetch_recipe_version`; "Non alcoholic" when `mocktail_safe` |
| Submission row | `source_version_id`, `based_on_recipe_id` | `p_source_version_id`; `based_on_recipe_id` = that version's `recipe_id` read inside the function (never from the client) |
| Status (AC-16) | status, reason, live link | `my_version_submissions` |
| Riff line (AC-17) | original's name and link | `fetch_recipe_detail.based_on` |
| JSON-LD (AC-17) | `isBasedOn` URL | the canonical recipe URL builder already used for the page, on `based_on.slug` |
| Resubmit (AC-16) | which submission to reopen | `submission.id` when its status is `rejected` |

**Key invariants**:
- A version's `recipe_id` never changes after create; its lines are always 1 to 20 with contiguous `sort_order` from 0.
- Every write to a version or its lines is by its owner; lines are only written inside `save_recipe_version`.
- At most 5 versions per user and recipe, 100 per user, under concurrency.
- At most one `pending` submission per version.
- `recipes.based_on_recipe_id` is set only on community recipes, only by approval, and never equals the recipe's own id.
- No version content is ever rendered server side or cached, and all of it renders as plain text.
- A submission's `source_version_id` and `based_on_recipe_id` are fixed at its creation.

**Security model**:
- `recipe_versions`: RLS on; select and delete policies for `authenticated` with `user_id = (select auth.uid())`. No insert or update policy, and insert and update are revoked from `anon`, `authenticated`, and `public`. No admin policy.
- `recipe_version_ingredients`: RLS on; select and delete when `exists (select 1 from public.recipe_versions v where v.id = version_id and v.user_id = (select auth.uid()))`. No insert or update policy or grant.
- Writes: only the security definer `save_recipe_version` and `acknowledge_recipe_version_original`, owned by `postgres`, `set search_path = ''`, each checking ownership with `auth.uid()` in its own body (AC-19, AC-21). This is the spec 0064 pattern for tables clients may not write.
- Reads: security invoker functions, so they see only the caller's rows and only recipes the caller may see. The one security definer helper (`my_version_submissions`) filters `author_id = auth.uid()` explicitly and returns no screening fields.
- Submission writes keep spec 0064's rules: non anonymous, not blocked. `p_source_version_id` must belong to the caller.
- No compliance scope: versions hold recipe text, no personal data beyond the user's own writing.

**Configuration required**: none (no new environment variables, secrets, or services).

**Critical test scenarios**:
- Happy path: a guest opens a Margarita, makes "Spicy Margarita" swapping tequila for mezcal and adding a free text "chili tincture", saves, sees the switcher with changed and added marks, toggles oz to ml, sees the strength change, and finds it under Saved, My versions, verifies **AC-1**, **AC-2**, **AC-5**, **AC-6**, **AC-7**, **AC-10**
- Caps under concurrency: two parallel creates of a 5th and 6th version of one recipe leave exactly 5; the 101st overall is refused, verifies **AC-4**, **AC-21**
- Conflict: edit on two devices; the second save gets `stale` and keeps its text, verifies **AC-18**
- Original changes: an admin edits the Margarita's English instructions; the version shows the notice; a translation update alone does not; Dismiss clears it, verifies **AC-8**
- Original removed: soft delete the original; the version opens in the standalone view with "no longer available"; hard delete keeps the version with `recipe_id` null, verifies **AC-9**
- Mocktails only: a mocktail version of an alcoholic original shows in My versions and opens standalone; an alcoholic version and one with a free text line are hidden, verifies **AC-11**, **AC-13**
- Submit and credit: a signed in user submits a version; a second submit while pending is refused; the admin sees "Based on Margarita" and approves; the new recipe shows "A riff on Margarita" and `isBasedOn`; reject, then "Submit again" reopens the same row with refreshed content, verifies **AC-15**, **AC-16**, **AC-17**
- Auth/permission: user B calling every read function, `save_recipe_version` with user A's id, and the table API on A's versions and lines gets zero rows or `not_found`; a guest's direct call to `save_recipe_submission` with a version id is rejected as anonymous, verifies **AC-15**, **AC-19**

## Build plan

Tracer Bullet: one thin real thread first (web, create and view), then thicken segment by segment.

1. **Thread on web.** First migration: `recipe_versions`, `recipe_version_ingredients`, RLS, grants (no client insert or update), the `recipe_id` trigger (only a change to null allowed), `recipe_is_visible`, `recipe_content_fingerprint`, `save_recipe_version` (security definer: create, retried create, update, caps, stale), `fetch_recipe_versions`, `fetch_recipe_version`, `acknowledge_recipe_version_original`, and the mocktail safe ingredient test extracted into a shared SQL function that both `mocktail_safe_recipes` (rewritten to use it, results unchanged) and `version_is_mocktail_safe` call; regenerate `database.types.ts`. Shared `packages/shared/src/recipeVersions.ts` (types, validation, `parseMeasure` line building, prefill builders, diff, error mapping). Web "Make my version" on the recipe page, the editor route with autocomplete, add, remove, reorder, the switcher with `?version`, diff marks, and the version header, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-5**, **AC-6**, **AC-19**, **AC-21**
2. **Web version tools and lifecycle.** Unit toggle, strength, and batch on version lines through adapters; hiding per line pantry and shopping buttons and the mocktail switch; edit with the stale guard and unsaved changes prompt; delete with confirm; the original changed notice with Dismiss; focus refetch, satisfies **AC-7**, **AC-8**, **AC-14**, **AC-18**
3. **Web My versions and standalone view.** `fetch_my_recipe_versions` (second migration if task 1 has shipped), the pinned Saved row, `/[locale]/saved/versions`, `/[locale]/saved/versions/[id]`, mocktails only filtering, original unavailable handling, satisfies **AC-9**, **AC-10**, **AC-13**
4. **Web extra entry points.** "Save as my version" beside the mocktail switch and in the Quick Build 86'd banner (catalog, admin, and community recipes only), satisfies **AC-11**, **AC-12**
5. **Submission link and credit (web plus admin).** Migration: the `recipe_submissions` and `recipes` columns, checks, the partial unique index, `my_version_submissions`, and the changed `save_recipe_submission`, `fetch_my_recipe_submission`, `admin_fetch_recipe_submission`, `admin_approve_recipe_submission`, `fetch_recipe_detail`; regenerate types; extend `packages/shared/src/submissions` (prefill from a version, new error codes). Web Submit and guest prompt, `?fromVersion` prefill on new and edit, status on the version and in My versions, "Submit again", the riff line and `isBasedOn`, "Based on" in admin review, satisfies **AC-15**, **AC-16**, **AC-17**
6. **Mobile.** The editor screen, switcher with the `version` param, marks, tools, notice, delete, Saved row, `saved/versions` and `saved/versions/[id]`, mocktail and Quick Build entries, Submit with prefill and status, the riff line, satisfies **AC-1** to **AC-18** on mobile
7. **Finish.** Analytics builders and events, strings in every locale, accessibility labels and roles, `supabase/tests/recipe_versions_check.sql` (RLS isolation, direct table insert and update refused, caps under concurrency, retried create, stale, Dismiss leaves `updated_at`, `recipe_id` immutability with hard delete still working, submission link immutability, unique pending on both paths, fingerprint stability and null handling, `mocktail_safe_recipes` unchanged after the rewrite, account deletion cascade), and unit tests beside `recipeVersions.ts` (validation, diff, prefills, adapters, error mapping), satisfies **AC-19**, **AC-20**, **AC-21**, **AC-22**, **AC-23**

## Consequences

**Positive**:
- Versions reuse the shapes the app already computes with (`parseMeasure`, the ingredient joins), so units, strength, and batch work on them with thin adapters, not new math.
- Owner only RLS and security invoker reads follow spec 0079, so privacy holds by construction and the admin cannot read versions.
- Submitting reuses the whole spec 0064 pipeline (screening, caps, review); this feature adds only a link and a credit line.

**Negative / tradeoffs**:
- Snapshots go stale on purpose; the fingerprint notice tells the user but never merges the original's fixes into the version.
- A free text line gets no pantry, allergen, or strength data, so a version full of free text has a weaker strength estimate.
- Version names, lines, and instructions are stored in the language the user wrote them in and are never translated.
- The recipe page carries one more client side state (version) next to mocktail, units, and batch, which raises the test surface of an already busy page.
- `fetch_recipe_detail`, `save_recipe_submission`, and the admin approve function change again, touching a GA feature (spec 0064) that is still in progress.

**Neutral**:
- Two migrations normally (versions, then the submission link); the third (My versions read) only if task 1 ships before task 3.
- The "Made it" log (spec 0079) still logs the original even while a version is selected.
- The mocktail safe test may need extracting into a shared SQL function so `mocktail_safe_recipes` and `version_is_mocktail_safe` agree.

## Follow-up

- [ ] Guest versions live on the anonymous account; clearing the app's storage or signing out as a guest loses them with no warning (the same limit spec 0079 accepts). Consider a warning later.
- [ ] Later, consider logging makes against a version (a nullable `version_id` on `made_it_entries`), declined for now.
- [ ] Later, consider offering known swaps inside the version editor (spec 0065 data), declined for now.
- [ ] The scope row for feature 102 mentions "features 32, 68": spec 0030 (admin edits keep `based_on_recipe_id`) and spec 0064 change here; their verify docs may want a line for the new columns.
