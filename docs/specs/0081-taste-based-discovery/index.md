# 0081. Taste based discovery

**Date**: 2026-12-04
**Status**: In Progress

## Summary

Users take a short taste quiz: eight tastes (sweet, sour, bitter, strong, refreshing, fruity, spicy, creamy), each on a five step scale from "strongly dislike" to "strongly like". The answers are saved on the server, for guests too. They then gently reorder results everywhere people discover drinks: a new "For you" sort in search, the homepage and "You may also like" recommendations, the pantry drink ideas list, and the AI drink idea prompt. Nothing is ever hidden, only moved up or down. Recipe pages also gain a new "Similar drinks" row, based on the recipe itself. Ranking uses the recipe taste tags we already have, plus a reviewed map that folds about 220 free text tags (tart, tangy, spirit-forward) into the eight tastes.

## Requirements

**User stories**:
- As a guest or signed in user, I want to tell the app what I like in a minute or less, so that what it shows me first fits my taste.
- As a user who hates bitter drinks, I want bitter drinks to sink without disappearing, so that I can still find a Negroni when I search for one.
- As someone looking at a drink I like, I want to see drinks that taste similar, so that I can find my next one.
- As a user whose taste changes, I want to edit or reset my answers anytime.
- As the catalog owner, I want every synonym to taste mapping reviewed by me, and an easy way to map new flavor tags, so that ranking rests on data I trust.

**Acceptance criteria**:

*The quiz and the profile*
- **AC-1 (quiz content)**: The quiz shows the eight tastes in this order: sweet, sour, bitter, strong, fruity, refreshing, creamy, spicy. Each one has a single line plain description and a five step control: Strongly dislike (−2), Dislike (−1), Neutral (0), Like (+1), Strongly like (+2). Every taste starts at Neutral. "Strong" is stored in the `boozy` column.
- **AC-2 (control and accessibility)**: Each taste is a radio group of five segmented buttons, not a slider, on both web and mobile. Web: `role="radiogroup"` labelled by the taste name, with arrow keys moving the selection. Mobile: each step is a `Pressable` with `accessibilityRole="radio"` and `accessibilityState={{ checked }}`, inside a view with `accessibilityRole="radiogroup"` and the taste name as its label. Every step's accessible name includes both the taste and the step (for example "Bitter, strongly dislike").
- **AC-3 (first save)**: While the profile query is loading, the taste profile page shows a skeleton. If loading fails, it shows an error with Retry, and never the first take quiz (saving defaults there could overwrite a real profile). On a user confirmed to have no profile, the quiz ends with a "Save my tastes" button. Pressing it upserts one `user_taste_profile` row holding all eight values. Leaving without pressing it saves nothing. On success the user lands on the taste profile page, showing a confirmation line and links to search ("For you") and the homepage.
- **AC-4 (later edits autosave)**: On the taste profile page with an existing row, each change saves automatically after an 800 ms debounce, the same pattern as My gear. The control updates at once (optimistic). On failure it rolls back to the last saved value and shows an inline error with Retry. There is no Save button in this state.
- **AC-5 (reset)**: The taste profile page has a Reset button that asks for confirmation, then deletes the user's row. Afterwards the user has no profile: AC-10's default goes back to Popular, the homepage card (AC-7) can show again if it wasn't dismissed on this device, and the page shows the first take quiz (AC-3).
- **AC-6 (who)**: Guests (anonymous session) and signed in users can both take, edit, and reset the quiz. The row is keyed by `auth.uid()`. When a guest signs up through the existing anonymous upgrade, the profile stays because the user id stays. Deleting an account (or the anonymous cleanup job) deletes the row through `on delete cascade`.
- **AC-7 (homepage card)**: The homepage shows a "Tell us what you like" card, with a Take the quiz button and a Dismiss (×) button, only when the user has no profile and hasn't dismissed it on this device. Dismissing it stores `tasteQuizCardDismissed = true` in device storage (localStorage on web, AsyncStorage on mobile) and hides it at once. The card never shows while the profile query is loading or has failed.
- **AC-8 (profile page entry)**: A "Taste profile" link in the account menu (web `site-nav.tsx`, which links to `/account`, and the mobile account screen) opens the taste profile page: web `/[locale]/taste-profile`, mobile `apps/mobile/src/app/taste-profile.tsx`. This page shows the first take quiz (AC-3) when there is no profile, and the autosave editor (AC-4) with Reset (AC-5) when there is one. The web page is `noindex` and is not in the sitemap.
- **AC-9 (mocktails only mode)**: While mocktails only mode (spec 0063) is on, the quiz and editor hide the Strong taste. Every ranking surface ignores the `boozy` value: it is left out of the taste score and out of the AI prompt. The saved value is never changed by the mode, and everything comes back when the mode is turned off.

*Ranking*
- **AC-10 (search "For you" sort)**: Search gains a third sort, `for_you` ("For you"), next to Popular and A to Z on both apps. `parseSearchSort` accepts it. `for_you` orders by `match_bucket` ascending (exact name matches stay first, as in every sort), then taste score descending, then text rank descending, fame score descending (nulls last), name, id. A to Z ignores taste entirely. The option only shows when a profile exists.
  - **Default, web**: the first client render always uses the URL sort or `popular`, exactly what the server rendered. A mount effect, extending the spec 0061 restore effect, then applies this precedence once: URL `sort` param, then the tab's stored choice, then `for_you` if a profile exists, else `popular`. When it lands on `for_you` it calls `router.replace` with `sort=for_you` (no history entry, no analytics event). If the profile query hasn't resolved by then, the effect waits for it, but still applies only once per mount. The stored choice now records every explicit pick, including `popular`, so a user with a profile who picked Popular stays on Popular. The sort control reserves the width of all three options, so adding For you doesn't shift the layout.
  - **Default, mobile**: the sort stays in the in memory `search-sort-context` (not persisted, as today). When the profile first resolves as existing and the user hasn't changed the sort yet this session (a `userTouchedSort` flag in that context), the sort becomes `for_you`.
  - **Profile gone**: if the active sort is `for_you` and the profile no longer exists (after a reset), the sort falls back to `popular` (web: `router.replace`; mobile: the context).
- **AC-11 (search note)**: While `for_you` is the active sort, a one line note above the results reads "Sorted by your taste profile · Edit", with Edit linking to the taste profile page.
- **AC-12 (recommendations)**: `recommend_recipes` (homepage "For you" row and "You may also like") scores each candidate as its existing ingredient overlap score plus 0.5 × its taste score. The taste score is joined per recipe after the ingredient grouping, never inside it, so it is counted once per recipe. A recipe is a scored candidate when its overlap is above 0 or its taste score is above 0 (`having overlap > 0 or taste > 0`). So a user whose only signal is the quiz gets taste ranked results instead of the A to Z fallback, and for users with a profile the fallback will rarely fire. A strong dislike can make a candidate's total score negative, ranking it below zero overlap taste matches; this is intended. Clients never display or threshold `score`. The existing exclusions (current recipe, favorited, rated, soft deleted, mocktails only) and the "fallback decided once from the first page" rule stay unchanged.
- **AC-13 (pantry drink ideas)**: `match_recipes_to_pantry` orders by `case when has_profile then missing_count end asc nulls first`, `case when has_profile then taste end desc nulls last`, then the existing `missing_ratio asc, name asc, id asc`. `missing_count` is the existing column, which already excludes staples. The taste score is joined in the scoring step, before the gear flags and `hidden_by_gear`. "Can make now" (zero missing) always comes first. For a user without a profile, both new terms are null, so the order is exactly today's. For a user with a profile, grouping moves from ratio first to count first (missing 1 of 3 now ranks above missing 2 of 10); this is intended.
- **AC-14 (AI drink ideas)**: `generate-drink-idea` reads the caller's own profile with the caller's JWT. It adds one prompt line naming the tastes at +2 ("leans toward …") and at −2 ("avoid …"), leaving `boozy` out in mocktails only mode. With no profile, or no ±2 values, the prompt is byte for byte unchanged. A failed profile read is treated as no profile; it never fails the request.
- **AC-15 (no profile means no change)**: A user with no profile sees exactly today's ordering in search Popular and A to Z, `recommend_recipes`, `match_recipes_to_pantry`, and AI ideas. A user whose eight values are all 0 has a profile, so For you is the default and available, but every taste score is 0 and the order equals Popular (spec decision: no special case).
- **AC-16 (nothing hidden)**: Taste never removes a recipe from any result set. It only changes order. Result counts and pagination totals are identical with and without a profile, for the same query, filters, gear, and mode.

*Similar drinks*
- **AC-17 (similar drinks section)**: Every catalog recipe page on web and mobile shows a "Similar drinks" row of up to 6 recipes from `similar_recipes`. It sits directly above the existing "You may also like" section, which keeps its behavior unchanged. There is no See more. The subtitle reads "Similar in taste and ingredients", plus " · tuned to your taste" when the user has a profile. The section is not rendered when the result is empty, and shows a retryable error state on a genuine fetch failure.
- **AC-18 (similarity ranking)**: Similarity = 0.5 × taste overlap + 0.4 × ingredient overlap + 0.1 × (same alcoholic status ? 1 : 0) + 0.1 × the user's taste score for that candidate (signed, −1 to +1). Taste overlap is the Jaccard index (shared ÷ combined) of the two recipes' mapped taste axes. Ingredient overlap is the Jaccard index of their non staple ingredient ids. A Jaccard over two empty sets is 0 (`coalesce(shared / nullif(combined, 0), 0)`), never NaN. A candidate needs taste overlap or ingredient overlap above 0. The order is similarity descending, then fame score descending (nulls last), then name and id. The viewed recipe and soft deleted recipes never appear. A viewed recipe with no mapped axes and no non staple ingredients returns no rows, so the section is hidden. In mocktails only mode only `mocktail_safe_recipes` appear, and `boozy` is left out of the taste overlap and the taste score.

*Catalog mapping*
- **AC-19 (taste axis mapping)**: Every `kind = 'taste'` tag has a nullable `taste_axis`, one of the eight values. The eight core tags map to themselves. Each synonym in the reviewed seed maps at full weight (for example tart → sour, tangy → sour, spirit-forward → boozy, bittersweet → bitter, lightly sweet → sweet). Unmapped tags (vanilla, smoky) are null and ignored by ranking. The seed list is drafted during the build and reviewed by the catalog owner before the migration runs.
- **AC-20 (admin axis picker)**: In the admin recipe form's flavor profile field, a flavor name that isn't an existing taste tag (compared with the same trim and lowercase normalization `admin_upsert_recipe` uses for `normalized_name`) shows an optional "Counts as" dropdown (none plus the eight tastes, localized). `admin_upsert_recipe` sets `taste_axis` only when it creates that tag. Existing tags keep their axis, and the form shows it read only next to the name.

*Cross cutting*
- **AC-21 (freshness)**: The profile query key is `['taste-profile', userId]` (web runs it only when a session exists). Every ranked list query (search, homepage and recipe page recommendations, drink ideas, similar drinks) includes a `tasteKey` in its key: the profile's `updated_at`, or `'none'`, the same way gear lists carry `gearKey`. After a save, edit, or reset settles successfully (once per debounced save, never per optimistic tap), the profile query is invalidated, so the new `tasteKey` refetches every list without a manual refresh.
- **AC-22 (analytics)**: PostHog events, all carrying `platform` and `mocktails_only`: `taste_quiz_completed` (the 8 values) on first save; `taste_profile_updated` (the 8 values, plus `changed_tastes`: the array of tastes that differ from the last saved row) once per successful debounced save, and never when nothing changed or the save failed; `taste_profile_reset`; `taste_quiz_card_dismissed` (once per dismissal, guarded against double taps); `search_sort_changed` gains the `for_you` value; `similar_drink_clicked` (`from_recipe_id`, `to_recipe_id`, `position`). Event names and payload builders live in a pure `packages/shared/src/tasteAnalytics.ts`, like `gearAnalytics.ts`.
- **AC-23 (strings)**: Every new user facing string (quiz, descriptions, steps, card, page, note, section titles, admin dropdown) exists in all 9 locales, with no missing key warnings.

## Decision

**Chosen option**: Option 2: a server stored profile, a reviewed tag to axis map, and taste scoring inside the existing Postgres ranking functions.

The profile lives in a new owner only `user_taste_profile` table. Each ranking function reads it through `auth.uid()` via one shared helper and adds a bounded taste score. A new `similar_recipes` function powers the "Similar drinks" row.

**Implementation skills**: `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`) · `react-native-best-practices` (`callstackincubator/agent-skills`, `.agents/skills/react-native-best-practices/`) · `nextjs-app-router-patterns` (`wshobson/agents`, `.agents/skills/nextjs-app-router-patterns/`) · `posthog-instrumentation` (`posthog/posthog-for-claude`, `.agents/skills/posthog-instrumentation/`) · `vitest` (`antfu/skills`, `.agents/skills/vitest/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch**:

| Entity | Key | Fields | Relationships | Rules |
|---|---|---|---|---|
| `user_taste_profile` (new) | `user_id uuid` PK, FK `auth.users(id) on delete cascade` | `sweet`, `sour`, `bitter`, `boozy`, `refreshing`, `fruity`, `spicy`, `creamy`: `smallint not null default 0 check (x between -2 and 2)`; `updated_at timestamptz not null default now()` with the existing `set_updated_at` trigger | 1:1 with a user (guests included) | Row exists means the quiz was taken. Reset deletes the row. |
| `tags` (existing) gains `taste_axis` | unchanged | `taste_axis text null`, check `taste_axis is null or (kind = 'taste' and taste_axis in ('sweet','sour','bitter','boozy','refreshing','fruity','spicy','creamy'))` | many tags to one axis (a fixed list, not a table) | Seeded from the reviewed map (AC-19). Set by admin only at tag creation (AC-20). |
| `recipe_taste_axes` (new view, `security_invoker = true`) | (`recipe_id`, `axis`) | `select distinct rt.recipe_id, t.taste_axis as axis from recipe_tags rt join tags t on t.id = rt.tag_id where t.kind = 'taste' and t.taste_axis is not null` | recipe 1:N axis | A read helper so all five functions share one definition. |
| Device storage | none | `tasteQuizCardDismissed: boolean` | per device | Not synced. |

No new index: the existing `recipe_tags` keys cover the join, and `tags` has a few hundred rows.

**The taste score** (one definition, used by every surface):
- `public.my_taste_weights(mocktails_only boolean default false) returns table (axis text, weight smallint)`: a `stable`, `security invoker` SQL function with `set search_path = ''`. It unpivots the caller's `user_taste_profile` row (`where user_id = (select auth.uid())`) into eight rows, leaving `boozy` out when `mocktails_only`. It returns zero rows with no session or no profile.
- `public.taste_scores(mocktails_only boolean default false) returns table (recipe_id uuid, score real)`: a `stable`, `security invoker` SQL function with `set search_path = ''`. It is the single home of the formula: for each recipe with mapped axes in `recipe_taste_axes` (excluding `boozy` when `mocktails_only`), `score = sum(coalesce(w.weight, 0) / 2.0) / count(*)`, left joined to `my_taste_weights(mocktails_only)`. The range is −1 to +1. It returns zero rows when the caller has no profile (guarded by `exists (select 1 from my_taste_weights(...))`), so callers `left join` it and use `coalesce(ts.score, 0)`. Neutral axes count in the divisor, so a drink that is only sour scores higher for a sour lover than one that is sour and five other things. A recipe whose only axis is `boozy` has no axes in mocktails mode, so it scores 0.
- The four ranking functions call `taste_scores(<fn>.mocktails_only)`, always qualifying the parameter with the function name (plpgsql shadowing, as the existing code does). `search_recipes` joins it only when `sort_order = 'for_you'` (otherwise the term is a constant 0), so Popular and A to Z pay nothing extra.

**State transitions**: profile: none → exists (first save, AC-3) → exists (edits, AC-4) → none (reset, AC-5). The homepage card on a device: shown → dismissed (permanent on that device), and it is also hidden while a profile exists.

**API surface**:

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `user_taste_profile` table via supabase-js (`fetchTasteProfile`, `saveTasteProfile`, `deleteTasteProfile` in `packages/shared/src/tasteProfile.ts`) | select `maybeSingle` / upsert on `user_id` / delete | upsert: all 8 values (validated by a zod schema, integers −2..2) | the row, or `null` for no profile | session (anonymous or signed in), RLS owner only | RLS denial (no session), `23514` check violation (bad value); returned as explicit `{ ok: false, error }` results per the project's error pattern |
| `search_recipes` (changed) | RPC | existing params; `sort_order` now also accepts `'for_you'` | unchanged columns | unchanged (callable without a session; no session means taste score 0, so For you equals Popular) | unchanged; any value other than `az` and `for_you` is still Popular |
| `recommend_recipes` (changed) | RPC | unchanged | unchanged (`score` now includes the taste term) | session required (`28000`) | unchanged |
| `match_recipes_to_pantry` (changed) | RPC | unchanged | unchanged | session required (`28000`) | unchanged |
| `similar_recipes` (new) | RPC | `p_recipe_id uuid` (req), `page_limit int` (default 6, clamped 1..12), `locale text` (default `'en'`, through `resolve_locale` and `recipe_translations` like `recommend_recipes`), `mocktails_only boolean` (default false) | `id, name, base_name, image_url, alcoholic_status` (no score column: nothing displays it) | session optional: with no session the taste nudge is 0 | unknown or soft deleted `p_recipe_id` returns no rows (never an error) |
| `my_taste_weights`, `taste_scores` (new helpers) | internal, called by the functions above | `mocktails_only boolean` | `axis, weight` / `recipe_id, score` | session optional; only ever the caller's own row | none |
| `admin_upsert_recipe` (changed) | RPC | each `flavorProfile` entry gains optional `axis` (one of the 8, or null) | unchanged | admin only (unchanged) | invalid axis is rejected with the function's existing validation error |
| `generate-drink-idea` Edge Function (changed) | POST | unchanged | unchanged | unchanged | profile read failure is ignored (AC-14) |

All changed functions keep their signatures, so no `drop function` is needed except where a return column changes (none does). Grants stay as they are. `similar_recipes`, `taste_scores`, and `my_taste_weights` are granted to `anon, authenticated, service_role`, with `execute` revoked from `public`.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Any ranking | The caller's eight taste values | `user_taste_profile` row for `auth.uid()`, read inside SQL via `my_taste_weights`; never a client parameter |
| Any ranking | A recipe's taste axes | `recipe_taste_axes` view over `recipe_tags` + `tags.taste_axis` (seeded, AC-19) |
| Any ranking, mocktails | Whether to drop `boozy` | the function's existing `mocktails_only` parameter, which the client already sends from the mode (spec 0063) |
| Search default sort | Whether a profile exists | the client's `['taste-profile', userId]` query (`fetchTasteProfile` is not null). Precedence and per app mechanics: AC-10 |
| Search default sort, web | The tab's stored choice | the existing spec 0061 tab storage, now written for every explicit pick (`popular`, `az`, `for_you`) |
| Search default sort, mobile | Whether the user already changed the sort | a `userTouchedSort` flag added to `search-sort-context` |
| Search, web first render | The server rendered sort | the URL param or `popular` (the server has no session); the first client render matches it, and the AC-10 effect switches afterwards |
| Ranked list cache keys | `tasteKey` | the profile's `updated_at`, or `'none'` (AC-21) |
| Search sort option visibility | Show For you | the same profile query (hidden while it is loading or there is no profile) |
| Pantry ordering | Missing non staple count | the existing `missing_count` column in `match_recipes_to_pantry` (already excludes staples) |
| Pantry ordering | "Has a profile" | `exists (select 1 from public.my_taste_weights(match_recipes_to_pantry.mocktails_only))` inside the function |
| Similar drinks | The viewed recipe's axes and ingredients | `recipe_taste_axes` and `recipe_ingredients` joined to `ingredients.is_staple = false`, for `p_recipe_id` |
| Similar drinks | Same alcoholic status | `recipes.alcoholic_status` of both recipes |
| Similar drinks | Tie break | `recipes.fame_score` |
| Similar drinks subtitle suffix | "tuned to your taste" | the client's profile query |
| AI prompt line | The ±2 tastes | the Edge Function selects `user_taste_profile` with the caller's JWT client (RLS scoped, like `user_gear`); `mocktailsOnly` is already parsed by the function |
| Homepage card | Dismissed flag | device storage key `tasteQuizCardDismissed` |
| Homepage card | Has profile | the profile query |
| Admin axis picker | Whether a flavor name is new | the existing `useAdminFlavorNames()` list, changed from names to `{ name, tasteAxis }` (its only consumer is `admin-recipe-form.tsx`, including the datalist and the paste helper), compared after trim and lowercase |
| Analytics | `platform`, `mocktails_only`, values | the app constant, the mode hook, and the saved row |
| Labels | Localized taste names and descriptions | new message keys in all 9 locales (`tasteProfile.*`), not `tag_translations` (the quiz uses UI strings, not catalog data) |

**Key invariants**:
- Taste never filters: every changed function returns the same set of rows with and without a profile (AC-16). Taste only appears in `order by` and score expressions.
- No profile means exactly today's order in every changed function (AC-15). Each taste term is either multiplied by a score that is 0, or (for pantry ideas) gated by `has_profile`.
- Every order is total (ends in `name, id` or `id`), so offset pagination never duplicates or skips.
- The profile is only ever read for `auth.uid()`. No function takes a user id or a taste vector as a parameter.
- Taste score is bounded to [−1, 1], so its weight in each formula caps its influence: 0.5 in recommendations, and 0.1 in similar drinks.
- `boozy` never influences anything while `mocktails_only` is true.
- `taste_axis` is only non null on `kind = 'taste'` tags (check constraint).

**Security model**:
- `user_taste_profile`: RLS on. Four policies `to authenticated`, each `(select auth.uid()) = user_id`. Grants mirror `user_gear`: `select, insert, update, delete` to `authenticated` (anonymous sign ins use this role), `select` to `anon`, all to `service_role`, revoked from `public`. The `anon` select grant is required: Postgres checks table privileges when a query starts, so without it, `search_recipes` (which reaches the table through `taste_scores`) would fail with a permission error for callers without a session, such as the web server render. With no `anon` policy, `anon` still reads zero rows.
- `recipe_taste_axes` is a `security_invoker` view over `tags` and `recipe_tags`, which already have public select policies (core data model). A database check confirms that the `anon` role reads rows from it. No admin read path. Taste preferences are not regulated data. The values are sent to PostHog (AC-22) and, for ±2 values only, to Anthropic inside the existing drink idea prompt. Neither includes identity beyond what those integrations already carry.
- `tags.taste_axis`: written only by the migration seed and by `admin_upsert_recipe` (admin checked, unchanged). The existing public read of `tags` exposes it, which is fine since it is catalog data.
- New functions are `security invoker` with `set search_path = ''`, so RLS on `user_taste_profile` applies inside them.
- The web taste profile page is `noindex` and left out of the sitemap.

**Configuration required**: none. No new environment variables, secrets, or feature flags.

**Critical test scenarios**:
- Happy path: a guest takes the quiz with sour +2 and sweet −2, saves, then search For you is the default and puts sour, not sweet, drinks first. The homepage row and pantry ideas reorder the same way. Verifies **AC-3**, **AC-10**, **AC-12**, **AC-13**, **AC-21**
- No profile parity: with no row, all three changed SQL functions return results identical (rows and order) to a snapshot taken before the migration. Verifies **AC-15**
- Nothing hidden: for the same query, filters, gear, and mode, result counts are equal with and without an extreme profile. Verifies **AC-16**
- Cold start: a user with an empty pantry, no history, and only fruity +2 gets scored (non fallback) recommendations led by fruity recipes. Verifies **AC-12**
- Pantry groups: with a profile, a drink missing 0 ingredients always ranks above one missing 1, however the tastes compare. Verifies **AC-13**
- Mocktails: with strong +2 and mocktails only on, Strong is hidden in the editor, ordering ignores it, the AI prompt omits it, and turning the mode off restores it with the value intact. Verifies **AC-9**, **AC-14**
- Similar drinks: on a Whiskey Sour page the row shows sour, whiskey adjacent drinks, never the Whiskey Sour itself, at most 6. An unknown recipe id returns no rows and the section is not rendered. Verifies **AC-17**, **AC-18**
- Autosave failure: with the network off, a change rolls back and shows Retry, and Retry saves once back online. Verifies **AC-4**
- Reset: Reset deletes the row, For you disappears and the default is Popular again, and the homepage card shows if it wasn't dismissed. Verifies **AC-5**, **AC-7**
- Auth/permission: user A cannot select, update, or delete user B's row (RLS check in SQL), and a value of 3 is rejected by the check constraint. Verifies **AC-6**
- Search default: a user with a profile who explicitly picks Popular, leaves, and comes back in the same tab stays on Popular. After a reset while on For you, the sort falls back to Popular. The first web client render matches the server HTML. Verifies **AC-10**
- Loading safety: with the profile request failing, the page shows Retry and never the first take quiz. Verifies **AC-3**
- AI prompt snapshot: `tastePromptLine` returns an empty string for no profile and for a profile with no ±2 values, so the prompt equals the stored snapshot. Verifies **AC-14**
- Mapping: a recipe tagged only `tart` scores as sour, and `vanilla` contributes nothing. An admin creating a new flavor "zingy" with Counts as Sour gets `taste_axis = 'sour'`. Verifies **AC-19**, **AC-20**

## Build plan

Tracer Bullet: the first slice runs one thin thread through every layer (table, scoring helper, one ranking surface, quiz UI, cache invalidation), on web first. Later slices thicken the thread surface by surface, then mobile, then the finish. All migrations are written by the builder and applied by you in the SQL editor.

1. [x] **Thin thread: profile, score, and search For you (web)**. Migration A: `user_taste_profile` with RLS and grants, `tags.taste_axis` with its check (core 8 tags mapped to themselves only; synonyms come in task 3, so taste ranking looks thin until then, which is expected when testing this slice), the `recipe_taste_axes` view, `my_taste_weights`, `taste_scores`, and `search_recipes` with `for_you`. Then regenerate types. Shared `tasteProfile.ts` (zod schema, `TASTE_AXES` order, fetch, save, delete, explicit result type) with unit tests. Add `for_you` to `SEARCH_SORTS`. Web `/[locale]/taste-profile` page with the radio group control and first take Save. Search For you option, default precedence, and note. Invalidation on save. Satisfies **AC-1**, **AC-2**, **AC-3**, **AC-6**, **AC-8** (web), **AC-10**, **AC-11**, **AC-15** (search), **AC-16** (search), **AC-21** (search)
2. [x] **Edit, reset, and the homepage card (web)**. Autosave with an 800 ms debounce, optimistic update and rollback, Reset with confirmation, the account menu link, the homepage card with device dismissal. Satisfies **AC-4**, **AC-5**, **AC-7**, **AC-8**
3. [ ] **Synonym map seed**. Draft the mapping for every existing `kind = 'taste'` tag (axis or null) as a values list in Migration B, list it for your review, and apply it only after you approve it. Add a database check that every core tag maps to itself and that no non taste tag has an axis. Satisfies **AC-19**
4. [ ] **Recommendations and pantry ideas**. Migration C: `recommend_recipes` with the taste term and the widened candidate rule, and `match_recipes_to_pantry` with the profile gated missing count order. Add the profile save, edit, and reset invalidation of the recommendations and drink ideas keys on web. Add a SQL parity check (`supabase/tests/taste_discovery_check.sql`) proving AC-15 and AC-16 against a no profile user. Satisfies **AC-12**, **AC-13**, **AC-15**, **AC-16**, **AC-21**
5. [ ] **Similar drinks (web)**. Migration D: `similar_recipes`. Shared fetch function with unit tests for the parameter mapping. Web section above "You may also like" with empty, error, and subtitle states. Satisfies **AC-17**, **AC-18**, **AC-21**
6. [ ] **AI drink ideas**. In `generate-drink-idea`, read the profile with the caller JWT, plus a pure `tastePromptLine(profile, mocktailsOnly)` in `_shared` with unit tests (unchanged prompt when there is no ±2). Satisfies **AC-14**
7. [ ] **Admin axis picker**. Extend `admin_upsert_recipe` (Migration E) and the admin flavor names read to carry `taste_axis`, plus the Counts as dropdown in `admin-recipe-form.tsx`. Satisfies **AC-20**
8. [ ] **Mobile**. `taste-profile.tsx` screen (first take, autosave, reset), account link, homepage card with AsyncStorage dismissal, search For you sort and note, Similar drinks section on `recipe/[id]/index.tsx`, and the same query invalidations. No new native dependency. Satisfies **AC-1** to **AC-8**, **AC-10**, **AC-11**, **AC-17**, **AC-21** on mobile
9. [ ] **Finish**. Mocktails only handling in the UI on both apps, `tasteAnalytics.ts` with tests and events wired on both apps, strings in all 9 locales, accessibility pass on the radio groups, cross platform parity check of query keys and constants. Satisfies **AC-9**, **AC-22**, **AC-23**, **AC-2**

## Consequences

**Positive**:
- One profile improves four existing surfaces with no new service, no new native module, and no mobile rebuild.
- The "nothing hidden, no profile means no change" invariants make regressions easy to test: a SQL parity check against a no profile user covers every changed function.
- The reviewed synonym map gives sour lovers about 100 more sour drinks than the core tag alone, and makes the existing free text tags useful.
- "Similar drinks" finally gives recipe pages a recipe based suggestion, separate from the personal "You may also like".

**Negative / tradeoffs**:
- Four ranking functions now depend on one `taste_scores` function. Changing the formula is one function change, but it moves every surface at once, so the parity check must be rerun.
- Score weights (0.5, 0.4, 0.1) are judgment calls, not tuned. They may need adjusting once analytics show click through.
- Tags are mostly AI classified, so a wrong tag now affects ranking, not just a label on the page.
- "Strong" uses the boozy tag, not the measured ABV estimate (spec 0078), so it is coarser than it could be.
- The web search first render shows Popular, then switches to For you on the client for users with a profile: one extra fetch and a visible reorder on first load, the same cost spec 0061 AC-9 already accepts.
- The homepage card can reappear on a second device, by design.
- Synonym mapping is a review chore for you now, and for every new free text flavor later (the admin picker reduces it).

**Neutral**:
- Five migrations, all applied in the SQL editor, each with a rollback in `supabase/rollbacks/`.
- `search_recipes` treats the new `for_you` value as Popular on any older client, so there's no version skew risk.

## Follow-up

- [ ] Consider ranking "strong" by the spec 0078 ABV estimate once it is stored or computable in SQL (tag first, ABV where available).
- [ ] Revisit the score weights after a few weeks of `similar_drink_clicked` and For you sort usage data.
- [ ] Consider feeding the made it log and ratings (spec 0079, ratings) into the profile as an implicit taste signal.
- [ ] Spec 0009's follow up "blend tag overlap into recommendations" is resolved by AC-12. Mark it done there when this ships (via `/sync`).
