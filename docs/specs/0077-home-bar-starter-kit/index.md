# 0077. Home bar starter kit from a greedy bottle pick

**Date**: 2026-12-02
**Status**: In Progress

## Summary

A new Starter kit page answers "which bottles should I buy first?". It lists 3 to 12 bottles (6 by default) in order, each with how many new drinks it adds and the running total, starting from whatever the user already owns. The pick is a greedy set cover (at each step, take the bottle that finishes the most drinks) run by a pure function in `packages/shared`, fed by one small read only Postgres function that returns the catalog's recipe to ingredient map. In mocktails mode the same page builds a non alcoholic kit instead, so it never promotes alcohol.

## Requirements

**User stories**:
- As a new home bartender, I want an ordered list of the few bottles that unlock the most drinks, so that my first purchases go furthest.
- As a home bartender with some bottles already, I want the kit to start from my pantry, so that it only suggests what I don't have.
- As a home bartender, I want to choose how many bottles the kit has, so that it fits what I'm willing to buy.
- As a home bartender, I want to put the kit's bottles on my shopping list in one tap, so that I remember to buy them.
- As a visitor in mocktails only mode, or an adult using the mocktails filter, I want a non alcoholic starter kit, so that the page is useful to me and never shows alcohol.

**Acceptance criteria** (the contract):
- **AC-1**: A Starter kit page exists on web (`/[locale]/starter-kit`) and mobile (a `starter-kit` stack screen, hidden from the tab bar). It is reached from a "Build a starter kit" link on the pantry page and from the empty pantry state ("Not sure where to start? See a starter kit"). Everyone can use it, guests (anonymous sessions) included.
- **AC-2**: Bar kit (when the mocktails flag from spec 0063 is off). A counted recipe is a live (not deleted) catalog recipe with at least one non staple line whose ingredient is alcoholic (`public.is_alcoholic_category`, so a null or unknown category counts as alcoholic). A counted recipe is makeable when every one of its non staple alcoholic lines is covered (owned in the pantry, or earlier in the kit); its non alcoholic lines are assumed on hand. Candidates are alcoholic ingredients that appear in at least one counted recipe and are not in the pantry. Matching is by exact ingredient id: substitutes (spec 0065) never count as covering a line, the same rule as drink ideas and spec 0070.
- **AC-3**: Mocktail kit (when the mocktails flag is on). A counted recipe is a live recipe in `mocktail_safe_recipes` with at least one non staple line. It is makeable when every one of its non staple lines is covered; nothing is assumed on hand. Candidates are non staple ingredients in `mocktail_visible_ingredients` that appear in at least one counted recipe and are not in the pantry. The page title and copy say "Mocktail starter kit" and "items" instead of "bottles", and no alcoholic ingredient or recipe ever appears.
- **AC-4**: Above the list, a baseline line says how many counted recipes are makeable now from the pantry alone, pluralized with locale number formatting. In the bar kit it reads "With your bottles you can make 4 drinks" (it counts only alcoholic lines, so it can differ from pantry page counts); in the mocktail kit "You can make 4 mocktails now". Only pantry items that are in the catalog's ingredient list count for coverage; everything else in the pantry is ignored (in the bar kit, owned mixers change nothing, since mixers are assumed).
- **AC-5**: Each step picks the candidate that makes the most not yet makeable counted recipes makeable. Ties go to the higher sum of `fame_score` (null counts as 0) over the recipes it would complete, then the localized ingredient name ascending (`a.localeCompare(b, locale)`), then the ingredient id. The result is deterministic for the same catalog, pantry, locale, and mode.
- **AC-6**: When no remaining candidate completes any recipe on its own, the step picks the candidate that appears in the most not yet makeable counted recipes, with ties broken by the fame sum over those recipes, then localized name, then id. That row shows "+0 drinks" and "Gets you closer to N drinks" (N is that appearance count, pluralized); `closerCount` is null on every row that completed at least one drink. Zero gain and positive rows may alternate. Since every candidate appears in some counted recipe, the list can only run out once every counted recipe is makeable; then it ends shorter than the chosen size and, only in that case, shows the note "That's every drink covered."
- **AC-7**: Each row shows its 1 based position, the localized ingredient name, "+N drinks" (the recipes it completed at that step), and the running total of makeable counted recipes after it (baseline plus all completions so far). Counts are pluralized and use the locale's number formatting.
- **AC-8**: A row with at least one completed drink can expand to show up to 3 of the drinks it completed, ordered by `fame_score` descending (nulls last, on purpose unlike the AC-5 sum where null counts as 0), then localized name (`localeCompare`), then id, each linking to the recipe page. When it completed more than 3, an "and N more" line follows. Rows with "+0 drinks" have no expand control.
- **AC-9**: A size control (minus and plus buttons around the number) sets the kit size from 3 to 12, default 6. The size lives in the URL as `?size=N` on web (written with a replace navigation that keeps the locale prefix and any other params) and as the `size` route param on mobile (written with `router.setParams`, not persisted across app restarts). Only a single value matching `/^\d+$/` between 3 and 12 is accepted; a missing, repeated, non digit (`6.5`, `1e1`, or a value with spaces), or out of range value shows 6. The kit is always computed to 12 rows and then trimmed to the size, so the first k rows are the same for every size of at least k, and changing the size never recomputes.
- **AC-10**: The kit is always computed from the current pantry. Any pantry change (pantry page, shelf scan, "I have it" on spec 0070, the shopping list "bought" action) refreshes the pantry query, and the kit recomputes when it lands. A pantry ingredient never appears as a row.
- **AC-11**: Each row has "Add to shopping list". While it saves, that button is disabled (a double tap sends one request). Once the shopping list refetch lands, a row whose ingredient is on the list shows a disabled "On your list", which also shows from the first render for items already on the list. An "Add all to shopping list" button adds every shown kit row not yet on the list in one request (a single multi row `.upsert([...])` with `ignoreDuplicates`, so it either adds them all or none). It is disabled while saving and when every shown row is already on the list. While the shopping list query loads, every add button is disabled; if that query fails, rows show "Add to shopping list" (adding is idempotent). An item already on the list but hidden from the list read by mocktails mode shows "Add", and adding it again is a harmless no op.
- **AC-12**: When the pantry already makes every counted recipe, the page shows "You can already make every drink in the catalog" (or "every mocktail" in the mocktail kit) and no list, size control, or Add all button. When the catalog has no counted recipes at all (total 0), it shows "No drinks to plan a kit from yet" instead, with the same hidden controls.
- **AC-13**: Until the mocktails flag is known, the session exists (`useSession` per app), and both the catalog and the pantry have loaded, the list area shows a spinner and never paints a kit for the wrong mode: the catalog query key includes mode and locale and uses no placeholder or previous data, so a mode or locale switch shows the spinner again and resets expanded rows and pending states. If the catalog or pantry read fails, or the guest session cannot be created, the list area shows an error with Retry, and the rest of the page (header, links) still works. If adding to the list fails (one row or Add all), an inline error shows next to the control that failed, and its buttons return to their previous state.
- **AC-14**: Analytics, through each app's existing consent checked `track()`:
  - `starter_kit_viewed` fires once per page mount (a ref guard, safe under React strict mode), on the first render that is neither loading nor an error, the AC-12 states included, and never again for a mode switch, a size change, or a Retry. Properties: `kit_size`, `mode` (`bar` or `mocktail`), `owned_count` (`StarterKit.ownedCount`), `row_count` (rows shown, 0 in the AC-12 states), `platform`.
  - `starter_kit_size_changed` fires only on a stepper button press, never on a hand edited URL: `from_size` (the parsed size before the press), `to_size`, `mode`, `platform`.
  - `starter_kit_added_to_list` fires on mutation success only, with values captured at tap time: `scope` (`one` or `all`), `ingredient_id` and `rank` for `one` (null for `all`), `count` (ingredient ids sent), `mode`, `platform`.
  Nothing else about the user.
- **AC-15**: Ingredient and recipe names show in the user's locale, falling back to the English name like every other read. All new UI strings go through next-intl (web) and i18next (mobile), with keys in every locale file each app ships.
- **AC-16**: The web page sets a localized title and description and `robots: noindex`, and is not added to the sitemap. It renders the kit on the client.
- **AC-17**: Accessibility: the size buttons have labels ("Fewer bottles", "More bottles") and are disabled at 3 and 12, with the current size announced, and focus moves to the size number when the pressed button becomes disabled; the kit is a semantic ordered list; each expand control exposes its expanded state; a successful add or Add all is announced politely; the mobile screen meets the same labels and roles.

## Decision

**Chosen option**: Option 1: Pure shared greedy function fed by one catalog RPC

Add a read only, security invoker RPC `starter_kit_catalog(locale, mocktails_only)` that returns the counted recipes and candidate ingredients as one jsonb document, a fetch wrapper and a pure `buildStarterKit` in a new `packages/shared/src/starterKit.ts`, and a page on each app that combines it with the existing pantry and shopping list queries. No new table or column; nothing is stored.

**Implementation skills**: `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`) · `nextjs-app-router-patterns` (`wshobson/agents`, `.agents/skills/nextjs-app-router-patterns/`) · `react-native-best-practices` (`callstackincubator/agent-skills`, `.agents/skills/react-native-best-practices/`) · `i18next-localization` (`i18next/i18next-cli`, `.agents/skills/i18next-localization/`) · `posthog-instrumentation` (`posthog/posthog-for-claude`, `.agents/skills/posthog-instrumentation/`) · `vitest` (`antfu/skills`, `.agents/skills/vitest/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch**:

No new table, column, or index. The RPC reads existing tables and views:

| Table or view | Used for |
|---|---|
| `recipes` (`id`, `name`, `deleted_at`, `fame_score`) | live recipes, preview order, tie breaks |
| `recipe_translations` (`recipe_id`, `locale`, `name`) | localized recipe names |
| `recipe_ingredients` (`recipe_id`, `ingredient_id`) | which ingredients each recipe needs |
| `ingredients` (`id`, `name`, `is_staple`, `category`) | staple exclusion, English fallback name, alcoholic flag via `public.is_alcoholic_category(category)` |
| `ingredient_translations` (`ingredient_id`, `locale`, `name`) | localized ingredient names |
| `mocktail_safe_recipes`, `mocktail_visible_ingredients` (views, spec 0063) | the mocktail kit |
| `pantry_items`, `shopping_list_items` | read through the existing pantry and shopping list queries, not the RPC |

The kit is computed on every render from the catalog plus the pantry, so it never goes stale and has nothing to retain or delete. Shopping list writes reuse `shopping_list_items` and its existing RLS.

**State transitions**: Per row, as the user sees it: `not on list` → (Add to shopping list, or Add all) → `on list`. No stored state; derived from `shopping_list_items`. A row leaves the kit only when its ingredient enters the pantry.

**API surface**:

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `starter_kit_catalog` (new RPC) | `rpc` (POST) | `locale: text` (opt, default `'en'`) · `mocktails_only: boolean` (opt, default false) | one `jsonb`: `{ recipes: [{ id, name, base_name, fame_score, ingredient_ids }], ingredients: [{ id, name, base_name }] }` | any session, anonymous included (granted to `anon`, `authenticated`, `service_role`) | `28000` no active session |
| `fetchStarterKitCatalog(client, { locale, mocktailsOnly })` (new, shared) | function | as the RPC | `StarterKitCatalog` (`recipes: readonly StarterKitRecipe[]`, `ingredients: readonly StarterKitIngredient[]`), camelCased | as the RPC | throws the Supabase error, like `fetchUnlockIngredients` |
| `buildStarterKit({ catalog, pantryIngredientIds, locale })` (new, shared, pure) | function | the parsed catalog · `readonly string[]` · `Locale` (for `localeCompare`) | `StarterKit`: `{ ownedCount, baselineCount, totalCount, complete: boolean, rows: readonly StarterKitRow[] }` with up to `STARTER_KIT_MAX_SIZE` (12) rows; the UI shows `rows.slice(0, size)` and the "every drink covered" note when that slice is shorter than `size`; `ownedCount` is the number of pantry ids in `catalog.ingredients`; each row `{ rank, ingredientId, name, addedCount, runningTotal, closerCount: number \| null, completedRecipes: readonly { id, name, baseName }[] }` | none | none (pure) |
| `parseStarterKitSize(value)` (new, shared, pure) | function | `string \| readonly string[] \| undefined` | `number` in 3 to 12; a single `/^\d+$/` value in range, else 6 (arrays give 6) | none | none |
| `addShoppingListItems(client, ingredientIds)` (new, shared) | upsert | `readonly string[]` (deduplicated, empty is a no op) | none | session (`user_id` from `client.auth.getSession()`, as `addShoppingListItem`) | throws on RLS or network failure; one `.upsert([...], { onConflict: "user_id,ingredient_id", ignoreDuplicates: true })` statement, so all or none |
| `addShoppingListItem` (existing) | upsert | `ingredientId` | none | session | throws |

RPC shape (for `/develop`): `language sql` or `plpgsql`, `stable`, `security invoker`, `set search_path = ''`, starting with the same `auth.uid() is null` → `28000` guard and `public.resolve_locale(locale)` call as `rank_unlock_ingredients`. Lines are `recipe_ingredients` joined to non staple `ingredients`, from live recipes only. The bar kit keeps only alcoholic lines (`public.is_alcoholic_category(i.category)`) and drops recipes left with none. The mocktail kit keeps recipes in `mocktail_safe_recipes` and lines whose ingredient is in `mocktail_visible_ingredients`. `ingredient_ids` is the distinct id array per recipe (a recipe listing an ingredient twice needs it once). `ingredients` holds exactly the ids that appear in some returned recipe. Names fall back from the translation to the English name; `base_name` is always the English name. Add `revoke ... from public` and `grant execute ... to anon, authenticated, service_role`, plus a rollback file, as the spec 0070 migration did. Because the bar kit's `ingredients` list is exactly the alcoholic ones, and the mocktail kit's exactly the visible ones, the candidate set is "catalog ingredients minus the pantry", and `buildStarterKit` needs no category logic.

`buildStarterKit` algorithm: build an inverted index (ingredient id → recipe indexes). Covered = pantry ids that are in `catalog.ingredients`. Baseline = recipes whose ids are all covered. Each step, for every remaining candidate, count the not yet makeable recipes it completes (all other ids covered). Pick per AC-5; on all zero, pick per AC-6 (appearance count), or stop when every recipe is makeable. Steps stop at 12 rows. `complete` is true when the baseline already equals the total, including a total of 0 (AC-12 tells the two apart by `totalCount`). It runs in well under a frame for 12 steps over about 300 candidates and 600 recipes; memoize it on catalog, pantry ids, and locale (never on size).

`fetchStarterKitCatalog` parses the jsonb with small type guards (arrays of objects with the expected string, number, or null fields; malformed entries are dropped, never cast to `any`).

Client state (both apps): a `starter-kit/` feature folder with `use-starter-kit-catalog.ts` exporting `starterKitCatalogQueryKey(locale, mocktailsOnly)` under the prefix `["starterKitCatalog"]`, `enabled` only when the mocktails flag is ready and a session exists, `staleTime` 10 minutes (catalog edits are rare). No `placeholderData`, so a mode or locale switch shows the spinner (AC-13). The kit is `useMemo(buildStarterKit(...))` over that query and the existing `usePantry()` (`apps/web/src/pantry/use-pantry.ts`, `apps/mobile/src/pantry/use-pantry.ts`; already keyed by locale and mocktails flag); "On your list" comes from the existing `useShoppingList()` in each app's `shopping-list/` folder; the session from `useSession()` in each app's `auth/` folder. Add to list mutations invalidate the `shoppingList` and `unlockIngredients` prefixes (the kit itself only depends on the pantry). Per row pending state is keyed by `ingredientId`; Add all has its own pending flag. Expanded rows are a set of `ingredientId`s.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Kit mode (bar or mocktail) | which kit to build | `useMocktailsQuery().mocktailsOnly` (spec 0063) on each app |
| Kit size | rows to show | `?size` (web search param) or `size` route param (mobile), parsed by `parseStarterKitSize` |
| Counted recipes and their required ingredient ids | the coverage universe | `starter_kit_catalog` → `recipes[].ingredient_ids` |
| Candidate ingredients | which bottles may be picked | `starter_kit_catalog` → `ingredients` minus the pantry ids |
| Owned items, `ownedCount` | coverage at step 0 | `usePantry()` in each app (`ingredient_id` per pantry row), intersected with `catalog.ingredients` |
| Baseline count, +N, running total, "closer to N" | row numbers | derived in `buildStarterKit` |
| Tie break fame | ordering | `recipes.fame_score` via the RPC (null as 0) |
| Ingredient and recipe display names | row and preview text | RPC `name` (localized with English fallback via `resolve_locale`) |
| Preview drinks and "and N more" | expanded row | `StarterKitRow.completedRecipes`, sorted per AC-8 |
| "On your list" | row state, Add all enabled | existing shopping list query (`ingredient_id`) |
| `owned_count`, `row_count`, `kit_size`, `mode` | analytics | `buildStarterKit` output, parsed size, mocktails flag |
| `platform` | analytics | constant per app (`web`, `mobile`) |

**Key invariants**:
- A kit row is never in the pantry, never repeats, and in the mocktail kit is never alcoholic.
- `runningTotal` never decreases down the list, and the last row's `runningTotal` is at most `totalCount`.
- The size never enters `buildStarterKit`; every size is a prefix of the same 12 row result.
- The same catalog, pantry, locale, and mode always produce the same kit.
- Exact ingredient ids only; substitutes never cover a line.

**Security model**: The RPC returns only public catalog data, but it keeps the session guard and is security invoker like every other catalog read, so RLS on `recipes` and `ingredients` still applies. Pantry and shopping list reads and writes go through the existing owner scoped tables and RLS (`auth.uid()`), anonymous sessions included. No PII, no regulated data, no new public endpoint beyond a read only RPC behind a session.

**Configuration required**: none.

**Critical test scenarios**:
- Happy path: an empty pantry with a fixture catalog yields 6 rows where row 1 completes the most recipes and running totals add up; adding row 1 to the pantry shifts the kit so the old row 2 becomes row 1, verifies **AC-2**, **AC-5**, **AC-7**, **AC-10**
- Mixers assumed: a recipe of gin plus lime juice counts as makeable after Gin alone in the bar kit, while the mocktail kit needs every non staple line, verifies **AC-2**, **AC-3**
- Zero gain: a catalog where every recipe needs two new spirits picks by appearance count and shows "+0 drinks", and the next row then completes drinks (mixed rows); a small catalog that gets fully covered before 12 rows ends early with the note only when the shown size exceeds the rows, verifies **AC-6**
- Mocktails mode with alcohol in the pantry: those pantry rows are ignored and the baseline counts only mocktails, verifies **AC-3**, **AC-4**
- Ties: two candidates completing the same count are ordered by fame sum, then name, then id, verifies **AC-5**
- Prefix: sizes 3, 6, and 12 share their leading rows; a `size` of `abc`, `2`, `13`, or a repeated param parses to 6, verifies **AC-9**
- Everything owned: a pantry that already makes every counted recipe shows the complete message and no list, verifies **AC-12**
- Add all failure: a rejected upsert leaves every row unchanged and shows the inline error with Retry, verifies **AC-11**, **AC-13**
- Mode: with the mocktails flag on, the RPC returns only mocktail safe recipes and visible ingredients, and no alcoholic name renders, verifies **AC-3**
- Auth/permission: calling `starter_kit_catalog` with no session raises `28000`; a guest session gets the kit and can add to its own shopping list only, verifies **AC-1**, **AC-11**

## Build plan

Tracer Bullet: the first task runs the whole pipe (RPC, shared function, one web page, real pantry) for the bar kit; later tasks thicken it.

1. Thread: migration `starter_kit_catalog` (with rollback and an SQL check that compares its recipe count with a direct count and lists any two returned ingredients sharing a display name, which would look like duplicate rows), `starterKit.ts` in shared (`fetchStarterKitCatalog`, type guards, `buildStarterKit`, `parseStarterKitSize`) with vitest tests for every rule above, regenerate `database.types.ts`, and the web `/[locale]/starter-kit` page showing the baseline and 6 bar kit rows from the real pantry, satisfies **AC-2**, **AC-4**, **AC-5**, **AC-6**, **AC-7**, **AC-10**
2. Web thicken: size control with `?size` (replace navigation), expand previews, per row and Add all shopping list actions (`addShoppingListItems` with tests), complete, loading, and error states, the mocktail kit and its copy, the pantry page link and empty state link, `noindex` metadata, satisfies **AC-1**, **AC-3**, **AC-8**, **AC-9**, **AC-11**, **AC-12**, **AC-13**, **AC-16**
3. Mobile parity: `src/app/starter-kit.tsx` (hidden in `app-tabs.tsx`) and `src/starter-kit/` hooks and components, with the `size` route param, every state and action above, and the pantry screen and empty state links, satisfies **AC-1** to **AC-13**
4. Finish: analytics builders in `analytics.ts` with tests and call sites on both apps, strings in every locale, accessibility pass on both apps, satisfies **AC-14**, **AC-15**, **AC-17**

## Consequences

**Positive**:
- One pure, fully unit tested function decides the kit, shared by both apps, so web and mobile always agree.
- Nothing new is stored, so the kit can never go stale against the catalog or pantry.
- The catalog RPC is the same for every user in a mode and locale, so TanStack Query caches it across visits.

**Negative / tradeoffs**:
- The client downloads the whole counted catalog map (about 600 recipes, a few tens of KB of JSON) on first visit, larger than a server computed list of 12 rows.
- Greedy set cover is not optimal: the best 6 bottles as a set can beat the greedy 6. It is predictable, explainable step by step, and what the scope asked for.
- "Mixers are assumed" means the bar kit overstates what a user can make if they lack juices or syrups; the copy says so.
- No budget yet: a kit may lead with an expensive bottle.
- Gear (spec 0075) is ignored, so a kit can count drinks that need a shaker the user lacks.
- The mocktail kit assumes nothing on hand, so basics take slots: on the live catalog the top mocktail items are Sugar (13 recipes), Milk (10), Yoghurt (8), and Lemon Juice (6). Accepted for a small mocktail catalog; revisit if feedback says otherwise.
- Substitutes never cover a line, so a user owning a different gin than a recipe names still sees that gin suggested, consistent with drink ideas and spec 0070.

**Neutral**:
- A new `starter-kit/` feature folder in each app and a new hidden mobile route.
- Counts here can differ from spec 0070's "One more ingredient" counts, because that feature requires every non staple line and this bar kit assumes mixers. The copy for each says what it counts.

## Follow-up

- [ ] Budget tier: needs per ingredient price data (for example a `$` to `$$$` tier seeded by a propose and review script); design separately if wanted.
- [ ] Optional gear aware kit using spec 0075's `user_gear`.
- [x] Consider a public, server rendered "best starter bottles" page for search traffic, if analytics show interest. Designed in [0095](../0095-public-starter-kit-page/index.md).
- [ ] Classify the 8 null category ingredients (they count as alcoholic, so they can appear in the bar kit).
