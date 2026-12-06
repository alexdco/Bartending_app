# 0085. Food pairing suggestions

**Date**: 2026-12-06
**Status**: In Progress

## Summary

Recipe pages on web and mobile get a short "Pairs well with" line naming two or three foods, such as "Salted nuts · Ceviche · Dark chocolate". The foods come from one shared list of about 50 to 80 foods, drafted by Claude Haiku, reviewed by you, and translated once into all 9 locales. Haiku then picks 2 or 3 foods per recipe from that list (or says nothing fits), you review the picks, and a script applies them. Recipes with no pairings show nothing, and admins can change a recipe's pairings in the recipe form.

## Requirements

**User stories**:
- As a home bartender hosting friends, I want a quick idea of what food to serve with a drink, so the drink and the snacks fit together.
- As a reader in any of the 9 languages, I want the food names in my language, so the suggestion is useful at a glance.
- As the catalog owner, I want every food and every pick reviewed by me before it ships, and a way to fix one recipe's pairings without rerunning a script.

**Acceptance criteria**:
- **AC-1 (section)**: On the recipe detail page (web and mobile), a "Pairs well with" section sits directly after the Presentation tip and before Allergen Information. It lists the recipe's 2 or 3 foods in ranked order (position 1 first) as a semantic list. When the recipe has no pairings, the section does not render at all: no heading and no empty state.
- **AC-2 (language)**: Each food name shows in the page locale from `pairing_food_translations`, and falls back to the English name when that locale has no row. The heading exists in all 9 locales.
- **AC-3 (my version)**: When someone views their own saved version (spec 0083, the "Original | My version" switcher), the section shows the original catalog recipe's pairings, unchanged, under both tabs.
- **AC-4 (plain and indexable)**: Pairings are plain text: not links, not tappable, and they send no analytics event. On web the section is server rendered, so it is in the page HTML. It prints, like the Bartender tip section (no `print:hidden`).
- **AC-5 (food list seed)**: `pnpm --filter @bartendingapp/shared propose-pairing-foods` sends Haiku a summary of the live catalog (live always means `recipes.deleted_at is null` in this spec): the number of distinct live recipes per axis in `recipe_taste_axes`, the number per `recipes.drink_style` value (null counted as `unknown`), and the 60 ingredients with `is_staple = false` used by the most distinct live recipes. It writes `tagging/pairing-foods-proposals.json`: 50 to 80 foods, each with a slug `id`, an English `name`, a `food_group`, the 8 non English names, and `"reviewed": false`. It never writes to the database, and it refuses to overwrite the file without `--force`.
- **AC-6 (food list apply)**: `pnpm --filter @bartendingapp/shared apply-pairing-foods` refuses to write anything when any entry has `reviewed: false`, a slug breaks the slug rule, two ids or two English names (case folded) repeat, a group is outside the six, any of the 8 locale names is missing, or a name is blank or over 60 characters. Otherwise it writes `supabase/migrations/<timestamp>_food_pairing_seed.sql` and its rollback in `supabase/rollbacks/`, which you run in the SQL editor. It never writes to the database itself. With `--update`, you edit the reviewed file by hand, and the script compares it with the live list (a read only select of `pairing_foods` and `pairing_food_translations`, the source of truth). It writes an update migration that inserts new foods, updates changed names, groups, and translations, rewrites every `sort_order`, and deletes foods missing from the file. It refuses when a deleted food is still used by any recipe (a read only select of `recipe_food_pairings`).
- **AC-7 (recipe picks propose)**: `pnpm --filter @bartendingapp/shared propose-recipe-pairings` sends Haiku each live recipe's name, raw `drink_style` value (or `unknown` when null), mapped taste axes (`recipe_taste_axes`), and ingredients with measures, together with the full food list from the database. For each recipe Haiku returns either 2 or 3 distinct food ids from the list, ranked best first, each with a short reason, or no foods plus a short `none_reason`. Results go to `tagging/recipe-pairings-proposals.json` and never to the database. By default it covers only live recipes whose `pairings_reviewed_at` is null. `--all` covers every live recipe, prints a warning that applying will replace existing pairings, admin edits included, and writes each recipe's current pairings into its entry (`current`), so the review shows what applying would replace. It refuses to overwrite the file without `--force`.
- **AC-8 (recipe picks apply)**: `pnpm --filter @bartendingapp/shared apply-recipe-pairings` validates the whole reviewed file (every recipe id exists and is live, every food id exists, each recipe has 0, 2, or 3 distinct foods, a `none_reason` only on a recipe with no foods, no recipe listed twice) before calling `apply_recipe_pairings` once with every row (about 634 small rows, well within one statement, and one call keeps it all or nothing). One bad row rejects everything. For each listed recipe it replaces the whole pairing set in file order and sets `pairings_reviewed_at = now()`, including recipes left with no foods. Reasons and names are for review only and are stripped before the call. Only the service role can run the RPC.
- **AC-9 (admin picker)**: The web admin recipe form has a "Food pairings" field with three ordered slots, each a select of the food list (English names, grouped by food group with English group labels, plus "None"). A food chosen in one slot is disabled in the other two. Empty slots are compacted first (filled slots keep their order). Saving with exactly 1 food then shows a validation error and saves nothing. The form sends pairings only when the compacted ordered id list differs from the one it loaded: clearing every slot on a recipe that had pairings sends `{}`, and on create an untouched picker (an empty list) sends nothing. When it does, `saveAdminRecipe` calls `admin_set_recipe_pairings` after `admin_set_recipe_notes`. If that call fails, it returns `{ reason: 'pairings_failed', id }`, and the form switches to editing that id, so a retry never creates a duplicate recipe. A successful call sets `pairings_reviewed_at`. Non admins are rejected by the RPC.
- **AC-10 (database rules)**: Whatever the write path, the database rejects: a position outside 1 to 3, the same food twice on one recipe, two rows with the same position on one recipe, an unknown food id, deleting a food that any recipe uses, a `food_group` outside the six, a slug that breaks `^[a-z][a-z0-9_]{1,40}$`, a food or translation name that is blank or over 60 characters after trimming, and a translation locale outside the 8 non English locales. Both write RPCs also reject a set of 1 or more than 3 foods, so a recipe always ends with 0, 2, or 3 pairings, numbered 1 to n with no gaps.
- **AC-11 (no clobber)**: `import_catalog`, `import_custom_recipes`, `admin_upsert_recipe`, `admin_approve_recipe_submission`, the recipe version tables, and `translate-catalog.ts` never write `recipe_food_pairings` or `pairings_reviewed_at`. Editing a recipe's ingredients leaves its pairings unchanged. Approving a user submission sets no pairings, so the new recipe starts unreviewed and a later default propose run picks it up.
- **AC-12 (strings)**: Every new user facing string (the section heading, the admin field label, slot labels, "None", the count error, and the `pairings_failed` message; the six group labels stay English literals, like the English food names in the admin select) exists in every web and mobile locale file the matching existing strings live in, with no missing key warnings.

## Decision

**Chosen option**: Option 2: a shared, reviewed food list, with reviewed per recipe picks stored as rows.

A seeded `pairing_foods` list (translated once) plus a `recipe_food_pairings` join table filled by a reviewed Haiku pipeline and the admin form, read through `fetch_recipe_detail`.

**Implementation skills**: `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`) · `react-native-best-practices` (`callstackincubator/agent-skills`, `.agents/skills/react-native-best-practices/`) · `nextjs-app-router-patterns` (`wshobson/agents`, `.agents/skills/nextjs-app-router-patterns/`) · `vitest` (`antfu/skills`, `.agents/skills/vitest/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Fixed sets** (one source of truth in `packages/shared/src/foodPairings.ts`, mirrored by SQL check constraints):
- `FOOD_GROUPS`: `snack`, `cheese`, `seafood`, `meat`, `vegetarian`, `dessert`. Stored, never shown on the recipe page; used by the admin select, the prompt, and your review.
- `PAIRING_COUNTS`: a recipe has 0, 2, or 3 pairings.

**Data model sketch** (one new column, three new tables):

| Table | Column | Type | Null | Constraint |
|---|---|---|---|---|
| `pairing_foods` | `id` | text | no | PK; check `id ~ '^[a-z][a-z0-9_]{1,40}$'` |
| | `name` | text | no | English; `name = btrim(name) and char_length(name) between 1 and 60`; unique index on `lower(name)` |
| | `food_group` | text | no | check in `FOOD_GROUPS` |
| | `sort_order` | smallint | no | 1 based position within its `food_group`, from the review file order; the seed and every `--update` migration rewrite it for all foods |
| | `created_at` | timestamptz | no | default `now()` |
| `pairing_food_translations` | `food_id` | text | no | PK part; FK `pairing_foods(id)` `on delete cascade` |
| | `locale` | text | no | PK part; check in `es, pt, fr, ru, hi, ja, ko, zh` |
| | `name` | text | no | same trim and 1 to 60 check |
| `recipe_food_pairings` | `recipe_id` | uuid | no | PK part (`recipe_id, position`); FK `recipes(id)` `on delete cascade` |
| | `position` | smallint | no | PK part; check `position between 1 and 3` |
| | `food_id` | text | no | FK `pairing_foods(id)` `on delete restrict`; unique (`recipe_id, food_id`); index on `food_id` (backs the restrict check and the `--update` in use query) |
| `recipes` (existing) | `pairings_reviewed_at` | timestamptz | yes | null = never reviewed; set by both write RPCs |

Relationships: `pairing_foods` 1:N `pairing_food_translations`; `recipes` 1:N `recipe_food_pairings` (0, 2, or 3); `pairing_foods` 1:N `recipe_food_pairings`. A user's recipe version (spec 0083) stores no pairings; it reads its base recipe's. The "0, 2, or 3, numbered 1 to n" rule spans rows, so it is enforced inside the two RPCs (the only write paths, since direct writes are revoked), not by a row check.

**State transitions**: a recipe's pairings: unreviewed (`pairings_reviewed_at` null, no rows) → reviewed with 2 to 3 foods, or reviewed with none, via `apply_recipe_pairings` or `admin_set_recipe_pairings`. Reviewed states move between each other through the same two paths. Nothing in the app returns a recipe to unreviewed.

**API surface** (Postgres RPCs over supabase-js, plus plain selects):

| RPC / call | Kind | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `fetch_recipe_detail(p_id, p_locale)` | changed: drop and recreate with grants | unchanged | carries forward the full body of `20261205150000_technique_glossary.sql` (same columns, `stable`, `security invoker`, `set search_path = ''`, the same revoke and grant lines) and appends `food_pairings jsonb`: `coalesce((select jsonb_agg(jsonb_build_object('id', p.food_id, 'name', coalesce(t.name, f.name), 'position', p.position) order by p.position) from public.recipe_food_pairings p join public.pairing_foods f on f.id = p.food_id left join public.pairing_food_translations t on t.food_id = f.id and t.locale = p_locale where p.recipe_id = r.id), '[]'::jsonb)` | anon, authenticated, service_role (unchanged) | none new |
| `apply_recipe_pairings(proposals jsonb)` | new, `security definer`, `set search_path = ''`, `pg_advisory_xact_lock(hashtext('apply_recipe_pairings'))` | array of `{ id uuid, food_ids text[] }` | void | service_role only | `22023` on a non array payload, unknown or deleted recipe id, unknown food id, a duplicate food, a count of 1 or over 3, or a recipe listed twice (nothing written) |
| `admin_set_recipe_pairings(p_recipe_id uuid, p_food_ids text[])` | new, `security definer`, `set search_path = ''`; takes `select ... from public.recipes where id = p_recipe_id for update` before writing, so two admin saves on one recipe run one after the other | non null `text[]`, array order = position; `'{}'` means reviewed, none | void | raises `not authorized` unless `exists (select 1 from public.user_preferences up where up.user_id = (select auth.uid()) and up.is_admin)`, the check `admin_set_recipe_notes` uses; execute granted to `authenticated` | `not authorized`; `22023` on a null array, count of 1 or over 3, duplicate, unknown food, unknown or deleted recipe |
| `fetchPairingFoods(client)` | plain select | none | `pairing_foods` `id, name, food_group, sort_order`, ordered by `FOOD_GROUPS` order then `sort_order`, `id` | public `select` policy | request error returned, not thrown |
| `fetchAdminRecipeDetail` | changed select | unchanged | adds `recipe_food_pairings ( food_id, position )` | existing | unchanged |

Both write RPCs validate first, then delete the recipe's rows and insert the new set, numbering positions 1 to n from array order, then set `recipes.pairings_reviewed_at = now()`. They never touch `updated_at` directly; the existing `recipes` trigger may bump it, and that is fine (the page content changed).

**Shared code** (`packages/shared`):
- `src/foodPairings.ts` (in the `index.ts` barrel): `FOOD_GROUPS`, `FoodGroup`, `RecipeFoodPairing = { id: string; name: string; position: number }`, `parseRecipeFoodPairings(value: unknown): readonly RecipeFoodPairing[]` (type guards, drops a malformed element, sorts by position, no `any`), `validatePairingSelection(ids: readonly string[]): { ok: true } | { ok: false; reason: 'count' | 'duplicate' }` (used by the admin form and both scripts), and `fetchPairingFoods`.
- `RecipeDetail` gains `foodPairings: readonly RecipeFoodPairing[]`; `fetchRecipeDetail` maps `food_pairings` through the parser.
- `adminRecipes.ts`: `AdminRecipeFormValues` gains `foodPairings: readonly (string | null)[]` (three slots) and `loadedFoodPairings: readonly string[]` (the compacted list as loaded, `[]` on create); the validation error union gains `{ field: "foodPairings"; reason: "count" }` (duplicates cannot be picked in the form, so `duplicate` only guards the scripts); `saveAdminRecipe` compacts, compares the ordered lists, adds the third chained call only when they differ, and adds the `{ reason: "pairings_failed"; id; message }` result.
- `src/foodPairingSeed.ts` (out of the barrel, like `glossarySeed.ts`): zod schemas and pure validators for both review files, plus `buildFoodPairingSeedSql` and its `--update` variant (pure, tested).
- Scripts in `packages/shared/scripts/`: `propose-pairing-foods.ts`, `apply-pairing-foods.ts`, `propose-recipe-pairings.ts`, `apply-recipe-pairings.ts`, each with a `package.json` entry, reusing `review-file.ts` (paths, `--force` guard, batching, retries). The Anthropic SDK stays out of the barrel.

**Script mechanics**:
- Shared helpers: `utcStamp` moves from `apply-glossary-terms.ts` into `review-file.ts`, and the glossary script imports it from there, so there is one copy.
- Model: the same Haiku model id the glossary draft script uses (`draft-glossary-terms.ts`), via `messages.parse` with `zodOutputFormat`, 3 retries with backoff, as in 0043 and 0084.
- `propose-pairing-foods`: one call (or one per group if the reply is too long). The prompt asks for foods a home host can actually serve (bar snacks, small plates, cheeses, desserts), named generically (no brands), spread across all six groups, with alcohol neutral wording. Output is validated with the same checks as apply, except `reviewed`.
- `propose-recipe-pairings`: batches of 10 recipes. Each item echoes its `id`; the returned id set must equal the batch's, otherwise the batch is retried, and dropped with a logged error after 3 failures. Each pick must be a food id from the list, 2 or 3 distinct per recipe, or an empty list with a `none_reason`. The prompt prefers foods from different groups when they fit equally well, and says that "none" is better than a weak pick (a shooter or a hot toddy may get none).
- Review file shapes: foods `[{ id, name, food_group, names: { es, pt, fr, ru, hi, ja, ko, zh }, reviewed }]` in group order; picks `[{ id, name, current, pairings: [{ food_id, food_name, reason }], none_reason }]`, with pairings in rank order; `current` (the recipe's existing food names, `--all` only, else omitted) is for review and ignored by apply. You may reorder, delete, or swap `food_id`s by hand; apply recomputes everything from `id` and `food_id`.
- A stale file (the catalog or food list changed since propose) is guarded only by the existence checks. Applying soon after review is your responsibility, as in 0043.

**UI**:
- Web: `apps/web/src/recipes/food-pairings-section.tsx`, a server component rendered in `app/[locale]/recipes/[slug]/page.tsx` between `<RecipeNotesSections>` and `<AllergenSection>`, using the same `Text` heading and body pattern as the Bartender tip, with no `print:hidden`. Renders `null` when `recipe.foodPairings` is empty. It reads the catalog `recipe`, never the version context, so AC-3 holds by construction. New `recipe.foodPairings.heading` key.
- Mobile: `apps/mobile/src/recipes/food-pairings-section.tsx` with `useTranslation()`, placed in `app/recipe/[id]/index.tsx` between `<RecipeNotesSections>` and `<AllergenSection>`, using `styles.section`.
- Admin (web): a "Food pairings" field in `admin-recipe-form.tsx` with three `<select>`s (`<optgroup>` per food group, English names, "None" first), filled from `fetchPairingFoods` through a TanStack Query hook with a 5 minute `staleTime`. While the list loads or fails, the selects are disabled and the rest of the form still saves (pairings are then not sent, since they cannot have changed). Empty slots between filled ones are compacted in order before validation.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Recipe page | whether the section renders | `food_pairings` array length from `fetch_recipe_detail` |
| Recipe page | food names and order | `fetch_recipe_detail.food_pairings`: `coalesce(pairing_food_translations.name, pairing_foods.name)` for `p_locale`, ordered by `recipe_food_pairings.position` |
| Recipe page | page locale | the existing `p_locale` both apps already pass |
| Recipe page, My version tab | pairings | the catalog `RecipeDetail` the page already loads (version rows store none) |
| Recipe page | heading text | i18n message files |
| `propose-pairing-foods` | catalog summary | service role reads over live recipes (`deleted_at is null`): distinct recipes per `recipe_taste_axes.axis`, per `recipes.drink_style` (null as `unknown`), and per ingredient with `ingredients.is_staple = false`, top 60 by distinct recipe count, counted in the script |
| `propose-pairing-foods` | slug, names, groups, translations | Haiku structured output, then your review |
| `apply-pairing-foods` | migration timestamp, file names | current UTC time through `utcStamp` (moved into `review-file.ts`) |
| `apply-pairing-foods --update` | the baseline to diff against | read only select of `pairing_foods` and `pairing_food_translations` |
| `apply-pairing-foods --update` | foods in use | read only select of distinct `recipe_food_pairings.food_id` |
| `propose-recipe-pairings` | which recipes | live recipes with `pairings_reviewed_at is null`; `--all` overrides |
| `propose-recipe-pairings` | recipe inputs | `recipes.name`, `recipes.drink_style` (raw value, `unknown` when null), `recipe_taste_axes`, `recipe_ingredients` with measures and ingredient names |
| `propose-recipe-pairings --all` | `current` per recipe | `recipe_food_pairings` joined to `pairing_foods.name`, by position |
| `propose-recipe-pairings` | allowed foods | `pairing_foods` read at run start |
| Apply RPC | position | array order of `food_ids` in the reviewed file |
| Both write RPCs | `pairings_reviewed_at` | `now()` inside the RPC |
| Admin form | food options and groups | `fetchPairingFoods` |
| Admin form | loaded selection, and whether it changed | `fetchAdminRecipeDetail` → `recipe_food_pairings` ordered by position (`[]` on create), compared with the compacted slots as ordered id lists |

**Key invariants**:
- A recipe has 0, 2, or 3 pairings, with positions 1 to n and no repeated food (RPC rules plus the PK and unique constraints).
- A food used by any recipe cannot be deleted (`on delete restrict`).
- `pairings_reviewed_at` is non null exactly when a reviewed write has run for that recipe; default propose runs never send a reviewed recipe back to Haiku.
- Only the four scripts, the two RPCs, and the seed migrations write the new tables and column (AC-11).
- The section renders only when the list is non empty; there is no empty state.
- Propose scripts never write to the database; apply steps are all or nothing.

**Security model**: All new data is public catalog content with no PII. The three tables have RLS enabled, a `select` policy `using (true)` for `anon, authenticated`, and `insert, update, delete, truncate` revoked from `anon, authenticated` (the glossary pattern). The page reads through `fetch_recipe_detail` (`security invoker`, as today). `apply_recipe_pairings` is `security definer`, execute revoked from `public, anon, authenticated`, granted to `service_role` only. `admin_set_recipe_pairings` is `security definer` with the `user_preferences.is_admin` check, execute granted to `authenticated`. Mocktails only mode (spec 0063) needs no change: a hidden recipe hides its pairings with it, and food is fine for every age.

**Configuration required**: none new. The scripts use the existing `ANTHROPIC_API_KEY`, `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY`.

**Critical test scenarios**:
- Happy path: a recipe with 3 pairings shows them in position order after the Presentation tip on web and mobile, with `ja` names in `ja` and the English name for a food with no `ja` row. Verifies **AC-1**, **AC-2**
- Empty: a recipe with no rows renders no heading on either platform, and the My version tab shows the original's pairings. Verifies **AC-1**, **AC-3**
- `parseRecipeFoodPairings` and `validatePairingSelection` (vitest): out of order input sorts by position; a malformed element is dropped; counts 0, 2, 3 pass; 1 and 4 fail; a duplicate fails. Verifies **AC-1**, **AC-9**
- Review file validators and `buildFoodPairingSeedSql` (vitest): reject `reviewed: false`, a bad slug, a repeated name in another case, a missing `ko` name, a 61 character name; `--update` refuses to remove an in use food. Verifies **AC-5**, **AC-6**
- Failure case: an apply payload with one recipe holding a single food, or an unknown food id, or a deleted recipe raises `22023` and changes no row, including the other recipes in the payload. Verifies **AC-8**, **AC-10**
- Reviewed none: applying `food_ids: []` sets `pairings_reviewed_at`, and the next default propose run skips that recipe. Verifies **AC-7**, **AC-8**
- Admin: saving with one slot filled shows the error and calls nothing; editing only the name sends no pairing call (an unreviewed recipe stays unreviewed); a failed pairing call returns `pairings_failed` and a retry updates the same recipe. Verifies **AC-9**
- No clobber: after `import_catalog`, an `admin_upsert_recipe` call that changes ingredients, and a submission approval, the touched recipes keep their pairings and `pairings_reviewed_at`. Verifies **AC-11**
- Auth/permission: anon or a non admin calling `admin_set_recipe_pairings` gets `not authorized`; `authenticated` calling `apply_recipe_pairings` gets permission denied; a direct insert into any of the three tables as `authenticated` is refused. Verifies **AC-8**, **AC-9**, **AC-10**

## Build plan

Tracer Bullet: one migration lands the schema with three tracer foods, then one hand paired recipe proves the thread from the database to both screens before any content pipeline exists. The two pipelines then fill it, and the admin picker comes last.

1. **Thin thread on web.** Migration `<timestamp>_food_pairings.sql`: the three tables with checks, index, RLS, policies, and revokes; `recipes.pairings_reviewed_at`; both write RPCs with grants; `fetch_recipe_detail` drop and recreate with `food_pairings`; three tracer foods with all 8 translations. Plus its rollback. Apply it in the SQL editor, then pair one recipe by calling `admin_set_recipe_pairings` as the test admin. Regenerate `database.types.ts`. Shared `foodPairings.ts` (parser, selection check, `fetchPairingFoods`) with tests, and the `RecipeDetail` change. Web `food-pairings-section.tsx` wired into the page, with the heading in every web locale file. Satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-10**, **AC-12** (web heading)
2. **Mobile recipe screen.** `food-pairings-section.tsx`, the heading in every mobile locale file, and a parity check against the same tracer recipe. Satisfies **AC-1**, **AC-2**, **AC-3**, **AC-12** (mobile heading)
3. **Food list pipeline.** `foodPairingSeed.ts` (validators, seed SQL builder, `--update`) with tests, `propose-pairing-foods.ts`, `apply-pairing-foods.ts`, `package.json` entries. You run propose and review every food and translation (this stops for your review), then apply writes the seed migration. That migration, in order: sets `pairings_reviewed_at` to null on every recipe that has pairing rows, deletes every `recipe_food_pairings` row, deletes every `pairing_foods` row (translations cascade, so tracer ids that also appear in the reviewed list are simply inserted again), then inserts the reviewed foods and translations with plain `insert`. Its rollback does the same delete order and puts back the three tracer foods (the tracer recipe is left unpaired; pair it again by hand if needed). You run it in the SQL editor. Satisfies **AC-5**, **AC-6**, **AC-10**
4. **Recipe picks pipeline.** Pick validators (in `foodPairingSeed.ts`) with tests, `propose-recipe-pairings.ts`, `apply-recipe-pairings.ts`, `package.json` entries. You run propose and review the picks and none reasons (this stops for your review), then apply. Report how many recipes got 2, 3, or none. Satisfies **AC-7**, **AC-8**, **AC-1**
5. **Admin picker.** `adminRecipes.ts` changes (form values, loaded copy, validation, the third chained call with `pairings_failed`), the three grouped selects in `admin-recipe-form.tsx`, the food list query hook, and admin strings in every web locale file. Satisfies **AC-9**, **AC-12**
6. **Finish.** `supabase/tests/food_pairings_check.sql` (RLS on, direct writes refused, every AC-10 rule, the RPC count rules, restrict delete, grants, `fetch_recipe_detail` fallback to English, and the no clobber checks), run live; a missing key check across all locale files. Satisfies **AC-10**, **AC-11**, **AC-12**

## Consequences

**Positive**:
- About 70 foods × 8 languages are reviewed once, instead of about 17,000 per recipe strings, and a food's wording is fixed everywhere by one translation row.
- Pairings never need retranslating when a recipe is edited or a locale is added; a new locale needs only about 70 new names.
- The stored food ids make later features cheap (find drinks for a food, a party planner menu), with no new content.

**Negative / tradeoffs**:
- Picks are limited to the list. A drink that really calls for a dish not on it gets a near match or nothing, until an `--update` migration adds the food.
- Generic names ("Grilled shrimp") are less evocative than per recipe prose, and there is no "why" on the page.
- Two review passes stand between the schema and real content (the list, then about 634 sets of picks).
- An ingredient edit in admin can leave pairings that no longer fit, until you change them by hand in the same form.
- `fetch_recipe_detail` changes its return type again, so it is dropped and recreated; clients should deploy after the migration.
- The admin save is now three RPC calls; a failure in the third leaves the recipe and notes saved and the pairings unchanged, with the error shown.

**Neutral**:
- Two new review files under `packages/shared/scripts/tagging/` (already gitignored, per 0043).
- Removing a food later takes a deliberate re-pick first, because of the restrict rule.

## Follow-up

- [ ] Later, maybe: tap a food to find drinks that pair with it (the data is ready; needs a search filter).
- [ ] Later, maybe: pick pairings on the submission review screen too (spec 0064), which would need the approve RPC and the `admin-approve-submission` Edge Function to carry them.
