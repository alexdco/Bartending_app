# 0107. Starter kit budget tier

**Date**: 2026-12-26
**Status**: In Progress

## Summary

The bar starter kit from spec 0077 gets a price range choice: Any price, Up to mid range, or Budget only. Under a cap, the kit only suggests bottles at or below that tier, so a new home bartender can ask for a kit that fits their wallet. Each alcoholic ingredient gets one reviewed price tier (budget, mid range, or premium), drafted by Claude Haiku in a propose script, checked by you in a review file, then written by an apply script, with an inline admin edit for later fixes. Any price behaves exactly like today, so the public bottles page and existing kits do not change.

## Requirements

**User stories**:
- As a new home bartender on a budget, I want a starter kit that only suggests affordable bottles, so that I can start without a big spend.
- As a home bartender, I want to see each bottle's rough price range, so that I can judge the kit before I buy.
- As an admin, I want to fix or add a bottle's price tier in the admin list, so that new or wrong tiers never stay that way.

**Acceptance criteria** (the contract):
- **AC-1**: `ingredients.price_tier` is a nullable `text` column holding `budget`, `mid`, or `premium`; null means not reviewed. A tier describes the typical US shelf price of the common retail bottle of that ingredient (750 ml for spirits, liqueurs, and wine; the usual small bottle for bitters; a single bottle or can for beer): budget under $20, mid range $20 to $40, premium above $40. The two band edges live once in shared code (`PRICE_TIER_BANDS_USD = { low: 20, high: 40 }`) and feed both the propose prompt and the page note (AC-8).
- **AC-2**: `pnpm --filter @bartendingapp/shared propose-ingredient-price-tiers` reads every non staple ingredient where `public.is_alcoholic_category(category)` is true (a null category counts) and `price_tier` is null, asks Claude Haiku (`CLAUDE_HAIKU_MODEL`, `thinking: { type: "disabled" }`) in batches for a tier, a one line reason, and a `needsCheck` flag per ingredient, and writes the committed review file `packages/shared/scripts/ingredient-price-tier-proposals.json` (via `committedReviewFilePath`) sorted `needsCheck` rows first, then by category, then by English name. The prompt asks for `needsCheck: true` on a vague name or a house made item (an infusion, a homemade liqueur). It never writes to the database. It refuses to replace an existing file unless `--force` is passed, and `--force` does only that (it never widens the set to priced rows). A batch that fails every retry is retried in groups of 5, as the strength script does; ids still missing after that are left out of the file and listed in the script output, so they stay unpriced for a rerun. Because it only reads null rows, a rerun after an apply proposes only the unpriced leftovers.
- **AC-3**: `pnpm --filter @bartendingapp/shared apply-ingredient-price-tiers` validates the whole review file again (every id known and unique, every tier one of the three values) and sends only `{ id, price_tier }` rows to `apply_ingredient_price_tiers` in one call. That function runs as service role only, and it fails the whole call (writing nothing) if any id is unknown, a staple, or not alcoholic. It writes only rows whose `price_tier` is still null, so an admin edit made since the propose run is never overwritten, and it returns the written and skipped counts, which the script prints. A validation failure exits non zero with every error listed and no writes.
- **AC-4**: Coverage: after the review pass, every ingredient the bar kit can pick (every `ingredients[]` item of `starter_kit_catalog(..., false)`) has a non null tier. `supabase/tests/starter_kit_budget_tier_check.sql` calls `public.starter_kit_catalog('en', false)` directly, lists the returned ingredients whose `price_tier` is null, and reports their count, which is 0 on the live project.
- **AC-5**: `starter_kit_catalog` adds `price_tier` (null when unset) to each `ingredients[]` item, in both modes, with the same signature and no other change. The public `/best-starter-bottles` page (spec 0095) renders the same list as before.
- **AC-6**: The bar kit page shows a three way choice labeled "Price range": "Any price", "Up to mid range", "Budget only", default Any price, placed with the size control. On web the choice lives in `?budget=` (`mid` or `budget`; choosing Any price removes the param), written with a replace navigation that keeps the locale prefix and every other param, `size` included. On mobile it lives in the `budget` route param, written with `router.setParams` and not persisted across restarts. A missing, repeated, or unknown value means Any price. In the mocktail kit the choice, the note (AC-8), and the row tier words (AC-7) are hidden, the kit is built exactly as spec 0077 builds it, and a `budget` param is ignored but kept, so returning to the bar kit restores it.
- **AC-7**: Every bar kit row shows its tier as a localized word ("Budget", "Mid range", "Premium") under any choice. A row whose ingredient has no tier (possible only under Any price) shows no tier word.
- **AC-8**: Under the choice, a one line note reads: "Price ranges are rough guides for a typical bottle in the US: budget under $20, mid range $20 to $40, premium above $40." The message uses ICU placeholders `{low}` and `{high}` so translators never retype the numbers; the app fills them from `PRICE_TIER_BANDS_USD`, formatted with `Intl.NumberFormat(locale, { style: "currency", currency: "USD", maximumFractionDigits: 0 })`.
- **AC-9**: The cap rule. The tiers are ordered budget, then mid, then premium. "Budget only" caps at budget, "Up to mid range" caps at mid, and Any price has no cap. Under a cap, a candidate is within budget when its tier is not null and at or below the cap (an unpriced ingredient is never within a cap). A counted recipe is reachable when every one of its lines is owned or within budget. The baseline, the running totals, and `totalCount` still count every counted recipe, exactly as spec 0077 AC-4 and AC-7 define them. Each pick follows spec 0077 AC-5, then the AC-6 fallback, unchanged in ordering and tie breaks, but considers only candidates within budget and only reachable recipes that are not yet makeable, so "Gets you closer to N drinks" counts reachable recipes only. The fallback never picks a candidate that appears in no reachable open recipe. The page shows no new count under a cap: spec 0077 shows the baseline and per row running totals with no "of N" denominator, and that stays so; no reachable count is added.
- **AC-10**: Any price is the spec 0077 kit, unchanged: for the same catalog, pantry, and locale, `buildStarterKit` with no cap returns the same rows, counts, and order it returns today, unpriced ingredients included (compared ignoring the new `priceTier` and `stoppedBy` fields).
- **AC-11**: Changing the choice recomputes the kit (the memo key includes the cap) with no network request and no spinner. The size still never recomputes: for one choice, every size is a prefix of the same 12 row result. Changing the choice clears the expanded rows; per row add pending states stay keyed by ingredient id. "Add to shopping list", "Add all", and the `rank` and `count` analytics values all act on the rows shown for the current choice and size, so Add all never adds a bottle above the cap.
- **AC-12**: The kit result reports why it ended: `stoppedBy` is computed once from the final state, after the pick loop. It is `allCovered` when every counted recipe is makeable (the spec 0077 complete state included, and a kit that covers everything on exactly row 12), else `budget` when every reachable recipe is makeable, else null (the list simply reached 12 rows). When the shown rows are fewer than the size, the page shows the spec 0077 note "That's every drink covered." for `allCovered`, or "No more bottles in this price range add drinks" for `budget`, followed by a button that raises the cap one step ("Show mid range too" under Budget only, "Show any price" under Up to mid range) and writes the param exactly as the choice does. When that happens with 0 rows, the list area shows the baseline line, that note, and that button; the choice and size controls stay, and Add all is hidden. The spec 0077 AC-12 states (the pantry already makes every counted recipe, or the catalog has none) are unchanged, take precedence, and also hide the choice and the note.
- **AC-13**: On the web admin ingredient list, every non staple alcoholic row shows its tier with an inline select ("Budget", "Mid range", "Premium", "Not set") saved through `admin_set_ingredient_price_tier(p_id, p_tier)`, where "Not set" sends null. Staple and non alcoholic rows show no select. That function checks `user_preferences.is_admin` (else `42501`) and rejects a staple or non alcoholic id or an unknown tier (`22023`). A "Price tier: Not set" checkbox, local state like the list's existing "not reviewed" checkbox (not a URL param), lists only the non staple alcoholic rows whose tier is null. A successful save refetches the list and updates the row; a failed save puts the select back to its previous value and shows an inline error from the `reason` (`forbidden`, `invalid`, `not_found`, `network`), as the ABV edit does.
- **AC-14**: The mobile starter kit screen has the same choice, tier words, note, early end note, and raise button as web, with the same rules. The admin edit is web only.
- **AC-15**: Analytics, through each app's existing consent checked `track()`: `starter_kit_viewed`, `starter_kit_size_changed`, and `starter_kit_added_to_list` gain a `budget` property (`any`, `mid`, or `budget`; always `any` in the mocktail kit). A new `starter_kit_budget_changed` fires on a press of the choice or the raise button only, never on a hand edited URL, with `from_budget`, `to_budget`, `source` (`control` or `raise`), `mode` (always `bar`), and `platform`. Nothing else about the user.
- **AC-16**: Every new string goes through next-intl (web) and i18next (mobile), with keys in all nine locale files on each app, admin strings included where the admin list's existing strings live.
- **AC-17**: Accessibility: the choice is a radio group named "Price range" (native radio inputs on web; `accessibilityRole="radio"` with `accessibilityState={{ checked }}` inside an `accessibilityRole="radiogroup"` on mobile), so each option exposes its selected state; the tier is text, never color alone; after a choice change, by the choice or the raise button, a polite live region announces "Kit updated: Budget only" (the localized range name); the raise button has its visible text as its name. A size change keeps its spec 0077 behavior.

## Decision

**Chosen option**: Option 1: A per bottle tier cap inside the shared greedy pick

Add `ingredients.price_tier`, return it from the existing `starter_kit_catalog`, and give the pure `buildStarterKit` an optional cap that filters candidates and restricts picks to reachable recipes. Seed the tiers with the propose, review, and apply pattern, and let admins fix them inline. No new table, nothing stored per user; the choice lives in the URL.

**Implementation skills**: `supabase-postgres-best-practices` (`supabase/agent-skills`, `.claude/skills/supabase-postgres-best-practices/`) · `nextjs-app-router-patterns` (`wshobson/agents`, `.claude/skills/nextjs-app-router-patterns/`) · `react-native-best-practices` (`callstackincubator/agent-skills`, `.claude/skills/react-native-best-practices/`) · `posthog-instrumentation` (`posthog/posthog-for-claude`, `.claude/skills/posthog-instrumentation/`) · `vitest` (`antfu/skills`, `.claude/skills/vitest/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch**:

| Object | Change |
|---|---|
| `ingredients` | add `price_tier text null`, `constraint ingredients_price_tier_check check (price_tier in ('budget', 'mid', 'premium'))`, with a column comment naming this spec and the bands. No index: every reader already scans the catalog. No review stamp: only the apply function and admins write it, both after a human review, so non null means reviewed. |
| `starter_kit_catalog(locale, mocktails_only)` | `create or replace` built on the current body in `20261225120000_starter_kit_catalog_split_branches.sql` (the `if mocktails_only` split, never the older spec 0095 body), same signature, grants, and public read; the `ingredients[]` object built in each branch gains `'price_tier', i.price_tier`. The rollback restores that split branches body. |
| `apply_ingredient_price_tiers(proposals jsonb)` (new) | `plpgsql`, `security definer`, `set search_path = ''`, execute granted to `service_role` only (revoked from `public`, `anon`, `authenticated`). Raises `22023` and writes nothing if any id is unknown, staple, or not alcoholic, or any tier is invalid. Updates `where price_tier is null` only. Returns `jsonb { written, skipped }`. |
| `admin_set_ingredient_price_tier(p_id uuid, p_tier text)` (new) | the `admin_set_ingredient_strength` shape: `security definer`, `is_admin` check (`42501`), `22023` for a staple, non alcoholic, or unknown id, or an invalid tier; null clears. Granted to `authenticated`. |
| `adminIngredients.ts` read | selects `price_tier` and `is_staple` (both added to `AdminIngredient`); `fetchAdminIngredients` gains a `priceTierUnsetOnly` flag that adds `.eq("is_staple", false).is("price_tier", null)` and `.or("category.is.null,category.in.(<the alcoholic categories>)")`, the list taken from the shared `ingredientCategory.ts` constant that mirrors SQL `is_alcoholic_category`, so a null category counts as alcoholic, as in SQL. |

Nothing is retained per user. Reclassifying an ingredient out of the alcoholic line leaves its tier in place but unused (the bar catalog no longer returns it); reclassifying one in brings it in unpriced, which the AC-4 check and the admin filter catch.

**Shared code** (`packages/shared/src`):

- `priceTier.ts` (new, in the barrel and also the subpath export `@bartendingapp/shared/price-tier`, because the tsx scripts cannot read runtime values from the barrel): `PRICE_TIERS = ["budget", "mid", "premium"] as const`, `type PriceTier`, `isPriceTier`, `priceTierRank`, `PRICE_TIER_BANDS_USD`, `type StarterKitBudget = "any" | "mid" | "budget"`, `parseStarterKitBudget(value: string | readonly string[] | null | undefined): StarterKitBudget` (a single exact `mid` or `budget`, else `any`), `budgetCap(budget): PriceTier | null`, and `raiseBudget(budget): StarterKitBudget | null` (`budget` to `mid`, `mid` to `any`, `any` to null).
- `starterKit.ts`: `StarterKitIngredient` gains a required `priceTier: PriceTier | null` (the parser maps a missing or invalid value to null through `isPriceTier(value: unknown)`, never drops the row; existing test fixtures gain the field through a small fixture helper, with no other edit); `BuildStarterKitInput` gains `budget?: StarterKitBudget` (default `any`); `StarterKitRow` gains `priceTier: PriceTier | null`; `StarterKit` gains `stoppedBy: "allCovered" | "budget" | null`. In `step`, under a cap, `candidates` keeps only within budget ingredients, and `open(...)` keeps only reachable recipes (precomputed once per call: every line owned or within budget). The stop test becomes "no reachable open recipe left"; `stoppedBy` is derived after the loop from the final makeable set (AC-12). With `budget` `any`, the tier filter is skipped entirely (no `priceTier !== null` test), every recipe is reachable, and the stop test reduces to today's `makeable.size === recipes.length`, so the output equals today's (AC-10).
- `ingredientPriceTierProposals.ts` (new, server only, a subpath export like the strength proposals): the Zod response schema, `validateIngredientPriceTierProposals`, `sortForReview`, `toIngredientPriceTierPayload`.
- `adminIngredients.ts`: `price_tier` and `is_staple` in the row type, the `priceTierUnsetOnly` filter, and `setIngredientPriceTier(client, id, tier | null)` returning `{ ok: true } | { ok: false, reason }` through the same error mapping as `setIngredientStrength` (`strengthErrorReason`, shared or generalized), never throwing.
- `analytics.ts`: the `budget` property on the three events and the `starter_kit_budget_changed` builder.

**Scripts** (`packages/shared/scripts`): `propose-ingredient-price-tiers.ts` and `apply-ingredient-price-tiers.ts`, built on `review-file.ts` (`committedReviewFilePath`, `refuseToOverwrite`, `chunk`, `withRetry`, `assertSameIds`), batch size 25 with a fallback of 5, as the strength scripts do. The prompt states the AC-1 bottle rule and the two band edges from `PRICE_TIER_BANDS_USD` (imported from `@bartendingapp/shared/price-tier`), and asks for `needsCheck: true` when the price straddles a band edge or the ingredient name is vague (for example "Red wine" or a house made infusion). The ids returned per batch are checked with `assertSameIds`; a mismatch counts as a failed attempt. Both package scripts run with `tsx --env-file-if-exists=.env`. Each review file row: `id`, `name`, `category`, `tier`, `reason`, `needsCheck`.

**State transitions**: per ingredient: `unpriced` → (apply or admin) → `priced`; an admin can move between tiers or back to `unpriced`. Per page: the choice is URL state only.

**API surface**:

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `starter_kit_catalog` (changed) | `rpc` | as spec 0077 and 0095 | as before, each `ingredients[]` item plus `price_tier: text \| null` | as spec 0095 (no session needed) | none new |
| `apply_ingredient_price_tiers` (new) | `rpc` | `proposals: jsonb` (array of `{ id: uuid, price_tier: text }`) | `{ written: int, skipped: int }` | service role only | `22023` invalid id, staple, non alcoholic, or tier (nothing written) |
| `admin_set_ingredient_price_tier` (new) | `rpc` | `p_id: uuid`, `p_tier: text \| null` | none | signed in admin | `42501` not admin · `22023` invalid |
| `buildStarterKit` (changed, pure) | function | as spec 0077 plus `budget?: StarterKitBudget` | `StarterKit` plus `stoppedBy`; rows plus `priceTier` | none | none |
| `parseStarterKitBudget`, `budgetCap`, `raiseBudget` (new, pure) | function | as above | as above | none | none |
| `setIngredientPriceTier` (new, shared) | function | `client`, `id`, `tier \| null` | `{ ok: true } \| { ok: false, reason }` | admin session | returned, never thrown: `forbidden` · `invalid` · `not_found` · `network`, like `setIngredientStrength` |

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Choice state | Any, Up to mid range, Budget only | `?budget` (web search param) or `budget` route param (mobile), parsed by `parseStarterKitBudget` |
| Kit cap | the highest allowed tier | `budgetCap(budget)` |
| Row tier word | Budget, Mid range, Premium | `ingredients.price_tier` via `starter_kit_catalog`, carried on `StarterKitRow.priceTier`, then a localized key per tier |
| Within budget, reachable | which candidates and recipes the pick considers | derived in `buildStarterKit` from `priceTier`, the cap, and the owned ids |
| Baseline, running totals, `totalCount` | row and header numbers | unchanged from spec 0077 |
| Early end note and raise button | which note, the next choice | `StarterKit.stoppedBy`; `raiseBudget(budget)` |
| Note amounts | $20, $40 | `PRICE_TIER_BANDS_USD`, formatted per AC-8 |
| Proposed tier, reason, `needsCheck` | the review file | Claude Haiku in the propose script, then your review |
| Applied tier | `ingredients.price_tier` | the reviewed file via `apply_ingredient_price_tiers`, or the admin select via `admin_set_ingredient_price_tier` |
| Admin filter | unpriced rows | the local "Price tier: Not set" checkbox, passed as `priceTierUnsetOnly` to `fetchAdminIngredients` |
| Admin select shown or not | per row | `is_staple` and `category` on `AdminIngredient` (`isAlcoholicCategory`) |
| Tracer tiers | 6 bottles in task 1 | the live top 6 of the Any price kit, read at build time and confirmed by you, written by a data statement in migration A |
| `budget`, `from_budget`, `to_budget`, `source` | analytics | the parsed choice before and after the press; which control was pressed |
| Mode | bar or mocktail | `useMocktailsQuery().mocktailsOnly` (spec 0063), as spec 0077 |

**Key invariants**:
- Under a cap, no kit row has a tier above the cap or no tier.
- With Any price, the kit equals the spec 0077 kit for the same inputs.
- For one choice, every size is a prefix of the same 12 row result; the size never enters `buildStarterKit`.
- The baseline and running totals never depend on the choice.
- The apply function never overwrites a non null tier, and writes all valid rows or none.
- Only the apply function, admins, and migration A's one tracer data statement (6 rows you confirm) write `price_tier`.

**Security model**: `price_tier` is public catalog data, read through the existing security invoker catalog function and `ingredients` RLS. `apply_ingredient_price_tiers` is service role only. `admin_set_ingredient_price_tier` is security definer with the same in function `is_admin` check as the other admin ingredient edits. No PII, no regulated data. The page shows rough US price ranges, never a price, a store, or a brand.

**Configuration required**: none new. The propose script needs `ANTHROPIC_API_KEY`, `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY`; the apply script the last two (both already used by the other scripts).

**Critical test scenarios**:
- Happy path: a fixture catalog with mixed tiers under Budget only yields only budget rows, totals match the Any baseline, and switching to Any restores today's list, verifies **AC-9**, **AC-10**, **AC-11**
- Any is unchanged: the existing spec 0077 `buildStarterKit` tests pass with only the fixture field added and no `budget` passed; a regression test compares the full Any output on a fixture catalog with a snapshot taken from the pre change function (ignoring `priceTier` and `stoppedBy`); an unpriced ingredient can still be picked under Any, verifies **AC-10**
- Boundary: a catalog fully covered on exactly row 12 gives `stoppedBy` `allCovered`; the complete state gives `allCovered`; 12 rows with drinks left gives null, verifies **AC-12**
- Admin: the Not set checkbox returns only non staple alcoholic null tier rows, a null category row included; a failed save reverts the select and shows the reason, verifies **AC-13**
- Reachable only: a cheap bottle that appears only in drinks also needing a premium bottle is never picked under Budget only, and "closer to N" excludes those drinks, verifies **AC-9**
- Early end: a catalog whose reachable drinks are all finished after 2 picks under Budget only gives 2 rows, `stoppedBy` `budget`, the note, and "Show mid range too"; pressing it shows the mid range kit, verifies **AC-12**
- Zero rows under a cap: a pantry that already finishes every budget reachable drink shows the baseline, the note, and the raise button, no Add all, verifies **AC-12**
- Param parsing: `?budget=cheap`, `?budget=mid&budget=budget`, and no param all give Any; `size` survives a choice change, verifies **AC-6**
- Mocktails mode: the choice, note, and tier words are hidden, `?budget=budget` stays in the URL, and the mocktail kit equals spec 0077's, verifies **AC-6**, **AC-15**
- Apply: a file with one staple id fails with no writes; a row an admin priced after the propose run is skipped and counted, verifies **AC-3**
- Validation: a duplicate id or an unknown tier fails validation before any network call, verifies **AC-3**
- Auth/permission: a non admin calling `admin_set_ingredient_price_tier` gets `42501`; `anon` and `authenticated` cannot execute `apply_ingredient_price_tiers`, verifies **AC-3**, **AC-13**
- Public page: `/best-starter-bottles` renders the same 12 bottles before and after the migration, verifies **AC-5**

## Build plan

Tracer Bullet: the first task runs the whole pipe (column, catalog field, shared cap, web choice on real tiers) for a few hand set bottles; later tasks fill the data and thicken each surface.

1. Thread: migration A (the column with its check, `starter_kit_catalog` with `price_tier`, `apply_ingredient_price_tiers`, and one data statement setting tracer tiers for the live top 6 Any price bottles, read from `starter_kit_catalog` with an empty pantry at build time, values you confirm; the propose script later skips them since they are no longer null) with a rollback file built on the split branches body; regenerate `database.types.ts`; `priceTier.ts` and the `starterKit.ts` changes with vitest tests for every rule in AC-9 to AC-12; the web `?budget` choice and row tier words on the real page, satisfies **AC-1**, **AC-5**, **AC-6**, **AC-7**, **AC-9**, **AC-10**, **AC-11**
2. Data: `ingredientPriceTierProposals.ts` with tests, the propose and apply scripts and their package entries, the propose run, your review of the file, the apply run, and `starter_kit_budget_tier_check.sql`; leftovers finished in the next task, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**
3. Admin: migration B (`admin_set_ingredient_price_tier`, with rollback), `adminIngredients.ts` (`price_tier`, `is_staple`, `priceTierUnsetOnly`, `setIngredientPriceTier`) with tests, the inline select and the Not set checkbox on the admin ingredient list; then the coverage check reaches 0 live, satisfies **AC-4**, **AC-13**
4. Web thicken: the note, the early end note and raise button, the zero row state under a cap, the mocktail kit hiding with the param kept, the radio group and live announcement, satisfies **AC-6**, **AC-8**, **AC-12**, **AC-17**
5. Mobile parity: the `budget` route param and every web behavior above on the starter kit screen, satisfies **AC-14**, **AC-17**
6. Finish: analytics builders with tests and call sites on both apps, strings in all nine locales on both apps, an accessibility pass, satisfies **AC-15**, **AC-16**, **AC-17**

## Migration plan

**Strategy**: additive, no flag needed. The column is nullable and the client ignores tiers until it sends a cap, so the migration can go live before any client ships.
**Phases**:
1. Migration A live: the catalog returns `price_tier`; old clients ignore the extra field (the type guard keeps unknown fields out, it never rejects a row).
2. Tiers applied (task 2); the web and mobile choice ship. Under a cap, unpriced bottles are simply left out, so a partly priced catalog is safe, just a shorter list.
3. Migration B live with the admin list.
**Rollback**: each migration has a down file (drop the functions, restore the `starter_kit_catalog` body from `20261225120000_starter_kit_catalog_split_branches.sql`, drop the column). Reverting the client commits alone restores today's page, since Any is the default.
**Risks**: AI drafted tiers can be wrong near a band edge; the `needsCheck` ordering, your review, and the admin edit cover that. Prices drift over time; see Follow-up.

## Consequences

**Positive**:
- A user can ask for a kit that fits a budget, which the scope asked for, with no currency or store data to maintain.
- The cap lives in the one shared pure function, so web and mobile always agree, and Any keeps every existing kit and the public page unchanged.
- The same propose, review, apply pattern as strength and allergens; nothing new to learn.

**Negative / tradeoffs**:
- Tiers are rough US prices. A user in another market may pay quite differently; the note says so, but the label is still a guess for them.
- A cap with no cheaper tie break: two bottles with equal gain still order by fame, so a mid range bottle can rank above a budget one under "Up to mid range".
- Under a tight cap the list can end early, and drinks that need a premium bottle stay unmade; the raise button is the only nudge.
- The mocktail kit gets no budget choice, which narrows the scope's "every starter kit ingredient" wording to the bar kit (see Follow-up).
- Prices drift; with no review stamp, nothing shows when a tier was last checked.

**Neutral**:
- One new column, two new functions, one changed function, and a new committed review file of about 470 rows.
- The admin ingredient list grows one more inline edit and filter.

## Follow-up

- [x] Scope feature 145's "Done when" now reads "every bar kit ingredient" (this spec tiers the bar kit only; mocktail items are mostly groceries).
- [ ] Tier words on the public `/best-starter-bottles` page, once the tiers have proved trustworthy.
- [ ] A cheaper wins tie break before fame, if feedback asks for it.
- [ ] A reprice pass, if prices drift. Both scripts touch only null rows by design, so it needs a propose `--all` (listing each current tier beside the draft) and an apply overwrite mode; design it then.
- [ ] Optional mocktail kit tiers, if the mocktail catalog grows beyond groceries.
