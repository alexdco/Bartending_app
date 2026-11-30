# 0070. Rank missing ingredients by the drinks they unlock

**Date**: 2026-11-30
**Status**: In Progress

## Summary

The pantry page gets a new section, "One more ingredient", that lists the missing ingredients which would each finish at least one recipe, ranked by how many ("Campari, makes 7 more drinks"). Each row can be added to the shopping list, or marked "I have it" so it goes straight into the pantry, and it expands to show the most famous drinks it unlocks. A new read only Postgres function does the ranking with the same rules as drink ideas (staples ignored, mocktails mode respected), so the numbers agree everywhere and nothing new is stored. It ships on web and mobile together.

## Requirements

**User stories**:
- As a home bartender, I want to see which single ingredient would let me make the most new drinks, so that my next purchase is the one that pays off most.
- As a home bartender, I want to add that ingredient to my shopping list in one tap, so that I remember to buy it.
- As a home bartender who realizes they already own a ranked ingredient, I want to mark it owned in one tap, so that the drinks unlock right away.
- As a visitor in mocktails only mode, or an adult using the mocktails filter, I want the ranking to only count drinks I can see, so that it never promotes alcohol to me.

**Acceptance criteria** (the contract):
- **AC-1**: The pantry page (web and mobile) shows a "One more ingredient" section after the pantry list and, on web, before drink ideas. On mobile it sits at the end of the pantry list (the `FlatList` footer). It shows only when the pantry has at least one item, and only when at least one ingredient qualifies; otherwise the section is not rendered at all (no spinner either while the mocktails flag is still resolving).
- **AC-2**: An ingredient qualifies when it is a non staple ingredient that is missing from the user's pantry and a live (not deleted) catalog recipe has a missing non staple count of exactly 1 (counted over `recipe_ingredients` rows, the same rule as `match_recipes_to_pantry`, so a recipe listing that ingredient on two lines does not count) where that ingredient is the missing one. Its unlock count is the number of distinct such recipes. Pantry substitutes (spec 0065 swaps) do not count as owning an ingredient.
- **AC-3**: Rows are ordered by unlock count, highest first, then by localized ingredient name (plain `asc`, as the existing read functions sort), then by ingredient id. The first 5 rows show; a "Show more" control reveals the rest, up to 20 rows total. With 5 or fewer rows, no "Show more" control appears.
- **AC-4**: Each row shows the localized ingredient name and its unlock count as a pluralized phrase ("Makes 1 more drink" or "Makes 7 more drinks"), formatted with the locale's number formatting.
- **AC-5**: Expanding a row shows up to 3 of the drinks it unlocks, ordered by fame score (highest first, recipes with no score last), then by localized name. Each name links to that recipe's page. When the row unlocks more than 3 drinks, an "and N more" line follows.
- **AC-6**: "Add to shopping list" on a row puts that ingredient on the user's shopping list. While it saves, both of that row's buttons are disabled (a double tap sends one request). The row stays in place, and once the ranking refetch lands its button shows a disabled "On your list" state. A ranked ingredient that was already on the list shows "On your list" from the first render.
- **AC-7**: "I have it" on a row adds the ingredient to the pantry. If the ingredient was on the shopping list, it is removed from the list in the same transaction (`buy_shopping_list_item`). While it saves, both of that row's buttons are disabled. Afterwards, the pantry, the shopping list, the ranking, recommendations, and drink ideas all refresh, and a pluralized status line says "Unlocked 1 drink" or "Unlocked N drinks" (N is the row's unlock count at tap time). The status line lives on the pantry page outside the section, so it still shows when that row was the last one and the section hides; it clears on the next ranking action or when the user leaves the page.
- **AC-8**: In mocktails only mode (spec 0063), or with the adult mocktails filter on, only mocktail safe recipes are counted, only mocktail visible ingredients can be ranked, and pantry rows outside the visible ingredients are ignored, exactly as `match_recipes_to_pantry` does.
- **AC-9**: Any pantry or shopping list change (from this section, the pantry search, the pantry remove button, or the shopping list page) invalidates the ranking, so the section never shows a stale count once the refetch lands.
- **AC-10**: While the ranking loads, the section shows a spinner. If it fails, the section shows an error with a Retry button and the rest of the page keeps working. If adding to the list or marking owned fails, the row shows an inline error and its buttons return to their previous state.
- **AC-11**: Adding to the list fires `unlock_ingredient_added_to_list`, and marking owned fires `unlock_ingredient_marked_owned`. Each event carries `ingredient_id`, `unlock_count`, and `rank` (the row's 1 based position in the full ordered list of up to 20, whether or not "Show more" revealed it), and nothing else about the user. Events go through each app's existing capture path, the same one `buildPantryItemAddedEvent` uses, so existing consent handling applies.
- **AC-12**: Ingredient and recipe names show in the user's locale, falling back to the English name like every other read. All new UI strings are translated through each app's i18n setup (next-intl on web, i18next on mobile).

## Decision

**Chosen option**: Option 1: A dedicated ranking function in Postgres

Add a read only, security invoker RPC `rank_unlock_ingredients` beside `match_recipes_to_pantry`, wrap it once in `packages/shared/src/unlockIngredients.ts`, and render it on both pantry screens through a TanStack Query hook per app. No schema change.

**Implementation skills**: `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`) · `nextjs-app-router-patterns` (`wshobson/agents`, `.agents/skills/nextjs-app-router-patterns/`) · `react-native-best-practices` (`callstackincubator/agent-skills`, `.agents/skills/react-native-best-practices/`) · `i18next-localization` (`i18next/i18next-cli`, `.agents/skills/i18next-localization/`) · `posthog-instrumentation` (`posthog/posthog-for-claude`, `.agents/skills/posthog-instrumentation/`) · `vitest` (`antfu/skills`, `.agents/skills/vitest/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch**:

No new table, column, or index. The function reads these existing tables (all owner scoped reads go through `auth.uid()`):

| Table | Used for |
|---|---|
| `recipes` (`id`, `name`, `deleted_at`, `fame_score`) | the recipe set (live rows only) and the preview order |
| `recipe_translations` (`recipe_id`, `locale`, `name`) | localized preview names |
| `recipe_ingredients` (`recipe_id`, `ingredient_id`) | which ingredients each recipe needs |
| `ingredients` (`id`, `name`, `is_staple`) | staple exclusion and the English fallback name |
| `ingredient_translations` (`ingredient_id`, `locale`, `name`) | localized ingredient names |
| `pantry_items` (`user_id`, `ingredient_id`) | what the user owns |
| `shopping_list_items` (`user_id`, `ingredient_id`) | the "On your list" flag |
| `mocktail_safe_recipes`, `mocktail_visible_ingredients` (views) | the mocktails filter (spec 0063) |

The ranking is computed on every read, so it can never go stale and has nothing to retain or delete.

**State transitions**: Per row, as the user sees it: `not on list` → (Add to shopping list) → `on list`; `not on list` or `on list` → (I have it) → `owned` (the row leaves the ranking on refetch). There is no stored state; each state is derived from `pantry_items` and `shopping_list_items`.

**API surface**:

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `rank_unlock_ingredients` (new RPC) | `rpc` (POST) | `result_limit: integer` (opt, default 20, clamped to 1 to 20) · `locale: text` (opt, default `'en'`) · `mocktails_only: boolean` (opt, default false, omitted when false) | rows of `ingredient_id uuid`, `name text`, `unlock_count integer`, `on_shopping_list boolean`, `preview_recipes jsonb` (array of up to 3 `{ id, name, base_name }`) | any session, anonymous included (granted to `anon`, `authenticated`, `service_role`, as `match_recipes_to_pantry`) | `28000` no active session |
| `addShoppingListItem` (existing) | upsert | `ingredientId` | none | session | throws on RLS or network failure |
| `buyShoppingListItem` → `buy_shopping_list_item` (existing) | `rpc` | `p_ingredient_id` | the pantry row | session | throws on failure |
| `fetchUnlockIngredients(client, { locale, mocktailsOnly })` (new shared wrapper) | function | as the RPC | `readonly UnlockIngredient[]` with `ingredientId`, `name`, `unlockCount`, `onShoppingList`, `previewRecipes: readonly { id, name, baseName }[]` | as the RPC | throws the Supabase error, like `fetchDrinkIdeaMatches` |

"I have it" calls the existing `buyShoppingListItem` (no new wrapper). That RPC already deletes a list row if there is one and upserts the pantry row, so the one call covers both "was on the list" and "was not".

`fetchUnlockIngredients` maps `base_name` to `baseName` and parses `preview_recipes` with a small type guard (array of objects with string `id`, `name`, `base_name`; anything else becomes `[]`), never a cast to `any`.

SQL shape (for `/develop`): a `plpgsql`, `stable`, `security invoker` function with `set search_path = ''` that starts with the same `if auth.uid() is null then raise exception 'no active session' using errcode = '28000'` guard and `public.resolve_locale(locale)` call as `match_recipes_to_pantry`. Copy that function's `recipe_totals` and `recipe_missing` CTEs exactly (they already carry the staple rule, the per row `count(*) filter` missing count, and the spec 0063 visible ingredient condition on the pantry join), but also select the missing ingredient's id. Keep recipes with `deleted_at is null`, `non_staple_count > 0`, `missing_count = 1`, and, when `mocktails_only`, an id in `mocktail_safe_recipes`. Group by the missing ingredient and count distinct recipe ids. When `mocktails_only`, also require the ingredient to be in `mocktail_visible_ingredients`. The preview is a `jsonb_agg` of the first 3 recipes per ingredient, ordered by `fame_score desc nulls last`, localized name, id. Order the result by `unlock_count desc`, localized name `asc`, id, then apply `limit least(greatest(result_limit, 1), 20)`. Add the same `revoke ... from public` and `grant execute ... to anon, authenticated, service_role` lines.

Client state (both apps): the hook file `use-unlock-ingredients.ts` exports `unlockIngredientsQueryKeyPrefix = ["unlockIngredients"]` and `unlockIngredientsQueryKey(locale, mocktailsOnly)`. The ranking cache is never written optimistically; buttons disable while pending and the row updates when the invalidated query refetches. Per row pending state is keyed by `ingredientId` and covers both buttons. Expanded rows are a set of `ingredientId`s, so they survive a reorder; "Show more" is one boolean. A new `useMarkUnlockOwned` mutation (in the pantry folder) wraps `buyShoppingListItem` and invalidates the `pantry`, `shoppingList`, `drinkIdeas`, `recommendations`, and `unlockIngredients` prefixes.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| rank | the user | `auth.uid()` from the session JWT |
| rank | owned ingredients | `pantry_items` where `user_id = auth.uid()` |
| rank | which recipes count | `recipes` where `deleted_at is null`, intersected with `mocktail_safe_recipes` when `mocktails_only` |
| rank | staple exclusion | `ingredients.is_staple` |
| rank | `unlock_count` | derived: count of distinct recipe ids whose only missing non staple ingredient is this one |
| rank | `name` | `coalesce(ingredient_translations.name, ingredients.name)` for `resolve_locale(locale)` |
| rank | `locale` | input param, from `useLocale()` on web and the i18next language on mobile (same source drink ideas uses) |
| rank | `mocktails_only` | input param, from `useMocktailsQuery()` (web `apps/web/src/mocktails/use-mocktails-query.ts`, mobile `apps/mobile/src/mocktails/mocktails-context.tsx`), which applies `shouldFilterMocktails`; wait for its `ready` flag before fetching |
| rank | `on_shopping_list` | `exists` on `shopping_list_items` for `auth.uid()` and this ingredient |
| rank | `preview_recipes[].name` / `base_name` / order | `coalesce(recipe_translations.name, recipes.name)`, `recipes.name`, `recipes.fame_score` |
| expand | "and N more" | derived: `unlock_count - preview_recipes.length` (client) |
| expand | recipe link | web: `/recipes/${buildRecipeSlugPath(id, name, baseName)}` as in `apps/web/src/recipes/recipe-card.tsx`; mobile: the same `buildRecipeSlugPath` route the mobile recipe card uses |
| render | 5 visible, "Show more" | constants in the shared module: `UNLOCK_INGREDIENTS_VISIBLE = 5`, `UNLOCK_INGREDIENTS_LIMIT = 20` |
| render | section visibility | pantry query has at least one item (the same gate as drink ideas, spec 0038 AC-5) and the ranking returned at least one row |
| I have it | "Unlocked N drinks" | the row's `unlockCount` captured at tap time (not refetched, so it matches what the user saw) |
| analytics | `ingredient_id`, `unlock_count`, `rank` | the row's `ingredientId`, `unlockCount`, and its 1 based index in the rendered list |

**Key invariants**:
- An ingredient never appears in the ranking if it is in the user's pantry (as seen by the current mocktails mode) or is a staple.
- `unlock_count >= 1` for every row, and `preview_recipes` holds `min(unlock_count, 3)` entries.
- Every recipe counted in `unlock_count` satisfies `match_recipes_to_pantry`'s own predicate (its `missing_count = 1` branch), because both functions share the same `recipe_missing` CTE. Drink ideas is paginated, so a counted recipe may sit on a later page; the rule agrees, not the rendered page.
- In mocktails mode, no counted recipe falls outside `mocktail_safe_recipes`, and no ranked ingredient falls outside `mocktail_visible_ingredients`.
- Every pantry and shopping list mutation in either app invalidates the `unlockIngredients` query prefix alongside `pantry`, `drinkIdeas`, and `recommendations` (the add and remove hooks in each app's `use-pantry-mutations.ts` and `use-shopping-list-mutations.ts`, plus the new `useMarkUnlockOwned`).

**Security model**: The function is `security invoker`, so existing RLS on `pantry_items` and `shopping_list_items` applies, and the function also filters explicitly on `auth.uid()`. It raises `28000` without a session, like `match_recipes_to_pantry`. Catalog tables are already world readable. Guests use their anonymous session (spec 0009), so they get the full feature. The function reveals nothing beyond the caller's own pantry and list plus public catalog data. No regulated data is involved, and the analytics events carry a catalog ingredient id and two integers, no PII.

**Configuration required**: None. No new environment variables, secrets, or feature flags.

**Critical test scenarios**:
- Happy path: with a pantry of gin and sweet vermouth and a catalog where Campari is the last missing ingredient of Negroni and Americano (no other qualifier), the section shows "Campari, Makes 2 more drinks", the expand shows both names in fame order, and "Add to shopping list" flips it to "On your list", verifies **AC-1**, **AC-2**, **AC-4**, **AC-5**, **AC-6**.
- Ranking rules: a recipe missing two ingredients contributes to neither; a recipe listing the same missing ingredient on two lines contributes nothing (matching drink ideas); a missing staple (ice) never ranks; a deleted recipe never counts; ties sort by localized name, verifies **AC-2**, **AC-3**.
- Last row: "I have it" on the only ranked row hides the section but the "Unlocked N drinks" line stays visible; a double tap sends one request, verifies **AC-1**, **AC-6**, **AC-7**.
- Owned with list row: "I have it" on an ingredient already on the list removes the list row, adds the pantry row, shows "Unlocked N drinks", and the ingredient leaves the ranking while drink ideas grows, verifies **AC-7**, **AC-9**.
- Mocktails: in mocktails mode, an alcoholic recipe one ingredient away does not count, and a hidden alcoholic pantry row does not make a mocktail look closer than it is, verifies **AC-8**.
- Failure case: the RPC errors, so the section shows Retry while the pantry list still works; a failed "I have it" shows the inline error and leaves the row unchanged, verifies **AC-10**.
- Auth/permission: calling `rank_unlock_ingredients` with no session raises `28000`; one user's call never reflects another user's pantry, verifies the security model and **AC-2**.
- Analytics: each action fires exactly one event with `ingredient_id`, `unlock_count`, and `rank`, verifies **AC-11**.
- Empty: an empty pantry sends no ranking request and renders no section; a pantry with no qualifiers renders no section, verifies **AC-1**.

## Build plan

Tracer Bullet: the first slice runs the thinnest real thread through every layer (SQL, shared wrapper, web hook, a bare web section), then later slices thicken it and bring mobile along.

1. **Slice 1, the thread.** Migration `supabase/migrations/<timestamp>_rank_unlock_ingredients.sql` creating `rank_unlock_ingredients` exactly as in the SQL shape above (copied CTEs, `missing_count = 1`, ordering, limit, locale, `on_shopping_list`, `preview_recipes`, mocktails conditions, grants). This is a manual stop: you run the SQL in the dashboard SQL editor, then regenerate `packages/shared/src/database.types.ts` (generate the types for the BartendingAppWeb project, or hand add the function's `Args` and `Returns` if generation is unavailable) before the rest of slice 1 continues, satisfies **AC-2**, **AC-3**, **AC-8**, **AC-12**.
2. **Slice 1.** `packages/shared/src/unlockIngredients.ts` with `UnlockIngredient` types, `fetchUnlockIngredients` (with the `preview_recipes` type guard), the `UNLOCK_INGREDIENTS_VISIBLE` / `UNLOCK_INGREDIENTS_LIMIT` constants, and a pure `splitUnlockPreview(previewRecipes, unlockCount)` returning `{ shown, remaining }`. Export from the barrel. Unit tests beside it (row mapping, malformed preview becomes `[]`, omitted `mocktails_only` when false, error passthrough, preview split), satisfies **AC-2**, **AC-5**.
3. **Slice 1.** Web `apps/web/src/pantry/use-unlock-ingredients.ts` (query key `["unlockIngredients", locale, { mocktailsOnly }]`, enabled only when the pantry has items and the mocktails query is ready) and a minimal `unlock-ingredients-section.tsx` on the pantry page rendering names and counts in the AC-1 position. This proves the whole pipe end to end, satisfies **AC-1**, **AC-4**.
4. **Slice 2, actions.** Web "Add to shopping list" (reuse the existing shopping list add mutation, no optimistic write to the ranking cache) and "I have it" (new `useMarkUnlockOwned` over `buyShoppingListItem`, invalidating the five prefixes), with per row pending state and the "Unlocked N drinks" status line (`role="status"`) held in the pantry page component. Add `unlockIngredientsQueryKeyPrefix` to the invalidation lists in `use-pantry-mutations.ts` and `use-shopping-list-mutations.ts`, satisfies **AC-6**, **AC-7**, **AC-9**.
5. **Slice 2.** Web expand with up to 3 linked drink names plus "and N more", and "Show more" past 5 rows, satisfies **AC-3**, **AC-5**.
6. **Slice 2.** Web loading, error with Retry, per row inline errors, and next-intl strings in every web locale file (with ICU plurals for the counts), satisfies **AC-10**, **AC-12**.
7. **Slice 3, analytics.** Add both event names and builders to `packages/shared/src/analytics.ts` (with tests), and fire them from the web actions, satisfies **AC-11**.
8. **Slice 4, mobile.** `apps/mobile/src/pantry/use-unlock-ingredients.ts` (with `enabled: session !== null` per mobile convention) and `unlock-ingredients-section.tsx` as the pantry `FlatList`'s `ListFooterComponent`, with the same actions, expand, show more, states, and analytics. Add the invalidation to the mobile pantry and shopping list mutation hooks, and the strings to `en.json` and `es.json`, satisfies **AC-1** to **AC-12** on mobile.
9. **Verify.** Run the critical test scenarios above in both apps, including the mocktails case, the duplicate line case, and the last row case, satisfies **AC-1** to **AC-12**.

## Consequences

**Positive**:
- One source of truth for "how close am I to this drink": the ranking and drink ideas share rules, so their numbers never disagree.
- Only 20 small rows cross the network; phones never download the catalog.
- No schema, nothing to migrate later, nothing stale.

**Negative / tradeoffs**:
- The matching rules now live in two SQL functions. A future change to matching (substitute aware matching, optional garnish lines) must update both, or the invariant that the lists agree breaks. The spec 0063 mocktails conditions are already duplicated the same way.
- The function scans every recipe on each pantry change, as drink ideas already does. That is fine at today's catalog size; if pantry page latency grows, profile both functions together before adding anything.
- Recipes two ingredients away get no credit, so a bottle that sets up many near misses ranks low. That was a deliberate choice for an honest number.
- There is no way to dismiss an ingredient you will never buy; it keeps ranking until you buy it or the catalog changes.

**Neutral**:
- The existing mobile pantry screen has hardcoded English strings. The new section uses i18next per the mobile convention, so the screen ends up mixed until the rest of it is migrated.
- Feature 99 (home bar starter kit) is the multi bottle version of this idea and can reuse this function's counting CTE.

## Follow-up

- [ ] When substitute aware matching (owning a reviewed swap counts as owning the ingredient) is designed, change `match_recipes_to_pantry` and `rank_unlock_ingredients` together.
- [ ] Consider extracting the shared `recipe_missing` CTE into one SQL helper (a view or function returning recipe id, missing count, and missing ingredient id) used by both `match_recipes_to_pantry` and `rank_unlock_ingredients`, so the two cannot drift. It touches spec 0063's function, so it is its own change.
- [ ] Consider a dismiss ("never buying this") list if usage data shows people ignoring the top row.
- [ ] Migrate the mobile pantry screen's existing hardcoded strings to i18next (outside this feature).
