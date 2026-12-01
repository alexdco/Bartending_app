# 0076. Make it a mocktail: rationale

Decision record for [index.md](index.md). `/develop` builds from `index.md` and can skip this file.

## Context

Scope feature 98 (N-06) asks for a non alcoholic version of any alcoholic recipe: swap each spirit and liqueur for a non alcoholic substitute where one exists, and say plainly where there is no good swap. It builds on spec 0065 (ingredient substitution suggestions), spec 0063 (mocktails only mode), and spec 0066 (the shared alcohol rule).

The live catalog on 2026-12-01 shaped this design more than the code did:

| Fact | Value |
|---|---|
| Ingredients counted as alcoholic (spirit, liqueur, wine_beer, or null) | 334 (85 spirits, 125 liqueurs, 18 wine and beer, the rest unclassified) |
| Alcoholic ingredients with any swap row | 0 |
| Swap rows in the whole catalog | 9 |
| Non alcoholic spirit style ingredients ("zero proof gin" and the like) | 0 |
| Recipes that are alcoholic or optional | 543 |
| Unclassified ingredients used in alcoholic recipes | 113, across 43 recipes (a mix of real spirits like Dry Gin and Bénédictine and herbs like mint and basil) |

So the feature is mostly a data problem. Without non alcoholic target ingredients, a "swap" for gin can only be something like tonic or tea, which isn't a mocktail version of a gin drink. Without classification, the fail closed alcohol rule would print "still contains alcohol: Fresh Basil". And spec 0065's `substitutes_reviewed_at` meant "reviewed for bar swaps", not "reviewed for non alcoholic swaps", so reusing it naively would claim "no good swap" for ingredients nobody ever checked.

Two existing promises constrain the result. Spec 0063 promises an under age visitor never sees an alcoholic recipe's content, enforced in the database. Specs 0063 and 0066 define alcohol strictly and fail closed (null counts as alcoholic). Today swaps reach the app only inside `fetch_bar_service_data`, for bar members and only for 86'd items, so the public recipe page has no way to get them.

Not deciding leaves feature 98 blocked, and leaves the next features (97 drink strength) without a defined "lower alcohol version" to estimate.

## Options considered

### Option 1: Reviewed non alcoholic swaps in the existing table, delivered in `fetch_recipe_detail`, computed on the client

Seed 12 generic non alcoholic ingredients, let the spec 0065 Haiku seed and review pipeline add up to 3 non alcoholic swaps per alcoholic ingredient (rank cap raised to 8), have `fetch_recipe_detail` return them per alcoholic line, and build the mocktail version with one pure shared function.

**Pros**:
- No new table, endpoint, or query key. Reuses the review, translation, allergen, and ratio phrase work from 0065.
- Eligibility is known on first paint, works for guests, and renders on the server on web.
- Free per view and reviewed by a human, so claims stay honest.

**Cons**:
- Coverage waits on your review work; little is eligible until the seed runs.
- The detail payload grows for every recipe view.
- Generic ingredients are vague, and their allergens are unknown.

### Option 2: Swap only to existing non alcoholic ingredients

No new ingredients. Haiku maps spirits and liqueurs to what the catalog already has: juices, syrups, tea, tonic, verjus.

**Pros**:
- No new catalog rows and nothing new to translate or add to search.
- Liqueurs often have a decent existing swap (orange liqueur to orange syrup, for example).

**Cons**:
- Base spirits mostly have no honest swap, so most recipes would read "Lower alcohol version" with the main spirit left in, which defeats the feature.
- Encourages weak swaps that change the drink's character more than a non alcoholic spirit would.

### Option 3: Haiku writes a mocktail version live, per recipe

When the user flips the switch, a quota checked Edge Function asks Haiku for a non alcoholic version of the recipe.

**Pros**:
- Covers every recipe on day one, including rewritten instructions.
- No catalog seeding or review work.

**Cons**:
- Costs money per use and needs a network connection, so it fails offline and while the quota is spent.
- Unreviewed: a model can call something alcohol free that isn't, which breaks the strict alcohol promise of 0063 and 0066.
- Results differ between views, can't be shared by link reliably, and would need their own cache.

### Option 4: A separate mocktail swap table and RPC

A new `ingredient_mocktail_swaps` table with its own ranks, notes, and translations, fetched by `fetch_mocktail_swaps(recipe_id, locale)`.

**Pros**:
- Clean separation from the bar swaps, with no shared rank order or cap.
- The recipe detail payload stays unchanged.

**Cons**:
- Duplicates the 0065 table, constraints, translation path, and scripts.
- A second round trip before the switch can appear, plus a new query key and cache.
- Two sources of swap truth that can disagree.

## Rationale

Option 1 wins because the hard part of this feature is honest data, not code, and spec 0065 already built the honest data pipeline: Haiku proposes, you review, an apply script enforces the rules. Adding 12 generic non alcoholic ingredients is what makes base spirit swaps possible at all (the reason Option 2 falls short), and keeping them as plain `other` rows means pantry, shopping list, translations, and the alcohol rule all work with no new category. Option 3's coverage is tempting, but an unreviewed model claiming a drink is alcohol free contradicts the strict, fail closed promise specs 0063 and 0066 make, and it adds per view cost and an offline failure. Option 4 buys separation that one shared rank order (raised to 8) gives almost for free.

Delivering swaps inside `fetch_recipe_detail` follows from the eligibility rule you chose (show the switch only when a swap exists): the page has to know on first paint, and a second request would either flash the switch in or delay the page. The payload cost is small (at most 3 short objects per alcoholic line). Computing the version on the client with one pure function keeps one source of truth for the list, batch panel, allergen section, and analytics counts, as `pickSubstitutes` does for 0065.

The honesty details carry the most weight. Classifying the 113 unclassified ingredients first stops false "still contains alcohol" warnings on herbs. Resetting the review date on alcoholic ingredients with no swaps stops false "no good swap" claims. Counting bitters like any other line keeps "mocktail" meaning zero alcoholic ingredients, which is what someone avoiding alcohol entirely needs. Keeping mocktails only mode untouched protects 0063's promise that the original recipe is never shown to an under age visitor.

**Decisions made during writing** (pick, why, runner up):
- **New ingredient allergens set to null**: generic products vary by brand, so "check allergens" is the honest label. Runner up: an empty list (cleaner, but a false "no allergens" claim).
- **Filter alcoholic substitutes in SQL and again on the client**: the payload stays small and a stale client still fails closed. Runner up: client only filtering (simpler RPC, larger payload).
- **Picks held in page state, not the URL**: a shared link carries only the on state, so links stay short and stable. Runner up: encoding picks in the URL (exact sharing, but long and fragile URLs).
- **Analytics only on user action, not on load with the param**: avoids counting shared link opens as toggles. Runner up: also sending a "viewed" event (more data, noisier).
- **Export the 0065 ratio step helper instead of copying it**: one definition of the steps. Runner up: a local copy (no change to 0065's file, but two definitions drift).
