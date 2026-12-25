# 0077. Home bar starter kit: rationale

## Context

New home bartenders ask the same question: "which few bottles should I buy first?" The app already answers a narrower one (spec 0070, "which single ingredient finishes a drink I almost have"), but that ranking needs a stocked pantry and looks only one step ahead. Someone starting from nothing, or from two bottles, needs a short ordered plan where each purchase builds on the last.

The catalog has 586 live recipes and 651 ingredients, but only 2 ingredients are marked staple. Juices, syrups, sodas, and garnishes are ordinary ingredients, so a plain set cover over every ingredient would spend kit slots on lime juice and simple syrup. That is not what "bottles" means to the user. No ingredient carries price data, so a budget cannot be honored without new data.

The pick must agree across web and mobile, respect mocktails only mode (spec 0063) so alcohol is never promoted, update when the pantry changes, and work for guests on anonymous sessions. The project keeps non UI logic once in `packages/shared` as pure functions, and every catalog read is a security invoker RPC behind a session.

Workspace: the logic is repo wide (`packages/shared`, one migration); the UI is per app (`apps/web`, `apps/mobile`).

## Options considered

### Option 1: Pure shared greedy function fed by one catalog RPC

A read only RPC returns the counted recipes, each with its required ingredient ids, and the candidate ingredients, localized and filtered by mode. A pure `buildStarterKit` in `packages/shared` runs the greedy pick on the client with the pantry from the existing query.

**Pros**:
- The decision logic is a pure function with plain data in and out, unit tested with small fixtures, matching the project's functional rule and the scope's plan.
- The catalog payload is the same for every user per mode and locale, so it caches well; pantry changes recompute instantly with no round trip.
- Kit size changes are free: no refetch, and the greedy prefix property holds by construction.

**Cons**:
- The client downloads the whole recipe to ingredient map (tens of KB) instead of 12 rows.
- The filtering rules (alcoholic lines, mocktail views) live in SQL while the pick lives in TypeScript, so the rule is split across two places.

### Option 2: The whole greedy loop in a Postgres function

A `plpgsql` function reads the pantry, loops N times picking the best candidate, and returns the rows.

**Pros**:
- One round trip and the smallest payload.
- Everything sits beside `rank_unlock_ingredients`.

**Cons**:
- An iterative algorithm with tie breaks is awkward and slow to test in plpgsql; the repo tests SQL only through manual check scripts.
- Every size change and pantry change is a new round trip.
- It diverges from the scope's "pure function beside `pantryMatching.ts`".

### Option 3: Precomputed kits refreshed on a schedule

A cron job stores the from scratch kit per mode and locale in a table.

**Pros**:
- Instant reads for the from scratch case.

**Cons**:
- Cannot seed from a user's pantry without computing again anyway, which the Done when requires.
- Stored derived data goes stale after catalog edits and adds a job to operate.

## Rationale

Option 1 fits the forces best. The kit must change when the pantry changes and when the size changes, and both happen on the client constantly. A pure function over a cached catalog map recomputes in under a frame with no network, while Option 2 pays a round trip each time and Option 3 cannot personalize at all. The payload cost is real but small: about 600 recipes with a handful of ids each, fetched once per session per mode and locale.

Keeping the mode and category filtering in SQL is deliberate, not an accident of the split. `public.is_alcoholic_category` and the spec 0063 mocktail views are the single source of truth for "alcoholic" and "visible in mocktails mode"; repeating them in TypeScript would let the two drift. The RPC hands the client exactly the counted recipes and candidates, so `buildStarterKit` stays a generic greedy set cover with no category knowledge, which also makes it reusable.

The engineer chose to count only bottles and assume mixers in the bar kit, because otherwise juices and syrups take slots. The mocktail kit has no bottle and mixer split, so it uses plain set cover over everything. Greedy picks with a "closest to done" fallback when no single bottle finishes a drink keep the list at the chosen size without the quadratic cost of looking ahead by pairs. Budget is left out until price data exists, and gear is ignored because the kit is about what to buy, not what the user can already shake.
