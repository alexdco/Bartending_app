# 0097. Mocktail version beyond the recipe page

**Date**: 2026-12-17
**Status**: In Progress

## Summary

Spec 0076 put a "Make it a mocktail" switch on the recipe page. This spec carries that mocktail version (an alcoholic recipe turned fully alcohol free with reviewed swaps) into three more places: a "Mocktail versions" chip on search, drink ideas that count a non alcoholic swap you own (like Non alcoholic gin) as covering a spirit line, and a "Serve as mocktail" switch on each drink in a party plan. One new database view decides which recipes have a full mocktail version, so all three surfaces agree with the recipe page. Mocktails only mode stays exactly as it is, and nothing here works well until you finish reviewing the 0076 swap seed.

## Requirements

**User stories**:
- As someone not drinking tonight, I want to search only cocktails I can make fully alcohol free, so I find options fast.
- As someone who owns Non alcoholic gin, I want drink ideas to show the drinks I can make as mocktails with what I have.
- As a host, I want some drinks in my party plan served as mocktails, so the batch and shopping list buy the right bottles.
- As a co-host reading a shared plan, I want to see which drinks are mocktails and the same totals the host sees.

**Acceptance criteria**:

*Shared definition*
- **AC-1 (full mocktail version)**: A recipe **has a full mocktail version** when it is not deleted, is not mocktail safe (not in `mocktail_safe_recipes`), has at least one alcoholic line (its ingredient's category is alcoholic under `public.is_alcoholic_category`, null included, staples included), and every alcoholic line's ingredient has at least one `ingredient_substitutes` row whose substitute is not alcoholic under the same helper. The view `mocktail_version_recipes` lists exactly these recipes. For every recipe, membership equals `hasFullMocktailVersion(recipe)` in `packages/shared` computed from `fetch_recipe_detail` (`isMocktailEligible` and `buildMocktailVersion({ picks: {} }).fullyAlcoholFree`). A SQL check over the whole catalog finds no recipe where the two disagree.
- **AC-2 (mocktails only mode unchanged)**: In mocktails only mode or with the adult mocktails filter on (`shouldFilterMocktails`, spec 0063), none of the new behaviour appears: there is no search chip, drink ideas compute no mocktail matches (results are identical to today), and the party planner shows no mocktail switch. The spec 0072 AC-12 and spec 0089 AC-4 rule still wins: a drink that isn't mocktail safe shows `mocktail_hidden`, whatever its `as_mocktail`.

*Search*
- **AC-3 (chip)**: On search (web `apps/web/src/recipes/search-page-client.tsx`, mobile `apps/mobile/src/app/search.tsx`), a "Mocktail versions" chip shows in the filter row next to the status filter and "Only my gear". It starts off, lives in local state (not in the URL, like the status filter), and resets when you leave search. On, results are limited to `mocktail_version_recipes`. The query, sort, and gear filter still apply, and `hidden_by_gear` counts only within those results. The filter applies before limit and offset, on the trigram fallback page too.
- **AC-4 (chip and status filter)**: Turning the chip on resets the status filter to all (no status selected). Picking a status turns the chip off. The two are never on together.
- **AC-5 (chip availability)**: The chip renders only when `mocktail_version_available()` returned true. While that call is loading, has failed, or returned false, the chip is not rendered and its search parameter is never sent. AC-2 also hides it.
- **AC-6 (search result)**: With the chip on, every result card shows a "Mocktail version" badge and links to the mocktail version: web `/recipes/{slug}?mocktail=1`, mobile the recipe route with `mocktail=1`. With the chip off, cards are unchanged, even for recipes with a mocktail version.

*Drink ideas*
- **AC-7 (mocktail match)**: For a recipe in `mocktail_version_recipes`, `match_recipes_to_pantry` also scores a **mocktail match**. An alcoholic line counts as covered only when your pantry holds one of that line's top 3 non alcoholic substitutes by rank. These are the same swaps `fetch_recipe_detail` returns in `na_swaps`, so the recipe page can always select the swap that made the match. Owning the original spirit doesn't cover the line here, and neither does being a staple: an alcoholic staple line also needs a swap you own. Whether a swap equals another line's ingredient (0076 AC-9) doesn't change coverage or the missing list. A non alcoholic line counts as covered when it is in your pantry or is a staple, the same as today. The match qualifies only when every alcoholic line is covered and the missing lines (non alcoholic only) meet today's rule: `missing / total lines <= max_ratio`, or exactly 1 missing. `total lines` counts every line, as today.
- **AC-8 (one card per recipe)**: When both the original and the mocktail match qualify, the one with fewer missing lines wins, and a tie goes to the original. Each row returns `version` (`original` or `mocktail`), and its `missing_ratio`, `missing_ingredients`, and taste order term describe the winning version. A recipe never appears twice. The gear columns, ordering, paging, and `hidden_by_gear` work as today over the chosen rows.
- **AC-9 (drink idea card)**: A `mocktail` row shows the "Mocktail version" badge and links to the mocktail version (as AC-6), on the drink ideas page and the homepage drink ideas carousel, on both apps. Its missing list names only the missing non alcoholic lines.

*Recipe page*
- **AC-10 (owned swap picked first)**: With the 0076 switch on, each swapped line's default selection is the first `naSwaps` entry, in rank order, whose `substituteIngredientId` is in your pantry. With none owned, it is the first entry (as today). A pick you make yourself (0076 AC-5) always beats the default. While the pantry is loading, or with no pantry, defaults use rank order, and when the pantry arrives, only lines you haven't picked change. The batch panel, allergens, line actions, and `mocktail_toggled` counts follow the effective picks. An owned default is not a pick, so it never sends `mocktail_alternative_picked`.

*Party planner*
- **AC-11 (data)**: `party_plan_drinks.as_mocktail` is a `boolean not null default false`. The owner sets it through the existing update path and RLS. Changing it bumps the plan's `updated_at` through the existing touch trigger. `fetch_shared_party_plan` returns `as_mocktail` in each `drinks` item.
- **AC-12 (switch on the card)**: On the owner's plan screen (web `party-drink-card.tsx`, mobile `party-drink-card.tsx`), a "Serve as mocktail" switch shows on a drink card when its detail has loaded and either `hasFullMocktailVersion(detail)` is true or `as_mocktail` is already on (so it can always be turned off). It is not shown under AC-2. Flipping it saves `as_mocktail`. While the save is pending, the switch is disabled, and a failed save reverts it and shows the existing plan error message.
- **AC-13 (mocktail batch)**: For an `as_mocktail` drink whose version is still full, the planner uses `buildMocktailVersion({ ingredients: detail.ingredients, picks: {} }).lines` (rank 1 swaps, no stored picks) instead of `detail.ingredients` for its batch, the merged list, the garnish prep counts (spec 0092), and the send to the shopping list. So the list gets the swap ingredient ids and names. The card shows a "Mocktail version" label under the drink name. It counts in the even split like any drink.
- **AC-14 (lost version)**: An `as_mocktail` drink whose loaded detail no longer has a full mocktail version is in the new state `mocktail_lost`. The card says "This drink no longer has a full mocktail version" and, for the owner, offers "Serve the original", which sets `as_mocktail` false. Like `mocktail_hidden`, it is left out of the even split (`countsInSplit` in `partyPlan.ts` excludes it, so it takes no share), the merged list, and the send. The planner never silently serves the alcoholic version.
- **AC-15 (shared page)**: On the read only shared page (`/p/[token]`), a co-host sees the same "Mocktail version" label, the same mocktail batch and merged list (AC-13), and the `mocktail_lost` notice without the action. There is no switch. Their own mocktails mode and unit apply as in spec 0089.
- **AC-16 (add to party)**: On the recipe page with the 0076 switch on, "Add to party" adds the drink with `as_mocktail` true when `hasFullMocktailVersion` holds. When the version is only lower alcohol, it adds the original and says "Added as the original. This drink has no full mocktail version." When the drink is already in that plan, nothing changes, and the message says "Already in this plan. Switch it to mocktail on its card." With the switch off, behaviour is unchanged. On both apps, `AddToParty` reads the switch state and the loaded `detail` from `MocktailProvider` (web `apps/web/src/recipes/`, mobile already used in `apps/mobile/src/app/recipe/[id]/index.tsx`), so it must render inside that provider. The add hook returns an outcome of `added`, `added_original`, or `already_in_plan`, and the UI shows the matching message (`added` keeps today's message). The plan's drink limit error is unchanged.

*Cross cutting*
- **AC-17 (analytics)**: Through the existing PostHog clients and consent rules (as 0076 AC-15), the apps send `mocktail_version_filter_toggled` (`enabled`, `platform`) when the search chip is flipped. They send `party_drink_mocktail_toggled` (`recipe_id`, `enabled`, `source`: `card` or `add_to_party`, `platform`) when `as_mocktail` changes, including the "Serve the original" action as `card`. They send `drink_idea_opened` (`recipe_id`, `version`, `platform`) when a matched drink idea card is opened. Nothing else about the user is attached.
- **AC-18 (strings and accessibility)**: Every new string (chip label, the "Mocktail version" badge, which the party card label reuses, switch label, lost notice, "Serve the original", both add to party messages) exists in all 9 supported locales on both apps. The chip is a toggle button (web `aria-pressed`, mobile `accessibilityState.selected`, as `GearFilterChip`). The party switch is a real switch (web `role="switch"` with `aria-checked`, mobile `accessibilityRole="switch"`). The badge is real text, so screen readers read "Mocktail version" with the card.

## Decision

**Chosen option**: Option 1: One SQL view as the single definition, consumed by search, drink ideas, and the party planner, with the client twin `hasFullMocktailVersion` built on the 0076 functions.

`mocktail_version_recipes` (computed live, no stored flag) filters search and gates the mocktail branch of `match_recipes_to_pantry`. The party planner and the recipe page decide from `fetch_recipe_detail` data through `hasFullMocktailVersion`. A catalog wide SQL check keeps the view and the client twin in step.

**Implementation skills**: `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`) · `nextjs-app-router-patterns` (`wshobson/agents`, `.agents/skills/nextjs-app-router-patterns/`) · `react-native-best-practices` (`callstackincubator/agent-skills`, `.agents/skills/react-native-best-practices/`) · `vitest` (`antfu/skills`, `.agents/skills/vitest/`) · `posthog-instrumentation` (`posthog/posthog-for-claude`, `.agents/skills/posthog-instrumentation/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch** (one column, one view; everything else computed at read time):

| Object | Change | Detail |
|---|---|---|
| `party_plan_drinks` | new column | `as_mocktail boolean not null default false`. Safe to add with a default (0 live rows today, and the default is a constant). Covered by the existing owner RLS and table wide grants (spec 0089 narrowed grants on `party_plans` only) |
| `mocktail_version_recipes` | new view | `security_invoker = true`, `select` granted to `anon` and `authenticated` like `mocktail_safe_recipes`. Body: `recipes r` where `r.deleted_at is null`, `r.id not in (select id from mocktail_safe_recipes)`, `exists` an alcoholic line, and `not exists` an alcoholic line whose ingredient has no non alcoholic substitute (`ingredient_substitutes s join ingredients si on si.id = s.substitute_ingredient_id where s.ingredient_id = ri.ingredient_id and not public.is_alcoholic_category(si.category)`) |
| `ingredient_substitutes`, `ingredients`, `recipes` | unchanged | the view reads them; a seed review or reclassification moves recipes in or out automatically |

Relationships are unchanged: a plan has 0 to N drinks (1:N), and `as_mocktail` is per plan drink. No picks are stored anywhere.

**State transitions**: `PartyDrinkState` gains `mocktail_lost`. It is computed at read time, in this order: `loading` (detail undefined) → `unavailable` (detail null) → `mocktail_hidden` (mocktails only mode and not mocktail safe) → `mocktail_lost` (`as_mocktail` and not `hasFullMocktailVersion(detail)`) → `zero_servings` / `over_cap` / `ok` as today. `as_mocktail`: `false` ↔ `true` by the card switch, "Serve the original" (to false), or add to party (insert as true).

**API surface**:

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `mocktail_version_available()` (new RPC) | `rpc` | none | `boolean`: `exists (select 1 from mocktail_version_recipes)` | `anon`, `authenticated` (`stable`, `security invoker`, `set search_path = ''`) | none |
| `search_recipes` (changed: new trailing param, so `drop function` the 8 arg signature and `create` the 9 arg one, then reapply its grants) | `rpc` | existing params plus `mocktail_version_only boolean default false` | unchanged columns | unchanged | unchanged |
| `match_recipes_to_pantry` (changed return type, so `drop` and `create`, then reapply grants) | `rpc` | unchanged | existing columns plus `version text` (`'original'` or `'mocktail'`) | unchanged (`28000` with no session) | unchanged |
| `fetch_shared_party_plan` (`create or replace`, return type unchanged since `drinks` is jsonb) | `rpc` | `p_token` | each `drinks` item gains `'as_mocktail', d.as_mocktail` | unchanged | unchanged |
| `party_plan_drinks` update / insert | PostgREST | `as_mocktail` | | owner RLS | existing |
| `searchRecipes` (`packages/shared/src/recipes.ts`) | function | `mocktailVersionOnly?: boolean`, sent only when true | unchanged | caller | throws, as today |
| `fetchMocktailVersionAvailable(client)` (new, `packages/shared/src/mocktailVersion.ts` or a new `mocktailVersionSearch.ts`) | function | none | `boolean` | caller | throws the RPC error |
| `fetchDrinkIdeaMatches` (`packages/shared/src/drinkIdeas.ts`) | function | unchanged | `DrinkIdeaMatch.version: "original" \| "mocktail"` (missing or unknown reads as `"original"`) | caller | unchanged |
| `hasFullMocktailVersion(recipe)` (new, `mocktailVersion.ts`) | pure | `Pick<RecipeDetail, "mocktailSafe" \| "ingredients">` | `isMocktailEligible(recipe) && buildMocktailVersion({ ingredients, picks: {} }).fullyAlcoholFree` | none | none |
| `defaultMocktailPicks(ingredients, ownedIngredientIds)` (new, `mocktailVersion.ts`) | pure | lines, `ReadonlySet<string>` | `MocktailPicks`: for each alcoholic line with usable swaps, `lineKey` → the first usable swap id that is owned. Lines with none owned are omitted (so `buildMocktailVersion` falls back to the first) | none | none |
| `addPartyPlanDrink(client, planId, recipeId, options?: { asMocktail?: boolean })` | function | adds `as_mocktail` to the upsert (still `ignoreDuplicates`) | `boolean` inserted or not (unchanged meaning) | owner | throws, as today |
| `updatePartyPlanDrink` | function | `PartyPlanDrinkPatch.asMocktail?: boolean` | void | owner | throws |
| `PartyPlanDrinkRow`, `SharedPartyPlan` drinks | types | | gain `asMocktail: boolean` (missing reads as `false`) | | |
| `planDrinkBatches` (`packages/shared/src/partyPlan.ts`) | pure | `PartyPlanDrinkInput.asMocktail` | `PlannedDrink` gains `asMocktail` and `lines: readonly RecipeIngredientDetail[] \| null` (the effective lines: mocktail lines per AC-13, else `detail.ingredients`, null when not counting). `partSizeFor` / `hasPartIngredient`, `computeBatch` (which also produces the spec 0092 garnish counts), and `mergePartyList`'s `ingredientById` read `lines`, never `detail.ingredients`; `toSendItems` takes merged lines and needs no change. `countsInSplit` excludes `mocktail_lost` | none | none |

**SQL shape for `match_recipes_to_pantry`** (for `/develop`): keep every existing CTE. Add `mocktail_missing`, computed only when `not mocktails_only`, over `recipe_ingredients` of recipes in `mocktail_version_recipes`, grouped by recipe:
- `uncovered_alcoholic`: lines (staples included) where `public.is_alcoholic_category(i.category)` and none of the line's top 3 non alcoholic substitutes is in the caller's pantry. Build the top 3 with a lateral subquery that mirrors `fetch_recipe_detail`'s `na_swaps` (`ingredient_substitutes s join ingredients si`, `where s.ingredient_id = ri.ingredient_id and not public.is_alcoholic_category(si.category) order by s.rank limit 3`), then test `exists` against `pantry_items p where p.user_id = auth.uid()`.
- `mock_missing_count`, `mock_missing_ingredients`: non alcoholic, non staple lines with no pantry row, built the same way as `recipe_missing`.

In `scored`, compute `orig_ok` (today's condition) and `mock_ok` (`uncovered_alcoholic = 0` and the same ratio or exactly one rule over `mock_missing_count`). Keep a row when either holds. `version` is `'original'` when `orig_ok and (not mock_ok or rm.missing_count <= mm.mock_missing_count)`, else `'mocktail'`. `missing_ratio`, `missing_ingredients`, and `taste_missing_count` take the chosen version's values. The existing `rt2.non_staple_count > 0`, the mocktails filter, and the gear logic stay as they are.

**SQL shape for `search_recipes`**: the repo file `20261214150000_strainer_muddler_gear_search.sql` is broken (1 byte). The live function already includes the strainer and muddler change. Rebuild the new version from the live definition (`pg_get_functiondef`), not from the last good repo file. The function unions its match CTEs into `combined` and applies the mocktails only filter once, in the `labelled` CTE's `where` clause. Add `and (not mocktail_version_only or c.id in (select mv.id from public.mocktail_version_recipes mv))` there, using the alias the live body uses. `hidden_by_gear` is computed after that filter, so it already counts only within the chip's results.

**Client wiring**:
- Web search: the chip sits next to `GearFilterChip` (`search-page-client.tsx`, around line 281) and is hidden when `mocktailsOnly` is true. Hook `useMocktailVersionAvailable` (query key `["mocktailVersionAvailable"]`, `staleTime` 1 hour). The search query key gains `mocktailVersionOnly`. `RecipeCard` gains an optional `mocktailVersion` prop that adds the badge and appends `?mocktail=1` to its `href`. Mobile mirrors this in `search.tsx` and `use-recipe-search.ts`.
- Drink ideas: pass `mocktailVersion={match.version === "mocktail"}` to `RecipeCard` in `drink-ideas-page-client.tsx` and both carousels, and use its `onOpen` for `drink_idea_opened`.
- Recipe page: `MocktailProvider` on both apps holds only explicit picks. The effective picks are `{ ...defaultMocktailPicks(ingredients, pantryIds), ...explicitPicks }`, with `pantryIds` from the existing `usePantry()`.
- Party: the card switch and "Serve the original" use the existing `updatePartyPlanDrink` mutation in `use-party-plans.ts`, which invalidates the plan query as today. The touch trigger fires on any update, so `updated_at` follows. `add-to-party.tsx` on both apps reads the switch state and `detail` from `MocktailProvider` to pass `asMocktail` and pick the outcome message (AC-16).

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Any surface | Recipe has a full mocktail version | SQL: `mocktail_version_recipes`; client: `hasFullMocktailVersion(detail)` from `fetch_recipe_detail` (`mocktailSafe`, `ingredients[].category`, `naSwaps`) |
| Any surface | Mocktails only mode | `useMocktailsQuery()` / `useMocktailsOnly()` (spec 0063), applying `shouldFilterMocktails` |
| Search chip | Shown or not | `mocktail_version_available()` result plus mode (AC-2, AC-5) |
| Search chip | On or off | local React state on the search screen |
| Search results | Filtered set | `search_recipes(mocktail_version_only := true)` |
| Search / drink idea card | Badge and `?mocktail=1` link | chip state (search); `DrinkIdeaMatch.version` (drink ideas) |
| Drink idea match | Owned swap covers a line | `pantry_items` (caller) joined to `ingredient_substitutes` and the substitute's category |
| Drink idea match | Version, missing list, ratio | `match_recipes_to_pantry.version`, `missing_ingredients`, `missing_ratio` |
| Recipe page | Default pick per line | `defaultMocktailPicks(detail.ingredients, pantryIds)`; `pantryIds` from `usePantry()` |
| Recipe page | Effective pick | explicit pick (page state) over the default |
| Party card | Switch visible | `hasFullMocktailVersion(detail) or drink.asMocktail`, mode off, owner view |
| Party card | Mocktail on | `party_plan_drinks.as_mocktail` (owner fetch) or the shared `drinks[].as_mocktail` |
| Party batch, merged list, send, garnish counts | Ingredient lines | `PlannedDrink.lines` = `buildMocktailVersion({ picks: {} }).lines` when on and full, else `detail.ingredients` |
| Party card | Drink state | `planDrinkBatches` order in *State transitions* |
| Add to party | `asMocktail` sent | recipe page switch state and `hasFullMocktailVersion(detail)` |
| Add to party | "Already in this plan" message | `addPartyPlanDrink` returned false (`ignoreDuplicates`, nothing inserted) |
| Analytics | `platform` | the app (`web`, `mobile`) |
| Analytics | `source` | the call site (card switch or "Serve the original" = `card`; recipe page = `add_to_party`) |

**Key invariants**:
- "Mocktail version" on any surface means fully alcohol free: every alcoholic line swapped. The SQL view and `hasFullMocktailVersion` agree for every recipe (checked in SQL, AC-1).
- An alcoholic ingredient never reaches a party list as part of a mocktail drink. If the version stops being full, the drink drops out of the totals (`mocktail_lost`).
- Mocktails only mode never sees a mocktail version, a mocktail match, or the chip.
- Drink ideas never show a recipe twice.
- No picks are stored. The party planner always uses rank 1 swaps, so owner and co-host totals agree.

**Security model**:
- The view and `mocktail_version_available` expose only public catalog data, under the existing catalog grants. `security_invoker` keeps RLS on the base tables in force.
- `match_recipes_to_pantry` keeps its `auth.uid()` guard, and reads only the caller's pantry, as today.
- `as_mocktail` is written only by the plan owner, through the existing `party_plan_drinks` RLS. `fetch_shared_party_plan` (security definer) adds one non sensitive field to data it already exposes to link holders.
- No personal data beyond what is already stored, so no compliance scope applies. Analytics carry no identifiers beyond PostHog's own distinct id.

**Configuration required**: none.

**Critical test scenarios**:
- Definition: a Negroni whose three alcoholic lines each have a non alcoholic swap is in the view. A Manhattan whose bitters has none is not. The catalog wide SQL check comparing the view with the `fetch_recipe_detail` derived rule returns no rows, verifies **AC-1**.
- Mode: an under age session sees no chip, gets identical drink ideas to before, and sees no party switch, verifies **AC-2**.
- Search: chip on with query "negroni" returns only recipes in the view, each badged, linking with `?mocktail=1`. Picking "Alcoholic" turns the chip off, verifies **AC-3**, **AC-4**, **AC-6**.
- Empty: with the view empty, the chip doesn't render, and no request carries `mocktail_version_only`, verifies **AC-5**.
- Drink ideas: a pantry with Non alcoholic gin, Non alcoholic sweet vermouth, and Non alcoholic bitter aperitif (no gin) returns the Negroni with `version = 'mocktail'` and an empty missing list. Adding gin, vermouth, and Campari (originals) flips it to `original` (tie goes to the original), verifies **AC-7**, **AC-8**, **AC-9**.
- Drink ideas, no flood: owning lime juice and syrup but no non alcoholic swaps never yields a mocktail match missing "Non alcoholic gin", verifies **AC-7**.
- Drink ideas, edges: owning only a rank 4 non alcoholic swap (set through the admin swap editor) doesn't cover the line, and an alcoholic staple line with no owned swap blocks the mocktail match, verifies **AC-7**.
- Owned pick: with Non alcoholic gin owned and ranked second, the mocktail version selects it by default. Picking the rank 1 swap sticks after the pantry refetches, verifies **AC-10**.
- Party: switching a Negroni to mocktail changes the batch and merged list to the swap ingredients, and sending puts Non alcoholic gin on the shopping list, verifies **AC-11**, **AC-12**, **AC-13**.
- Lost: deleting the Negroni's gin swaps makes the drink `mocktail_lost`, excluded from the split (the other drinks' shares grow) and the list. "Serve the original" restores it, verifies **AC-14**.
- Shared: a co-host sees the label and the same merged list totals as the owner in the same unit, verifies **AC-15**.
- Add to party: switch on adds as mocktail. A lower alcohol only recipe adds as original with the message. A drink already in the plan stays unchanged with the message, verifies **AC-16**.
- Analytics: each of the three events fires once per action with only the listed properties, and none fires with analytics disabled, verifies **AC-17**.
- Accessibility: the chip reports pressed state, the party switch reports on and off, and every string resolves in all 9 locales, verifies **AC-18**.

## Build plan

Tracer Bullet: the first slice runs the shared definition from the database view to a working search chip on web, then later slices thicken it surface by surface.

0. **Prerequisite**: restore `supabase/migrations/20261214150000_strainer_muddler_gear_search.sql` from the live `search_recipes` definition (and anything else that migration changed, checked against spec 0094), so the repo matches the database before this feature redefines the function.
1. **Slice 1, migration (manual stop)**: `supabase/migrations/<timestamp>_mocktail_version_beyond_recipe.sql` in one `begin; ... commit;`: the view with grants, `mocktail_version_available`, `search_recipes` dropped and recreated from the live body with `mocktail_version_only`, `match_recipes_to_pantry` dropped and recreated with the mocktail branch and `version`, `party_plan_drinks.as_mocktail`, and `fetch_shared_party_plan` with `as_mocktail`, all grants reapplied. Add a matching `supabase/rollbacks/` file and `supabase/tests/mocktail_version_beyond_recipe_check.sql` (view vs client rule mismatch query, no recipe returned twice by the matcher, no mocktail version in mocktails only results). You run it in the SQL editor, then regenerate `database.types.ts`, satisfies **AC-1**, **AC-7**, **AC-8**, **AC-11**.
2. **Slice 1, shared**: `hasFullMocktailVersion`, `defaultMocktailPicks`, `fetchMocktailVersionAvailable`, `searchRecipes` `mocktailVersionOnly`, `DrinkIdeaMatch.version`, the party types and `planDrinkBatches` with `lines` and `mocktail_lost`, and `addPartyPlanDrink` / `updatePartyPlanDrink` with `asMocktail`. Unit tests beside each, satisfies **AC-1**, **AC-10**, **AC-13**, **AC-14**.
3. **Slice 1, web search thread**: the availability hook, the chip next to "Only my gear", status reset rules, the query key, and the `RecipeCard` `mocktailVersion` badge and link. English strings first. This proves view → RPC → shared → UI end to end, satisfies **AC-2**, **AC-3**, **AC-4**, **AC-5**, **AC-6**.
4. **Web drink ideas and recipe page**: the badge and link on the drink ideas page and the homepage carousel; effective picks with owned defaults in `MocktailProvider`, satisfies **AC-9**, **AC-10**.
5. **Web party planner**: card switch, label, mocktail batch and merged list, `mocktail_lost` notice and action, the shared page label and notice, and add to party with both messages, satisfies **AC-12**, **AC-13**, **AC-14**, **AC-15**, **AC-16**.
6. **Mobile parity**: search chip and cards (`search.tsx`, `use-recipe-search.ts`), drink ideas screen and carousel, recipe screen picks, party card, and add to party, satisfies **AC-3** to **AC-6**, **AC-9**, **AC-10**, **AC-12** to **AC-14**, **AC-16**.
7. **Finish**: the three analytics events on both apps, every string in all 9 locales on both apps, accessibility states, a mocktails only mode pass on all three surfaces, and run the SQL check file live, satisfies **AC-2**, **AC-17**, **AC-18**.

## Migration plan

**Strategy**: no staged migration needed. The changes are additive for running clients: the new `search_recipes` param has a default, the new `match_recipes_to_pantry` column is ignored by old clients, and the new column has a constant default.
**Phases**:
1. Restore the broken repo migration file (step 0). This is a repo only change.
2. Run the feature migration in the SQL editor. The apps keep working unchanged.
3. Ship web, then mobile, in any order.
**Rollback**: run the rollback file. It restores the previous `search_recipes` and `match_recipes_to_pantry` bodies (from the live definitions captured in step 0 and the 20261204140000 file), drops the view, the RPC, and the column, and restores `fetch_shared_party_plan`. Clients that already shipped degrade to the original behaviour: the chip hides when its RPC is missing, and `version` reads as `original`.
**Risks**: rebuilding `search_recipes` from a stale repo copy would silently undo the strainer and muddler change, which is why step 0 comes first. `drop function` briefly removes the function inside the transaction only.

## Consequences

**Positive**:
- One definition (a view plus its client twin) drives every surface, so search, drink ideas, the planner, and the recipe page can't disagree about what a mocktail version is.
- No stored flags or triggers, so reviewing the 0076 seed lights up all three surfaces automatically.
- Drink ideas start rewarding people who buy non alcoholic spirits, without flooding the list with near misses.

**Negative / tradeoffs**:
- Until you review and apply the 0076 seed (583 proposals, none reviewed; live data has swaps for 9 ingredients), the chip stays hidden and the other surfaces find almost nothing. The scope's "done when" can't be checked by code alone.
- `match_recipes_to_pantry` gets a second scoring branch with a per line `exists` over substitutes and pantry. That is fine at 683 recipes, but it is more SQL to keep in step: the 0070 unlock ranking and the taste recommendations do not count owned swaps, so "One more ingredient" won't suggest a non alcoholic swap.
- The planner uses rank 1 swaps even when the host owns a different swap, so its shopping list can ask for something the host could replace.
- `PlannedDrink.lines` changes every reader of the planner's ingredients. A missed reader would batch the alcoholic lines for a mocktail drink, which the tests must cover.
- Rule duplication grows: the alcohol and swap rule now lives in the view, `fetch_recipe_detail`, `match_recipes_to_pantry`, and `mocktailVersion.ts`, held together by the SQL check.

**Neutral**:
- The recipe page's default pick changes for everyone with a pantry (a small change to 0076 AC-3). Picks are still never stored or put in the URL.
- No SEO impact. Search and drink ideas are not indexed pages, and `?mocktail=1` keeps its 0076 canonical rules.

## Follow-up

- [ ] Finish reviewing `ingredient-substitutes-proposals.json` and apply the 0076 seed. Every surface here depends on it.
- [ ] Spec 0094 (strainer and muddler gear): its migration file in the repo is 1 byte. Step 0 restores it, but check why it was committed that way.
- [ ] Scope candidates kept out: owned swaps in "One more ingredient" (spec 0070) and taste recommendations; a mocktail chip in the in plan recipe search; split regular and mocktail servings of one drink in a party plan; stored host picks for party drinks.
- [ ] Spec 0076 AC-3 now has a pantry aware default (AC-10 here). Note it on 0076 when this ships.
