# 0097. Mocktail version beyond the recipe page: rationale

## Context

Spec 0076 built the mocktail version on the recipe page only: one pure function (`buildMocktailVersion`) turns a recipe's lines plus reviewed non alcoholic swaps (ranks 6 to 8 in `ingredient_substitutes`) into a version that is either fully alcohol free or "lower alcohol". It explicitly left search, drink ideas, and the party planner untouched (0076 Neutral and Follow-up), and scope feature 126 asks for exactly those three.

The forces:
- **Honesty about alcohol.** 0076 never calls a version with an alcoholic line a mocktail, and never reaches mocktail versions in mocktails only mode (0076 AC-12, spec 0063). Any new surface that drifts from that rule would show alcohol to the wrong people or mislabel drinks.
- **Three surfaces, two data paths.** Search and drink ideas are paged SQL functions (`search_recipes`, `match_recipes_to_pantry`). Filtering must happen in SQL before limit and offset, so the client function alone can't decide membership. The party planner and recipe page already load `fetch_recipe_detail`, where the client function applies.
- **Coverage is tiny today.** The 0076 seed review is pending (583 proposals, 0 reviewed). Live data has 12 non alcoholic swap rows over 9 ingredients. Whatever ships must degrade gracefully and pick up the seed automatically.
- **Shared plans.** Spec 0089 lets a co-host read a plan. The co-host's pantry and the owner's differ, so anything pantry dependent would make their totals disagree.
- **A broken repo migration.** `20261214150000_strainer_muddler_gear_search.sql` is committed as 1 byte, while the live `search_recipes` contains its change. Redefining `search_recipes` from the repo history would undo it.

Workspace: repo wide (`supabase`, `packages/shared`, `apps/web`, `apps/mobile`), Tracer Bullet build approach.

## Options considered

### Option 1: A live SQL view plus the client twin (chosen)

`mocktail_version_recipes` encodes the full mocktail rule in SQL. Search filters on it, and the matcher's mocktail branch only considers its recipes. The planner and recipe page use `hasFullMocktailVersion`, built from the existing 0076 functions. A SQL check compares the two across the catalog.

**Pros**: always current as swaps are reviewed; no triggers; one place in SQL, one in TypeScript, checked against each other.
**Cons**: the rule exists twice (SQL and TS) and relies on the check to stay in step; the view is evaluated on every filtered query.

### Option 2: A stored `recipes.has_mocktail_version` flag kept by triggers

Triggers on `ingredient_substitutes`, `ingredients` (category changes), and `recipe_ingredients` recompute the flag for affected recipes.

**Pros**: the cheapest filter at query time; one column every function can read.
**Cons**: three triggers to get right, including bulk seed applies and reclassification; a missed path leaves a stale flag that mislabels alcohol; no measured performance need at 683 recipes.

### Option 3: Decide on the client only

Search and drink ideas fetch candidates as today, then the client loads recipe detail and filters with `hasFullMocktailVersion`.

**Pros**: a single rule, in TypeScript only.
**Cons**: breaks paging (filtering after limit and offset gives short or empty pages); one detail fetch per result; drink idea matching needs the pantry joined to substitutes, which belongs in SQL.

## Rationale

Option 1 fits the forces. Paging forces the filter into SQL, which rules out Option 3. Honesty about alcohol argues against a stored flag that can go stale (Option 2): a view can't drift from the swap data, and the catalog wide check catches drift between SQL and TypeScript before it ships. Because the view is live, the pending 0076 seed review lights up every surface with no extra step.

Decisions made in the design conversation, each with the runner up:
- **Fully alcohol free only** counts as a mocktail version everywhere (runner up: any eligible recipe with a "lower alcohol" tag), which keeps 0076 AC-7's wording true on every surface.
- **The chip covers swap based versions only** (runner up: also the drinks that are already mocktail safe). The status filter already covers those, so the chip resets status instead of combining with it.
- **Mocktails only mode unchanged** (runner up: open full versions to the mode). Reversing 0076 AC-12 would put cocktail names and images in front of under age users.
- **Drink ideas: a separate mocktail match, one card, closer wins, ties to the original, only non alcoholic lines may be missing** (runners up: swaps as cover in normal matching; two cards; letting missing swaps count). Mixed real plus non alcoholic matches have no honest label, and allowing missing swaps would flood the list with "missing Non alcoholic gin".
- **Owned swap first on the recipe page, for everyone with a pantry** (runner up: picks in the drink ideas link only). 0076 kept picks out of the URL, and the same recipe should open the same way from anywhere.
- **Party: a per drink boolean, rank 1 swaps, nothing stored** (runners up: split servings; stored host picks). This keeps owner and co-host totals identical and leaves the split maths untouched.
- **Lost version drops out of the totals** (runner up: quietly fall back to the original). A host planning for sober guests must never be handed alcohol silently.
- **Hide the chip while the view is empty** (runner up: block the build on the seed). The code and the data review stay independent.

Settled while writing (no engineer input needed):
- `mocktail_version_available()` as its own tiny RPC, cached for an hour (runner up: a one row search call per visit), so the chip decision is cheap and cannot be confused with a search result.
- `PlannedDrink.lines` as the single source of a planned drink's ingredients (runner up: branching on `asMocktail` in each reader), so a reader can't accidentally batch the alcoholic lines.
- The `mocktail_lost` state check comes after `mocktail_hidden`, so the 0063 rule keeps priority.
- "Add to party" with a lower alcohol version adds the original with a message (runner up: refuse), because the host asked to add the drink.
