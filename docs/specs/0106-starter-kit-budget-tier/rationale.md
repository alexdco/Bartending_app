# 0106. Starter kit budget tier: rationale

The decision record behind [index.md](index.md). `/develop` builds from `index.md` and skips this file.

## Context

Spec 0077 built a personal starter kit: a greedy pick (at each step, the bottle that finishes the most drinks) over the bar catalog, run by the pure `buildStarterKit` in `packages/shared`, shown on web and mobile. Spec 0095 reuses the same function, with no pantry, for the public `/best-starter-bottles` page. Spec 0077 listed "No budget yet: a kit may lead with an expensive bottle" as a known gap and deferred a budget tier until price data existed. Scope feature 145 picks that up: every starter kit ingredient should have a reviewed price tier, and a user should be able to ask for a kit within a budget.

No ingredient carries any price data today. The bar kit can pick from 472 candidate ingredients (alcoholic, non staple, in at least one live recipe) and the mocktail kit from 64, mostly groceries such as sugar, milk, and juices. The app ships in nine locales, so a dollar price means little to many users, and real prices vary by country, store, and brand. The catalog names generic ingredients ("Gin", "Campari"), not specific products.

The project already has a proven way to add a judged value per catalog row: a propose script asks Claude Haiku for a draft with a reason and a "needs a check" flag, you review a JSON file, and an apply script writes it in one all or nothing call (specs 0043, 0078, 0096). The admin ingredient list already edits ABV and allergens inline.

Two existing promises constrain any change. Every kit size must be a prefix of the same 12 row result (spec 0077 AC-9), and the public page must stay a stable, statically built list (spec 0095). Without a decision here, the kit keeps leading with whatever bottle unlocks the most drinks, whatever it costs, which is exactly what a beginner on a budget does not need.

## Options considered

### Option 1: A per bottle tier cap inside the shared greedy pick

Store a coarse tier (budget, mid range, premium) per ingredient. The user picks a cap; the existing greedy pick only considers bottles at or below it, and only drinks it can still finish within the cap.

**Pros**:
- Simple to explain: "only bottles up to mid range".
- Needs no currency, store, or exact price; three bands are easy for Haiku to draft and quick for you to review.
- Keeps the prefix rule and the Any price kit exactly as today, so the public page is untouched.
- Lives in the one shared function both apps already call.

**Cons**:
- It caps each bottle, not the total. Six mid range bottles can still add up to a fair spend.
- Bands are rough and US based; borderline bottles may land in the wrong tier.

### Option 2: A total spend cap (knapsack)

Store an estimated price per ingredient and let the user set a total budget for the whole kit. Choose the set of bottles that unlocks the most drinks within that total.

**Pros**:
- Closest to how people actually shop ("I have $150").
- Prevents several pricey bottles adding up.

**Cons**:
- A knapsack problem (picking items under a weight limit): the greedy step by step list no longer holds, so the prefix rule and the "+N drinks" story break.
- Needs a dollar estimate per row, currency conversion for nine locales, and upkeep as prices drift; far harder to review than three bands.
- The kit for $100 and $150 can differ entirely, which confuses the step by step list.

### Option 3: Value ranking with no cap

Keep one kit, but rank each step by drinks unlocked per tier point, so cheap bottles that unlock a lot rise to the top.

**Pros**:
- No new control; every user gets a cheaper leaning kit.
- Same tier data as Option 1.

**Cons**:
- Changes the kit everyone sees, and the public page with it.
- The user cannot say "nothing expensive"; a premium bottle that unlocks many drinks still ranks high.
- Mixing gain and price into one score is harder to explain step by step.

### Option 4: Compute the budget kit on the server

Add the cap as a parameter to a Postgres function that runs the greedy pick and returns 12 rows.

**Pros**:
- A smaller download than the full catalog map.
- One place for the logic, callable from anywhere.

**Cons**:
- Duplicates the greedy pick that already lives, fully tested, in `packages/shared`, against the AGENTS.md rule that non UI logic lives once there.
- Every choice change becomes a network round trip and a spinner, where today the kit recomputes instantly.

## Rationale

Option 1 answers the scope's ask with the least new machinery. The forces that decide it are the nine locales (any real price would need currencies the catalog cannot back), the generic ingredient names (a tier fits "Gin" far better than a price does), and the two promises from specs 0077 and 0095. A tier cap is a filter on the existing candidates, so the greedy order, the tie breaks, the prefix rule, and the Any price kit all stay exactly as they are; you chose to keep Any as the default for the same reason. Option 2 would be more faithful to a shopping budget, but it trades a step by step list users can follow for an optimal set they cannot, and needs price data the project has no way to keep honest. Option 3 changes everyone's kit to help some users. Option 4 duplicates tested logic and adds latency for no gain at this catalog size.

The "reachable drinks" rule follows from the cap. Without it, a budget bottle that only appears in drinks also needing a premium bottle would win the zero gain fallback and claim "closer to 12 drinks" that the cap makes impossible. Keeping the baseline and running totals over the whole catalog means the numbers stay comparable across choices, and the early end note plus the raise button explain why a capped list can be shorter. Unpriced bottles are left out under a cap because a capped kit is a promise; a wrong guess there costs more trust than a slightly shorter list.

Three tiers, bar kit only, localized words, and a one line US note are the smallest honest version. The mocktail kit is mostly groceries, where a bottle tier means little. A review stamp column was left out because only reviewed paths write the tier; spec 0096 showed the upkeep a stamp brings. The review file is committed so the reasons behind price claims shown to users stay on record. The admin inline edit and the "Not set" filter close the loop for ingredients added after the review, without rerunning scripts.

## Evidence

Live counts on 2026-12-26 (BartendingAppWeb): `starter_kit_catalog('en', false)` returns 472 ingredients; `starter_kit_catalog('en', true)` returns 64. Ingredient categories present: `other`, `liqueur`, `spirit`, `citrus`, `wine_beer`, and null (null counts as alcoholic via `public.is_alcoholic_category`).
