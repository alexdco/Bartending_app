# 0111. Ingredient swaps for home users: rationale

## Context

Spec 0065 built a reviewed swap table (`ingredient_substitutes`) for bartenders. Its swaps show in Quick Build's 86'd banner and the Service menu hint. Spec 0076 reused the table for non alcoholic swaps in mocktail mode, and spec 0087 added an admin editor. Home users, the larger audience, see none of it: a recipe page tells you what you lack ("Add to pantry") but not what you could use instead, and drink ideas list missing ingredients with no hint that you own a fine replacement.

Two read paths already carry what home users need. `fetch_recipe_detail` feeds the recipe page on both apps, is server rendered on web, and already ships `na_swaps` for alcoholic lines. `match_recipes_to_pantry` feeds every drink ideas list (the drink ideas page, both homepage carousels, the web pantry page, the mobile drink ideas section). It already knows the caller's pantry and builds each drink's missing list. It is also one of the most replaced functions in the repo: gear, mocktail versions, taste ordering, and mocktails only mode have all layered onto it, and feature 123 plans to share its missing ingredient logic with the unlock ranking.

The data is the real constraint. As of 2026-12-29, 6 of 1,091 ingredients have `substitutes_reviewed_at` set and the table holds 12 rows. Any home surface built on it shows almost nothing until more ingredients are reviewed. The review is human work through the existing propose, review, and apply scripts, and the spec 0076 mocktail seed is already waiting on that review.

This is an enhancement across both apps (`apps/web`, `apps/mobile`) and `packages/shared`, with SQL in `supabase/migrations`. It needs no new tool.

## Options considered

### Option 1: Extend the two existing read paths, labels only

Add a per line `swaps` array to `fetch_recipe_detail` and an optional `owned_swap` to each missing ingredient in `match_recipes_to_pantry`. Decide display on the client with one shared pure function. Drink ideas only gain a label, and matching is untouched.

**Pros**:
- No extra request, loading state, or cache. Swaps arrive with data the screens already fetch, server rendered on web.
- Matching and ordering cannot change, which keeps feature 123's parity goal safe.
- The owned swap is computed where the pantry is already read, under the same caller scoping and mocktails only visibility rule.

**Cons**:
- Both functions must be replaced from their latest bodies, and these are the riskiest functions in the repo to replace.
- Every recipe payload grows slightly, even for users who never look at swaps.
- A drink you could make with a swap still ranks as missing an ingredient.

### Option 2: A separate swaps RPC plus a client side join

A new `fetch_recipe_swaps(recipe_id, locale)` for the recipe page. For drink ideas, fetch the swaps for the visible missing ids and join them to the pantry query on the client.

**Pros**:
- Leaves both large functions untouched.
- The recipe payload is unchanged for everyone else.

**Cons**:
- Adds a request, a loading state, and offline handling to the recipe page, plus a request per drink ideas page.
- The owned swap and mocktail rules get rebuilt on the client in both apps, a second copy of logic the SQL already has.
- Labels pop in after the cards render.

### Option 3: Swap aware matching

Count a missing ingredient as matched when you own one of its reviewed swaps, so more drinks qualify and rank higher.

**Pros**:
- It answers "what can I make tonight" more generously, which is the real goal of drink ideas.

**Cons**:
- It changes ranking, missing ratios, gear filtering counts, and the unlock ranking parity that feature 123 is meant to protect.
- With 6 reviewed ingredients it would change little now, while carrying the full risk.
- It needs a design for how a "made with a swap" match reads and links, which is a larger decision.

## Rationale

The data gap decides most of this. With the table nearly empty, the value of the feature comes from the seed run, not the screens. The screens should therefore be the cheapest, lowest risk way to put reviewed swaps in front of home users. Option 1 does that by riding on payloads already loaded and cached, with no new request and no new client state beyond a derived display mode. That is also why the build plan ends with the top 100 seed, sequenced after the pending 0076 review so no ingredient is reviewed twice.

Option 3 is the more ambitious product, but it would move the most fragile query in the repo for a benefit the data can't deliver yet, and it would collide with feature 123's shared matching CTE. Keeping matching identical, and proving it with a before and after parity check, makes Option 1 safe to ship and leaves swap aware matching as a clean follow up once there is data and the CTE exists.

Option 2's one real advantage, not touching the big functions, is outweighed by duplicating the owned and mocktail rules in two clients and adding loading states. The function replacement risk in Option 1 is real but procedural: build from the latest migration body and diff before running. The spec names both source files.

Smaller calls made in the spec:
- **`pickHomeSwaps` as a new function beside `pickSubstitutes`**, sharing `addedAllergens` and `isAlcoholicCategory`, rather than reusing `pickSubstitutes` with an empty stock list. Its inputs (a pantry, not a stock list) and ordering (owned first) differ, and forcing them through the bar shaped function would muddy both. Runner up: generalizing `pickSubstitutes`.
- **Up to 5 swaps per line in the payload, 3 shown**, so an owned swap ranked 4 or 5 can still be promoted. Runner up: 3 in the payload, which would hide owned lower ranked swaps.
- **Hidden in print**, because the print view is the recipe as written. Runner up: printing the open blocks.
- **`recipe-card` takes `MissingIngredient` items** instead of names, so the label is formatted in one place per app. Runner up: having each caller prebuild label strings, which repeats the cap logic five times.
- **Counts only in analytics**, with no recipe id on `home_swaps_shown`, matching spec 0065's minimal event. Runner up: adding `recipe_id` for per recipe coverage, easy to add later.
