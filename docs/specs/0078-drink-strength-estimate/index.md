# 0078. Drink strength estimate

**Date**: 2026-12-02
**Status**: In Progress

## Summary

A catalog recipe page on web and mobile shows a small, clearly labeled strength estimate in the header: about how strong the drink is (ABV, alcohol by volume) and how much alcohol it holds (standard drinks, with the grams). The numbers come from a new reviewed ABV value on each alcoholic ingredient, the measured amounts, and the same ice dilution the batch panel already assumes. When a mixer is a free pour top up ("top with soda"), only standard drinks show, because the ABV depends on how much you pour. When the data can't support an honest number, the page says so instead of guessing. Alcohol free recipes show nothing. The work is two ingredient columns, a Haiku proposal you review, one pure function in `packages/shared`, and header UI on both apps.

## Requirements

**User stories**:
- As a home bartender, I want to see roughly how strong a drink is before I make it, so I can choose something lighter or stronger.
- As a reader, I want to know how much alcohol one drink contains, in terms I recognize (standard drinks and grams), so I can pace myself.
- As a reader, I want the page to be honest when it can't estimate, rather than show a confident wrong number.
- As the catalog owner, I want every ABV and every "is this a garnish" call reviewed by me, so the estimate rests on data I trust.

**Acceptance criteria**:

- **AC-1 (where it shows)**: On the recipe detail page (web `apps/web/src/app/[locale]/recipes/[slug]/page.tsx` via `RecipeDetailHeader`, mobile `apps/mobile/src/app/recipe/[id]/index.tsx` via its `recipe-detail-header.tsx`), a strength line sits in the header meta row after the alcoholic status and glass chips. It renders only when all of these hold: the recipe's `credit` is null (catalog and admin recipes; community recipes show none), the "Make it a mocktail" view (spec 0076) is off, recipe detail has loaded, and `estimateStrength` returns a state other than `none`. While loading or after an error, nothing renders.
- **AC-2 (states)**: `estimateStrength` returns exactly one state, checked in this order:
  1. `none` when no line is alcoholic: every line has a non null category and `isAlcoholicCategory` is false for it. Test `category === null` first, because `isAlcoholicCategory(null)` is true; a null category line is never treated as an alcoholic line here and never has its `abv` read.
  2. `insufficient` when any line has a null category; or any alcoholic line has a null `abv`; or any alcoholic line has no **usable volume** (defined in AC-3).
  3. `drinksOnly` when every alcoholic line is usable, but at least one non alcoholic line has no usable volume and its `volumeRole` is `liquid` or null; or when the recipe's `method` is `blend` (frozen drinks take on far more water than any default, so their ABV would be badly overstated).
  4. `full` otherwise.
  Final guard: if the computed alcohol is 0 ml (for example every alcoholic line is reviewed at `abv` 0, like a non alcoholic beer filed as `wine_beer`), the state is `none`.
  A non alcoholic line with `volumeRole` = `garnish` never affects the state or the volume, measured or not.
- **AC-3 (math)**: A line's **usable volume** in ml: `amountValue` (and `amountMaxValue` for the high end) times the ml per unit, where a unit in `VOLUME_UNITS` uses `toMl`, `part` uses `DEFAULT_PART_SIZE.ml` (30 ml), `dash` and `splash` use `COUNTED_UNIT_ML`, and `drop` uses `DROP_ML` = 0.05 ml. `each`, a null unit, a null amount, or an amount of 0 or less means no usable volume. Then, all values in unrounded ml, rounded once at display:
  - alcohol ml = sum over alcoholic lines of line ml × `abv` / 100
  - grams = alcohol ml × 0.789 (ethanol density)
  - standard drinks = grams / grams per standard drink for the locale (AC-7)
  - liquid ml = sum of the usable volume of every line except `garnish` lines (alcoholic lines included)
  - water ml = liquid ml × percent / 100, where percent = `dilutionPercent(defaultDilutionFor(method), null)` (stir 20, shake 25, build, blend, layer, and null 0). `defaultDilutionFor` returns a `DilutionLevel` string, so export the existing private `dilutionPercent` from `batch.ts` for this; never a second table
  - ABV % = alcohol ml / (liquid ml + water ml) × 100, computed only in the `full` state and only when liquid ml is above 0
  The estimate is always per single drink as written. It ignores the page's servings and unit controls and the batch panel.
- **AC-4 (display)**: In the `full` state the line reads like "≈ 22% ABV · 1.3 standard drinks (19 g alcohol)" with the label "Estimated strength" available to screen readers and in the info panel. In `drinksOnly` it reads "≈ 1.3 standard drinks (19 g alcohol)" followed by "ABV depends on how much you top up". In `insufficient` it reads, muted, "Not enough data to estimate strength". Rounding: ABV to a whole percent, shown as "under 1% ABV" below 0.5; standard drinks to one decimal, shown as "under 0.1" below 0.05; grams to a whole number, "under 1 g" below 0.5. Numbers use the locale's number format (`numberFormat.ts`). In a range whose low end rounds to an "under" value, the low end keeps that wording ("under 1% to 3% ABV").
- **AC-5 (ranges)**: When any usable line has `amountMaxValue`, the function computes cases from the line ends (a line without a max uses its value for both ends). Alcohol, grams, and drinks: low = every line at its low end, high = every line at its high end. ABV is not monotone (more mixer lowers it), so ABV low = alcoholic lines at their low end with every other line at its high end, and ABV high = alcoholic lines at their high end with every other line at its low end. Each displayed figure shows "low to high" (with the locale's range wording, like the batch panel) only when its two rounded values differ, else a single value. The state is decided once, and ranges never change it.
- **AC-6 (info panel)**: An info button (ⓘ) after the line toggles a short inline panel, closed on load and closed again when the recipe changes. Web: a `button` with `aria-expanded`, keyboard operable. Mobile: a `Pressable` with `accessibilityRole="button"` and `accessibilityState={{ expanded }}`, expanding inline (no modal). In `full` and `drinksOnly` it says: this is an estimate that depends on your pour, ice, and brand; the dilution assumed ("Assumes about 20% water from stirring with ice", "about 25% from shaking", or "Assumes no extra water from ice" for 0); "1 standard drink = {grams} g of alcohol"; and, only when a part line exists, "Assumes 1 part = 30 ml". In `drinksOnly` it adds that the ABV is left out because a mixer is poured to taste, or, for `blend`, because blending with ice adds an unpredictable amount of water. For `blend` the drinksOnly suffix reads "ABV depends on how much ice you blend" in place of the top up wording. In `insufficient` it says the estimate shows only when every alcoholic ingredient has a measured amount and a reviewed strength. No health advice and no external links.
- **AC-7 (standard drink by locale)**: Grams per standard drink come from one shared table, `STANDARD_DRINK_GRAMS: Record<Locale, number>`: `en` 14, `es` 10, `pt` 14, `fr` 10, `ru` 10, `hi` 10, `ja` 10, `ko` 10, `zh` 10. `Locale` is the closed type from `locale.ts`, so there is no fallback. Every displayed drink count also shows grams (AC-4), and the info panel states the definition (AC-6). These values are settled: `pt` follows Brazil, and the WHO 10 g is used where a language has no single national standard.
- **AC-8 (print)**: Printing the web recipe page (spec 0071 AC-7) includes the strength line exactly as shown on screen in the `full` and `drinksOnly` states, hides the `insufficient` line, and hides the info button and the panel. The share text and the generated share image don't include the strength.
- **AC-9 (data)**: `ingredients` gains `abv numeric(4,1) null` (check `abv >= 0 and abv <= 100`), `volume_role text null` (check `volume_role in ('liquid', 'garnish')`), and `strength_reviewed_at timestamptz null`. `fetch_recipe_detail` returns `abv` and `volume_role` for each ingredient line, and `RecipeIngredientDetail` gains `abv: number | null` and `volumeRole: VolumeRole | null` (with `VOLUME_ROLES` and `VolumeRole = "liquid" | "garnish"` exported from `recipes.ts`), parsed by the existing row mapper (an unknown role reads as null). The rule in AC-2 reads `abv` only on alcoholic lines and `volumeRole` only on non alcoholic lines, whatever else is stored.
- **AC-10 (reviewed seed)**: `packages/shared/scripts/propose-ingredient-strength.ts` selects every ingredient with a non null category and a null `strength_reviewed_at`, asks Haiku (the shared model constant) in batches, and writes `ingredient-strength-proposals.json` through `review-file.ts`. Each row has `id`, `name`, `category`, and either `abv` (alcoholic categories) or `volumeRole` (others), plus `reason` (one line) and `needsCheck` (true for generic names like "Rum" or "Bitters", for products whose ABV differs by market, and for any ingredient that can be both juiced and used as a garnish). The prompt's role rule: an ingredient that may be juiced or poured in any recipe is `liquid` (plain "Lime", "Lemon", "Orange"); peels, twists, wedges named as such, sprigs, cherries, rims, solids, and ice are `garnish`. When unsure, `liquid`, because the role is per ingredient, not per line, and `liquid` can only hide an ABV, never inflate one. The alcoholic split in every SQL function here uses the existing `public.is_alcoholic_category(text)` (spec 0066), never a copied list. The validation module `packages/shared/src/ingredientStrengthProposals.ts` (zod, kept out of the index barrel) rejects duplicate ids, `abv` outside 0 to 100 or with more than one decimal, `abv` on a non alcoholic row, and `volumeRole` on an alcoholic row. After your review, `apply-ingredient-strength.ts` validates the file again and calls `apply_ingredient_strength(proposals jsonb)`, which sets the given field and `strength_reviewed_at = now()` by id in one transaction, and fails whole on any unknown id or rule break.
- **AC-11 (admin edit)**: The web admin ingredient list (`apps/web/src/admin/admin-ingredient-list.tsx`, beside the spec 0043 allergen editor; web only) shows a Strength field for each ingredient: an ABV number input (0 to 100, one decimal, empty allowed) for alcoholic categories, or a Liquid / Garnish choice for others. Saving calls `admin_set_ingredient_strength(p_id uuid, p_abv numeric, p_volume_role text)` through a shared `setIngredientStrength` that returns an explicit result (`{ ok: true } | { ok: false, reason }`), sets `strength_reviewed_at = now()`, and shows the saved value. Non admins get a permission error from the RPC. Uncategorized ingredients show the field disabled, with "Classify this ingredient first". When an admin changes an ingredient's category, the field re-renders for the new category from the refetched row.
- **AC-12 (analytics)**: PostHog receives `strength_info_opened` `{ recipe_id (the recipe UUID), state: "full" | "drinks_only" | "insufficient", platform: "web" | "ios" | "android" }` when the info panel opens in any of the three states (not when it closes), built by a shared `buildStrengthInfoOpenedEvent` in `analytics.ts`.
- **AC-13 (strings and accessibility)**: Every new string is in every web and mobile locale file (all nine locales). The info button has a translated accessible label ("About this strength estimate"). Meaning never relies on color alone, and the muted `insufficient` text meets the design system's contrast tokens.
- **AC-14 (coverage check)**: `supabase/tests/strength_coverage_check.sql` (read only) returns the counts of alcoholic ingredients with a null `abv` and of non alcoholic, non null category ingredients with a null `volume_role`. Both are 0 after the seed is applied. It also lists any row where `abv` is set on a non alcoholic category or `volume_role` on an alcoholic one, for review (expected empty), and asserts the staples: Ice is `garnish` and Water is `liquid`.

## Decision

**Chosen option**: Option 2: Reviewed per ingredient data with a pure shared estimator.

Two nullable reviewed columns on `ingredients` (`abv` for alcoholic, `volume_role` for everything else), returned by the existing recipe detail RPC, feed one pure `estimateStrength` function in `packages/shared` that both apps render in the recipe header. The data is seeded by a Haiku proposal you review, and kept current through an admin field.

**Implementation skills**: `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`) · `react-native-best-practices` (`callstackincubator/agent-skills`, `.agents/skills/react-native-best-practices/`) · `nextjs-app-router-patterns` (`wshobson/agents`, `.agents/skills/nextjs-app-router-patterns/`) · `vitest` (`antfu/skills`, `.agents/skills/vitest/`) · `posthog-instrumentation` (`posthog/posthog-for-claude`, `.agents/skills/posthog-instrumentation/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch**:

| Table | Column | Type | Null | Rule |
|---|---|---|---|---|
| `ingredients` | `abv` | `numeric(4,1)` | yes | `check (abv >= 0 and abv <= 100)`. Read only for alcoholic categories. Null means not reviewed. |
| `ingredients` | `volume_role` | `text` | yes | `check (volume_role in ('liquid', 'garnish'))`. Read only for non alcoholic categories. `garnish` means solid, garnish, or ice: adds no drinkable volume. |
| `ingredients` | `strength_reviewed_at` | `timestamptz` | yes | Set by both write RPCs. The propose script selects rows where it is null. |
| `recipes` | `method` | existing | | Read only: picks the dilution. |
| `recipe_ingredients` | `amount_value`, `amount_max_value`, `amount_unit` | existing | | Read only. |

No new tables, no indexes (the columns are read by primary key joins only), no new relationships. Nothing is stored per recipe: the estimate is computed at read time.

**State transitions**: an ingredient's strength data goes unreviewed (all three null) → reviewed (`abv` or `volume_role` set, `strength_reviewed_at` set) through the apply RPC or the admin RPC. Admin edits may change a reviewed value at any time. A reclassification that moves an ingredient across the alcoholic line leaves its stored value unread (AC-9), so the recipe falls to `insufficient` or `drinksOnly` until it is reviewed again; the propose script does not pick it up again on its own (see Follow-up).

**API surface**:

| Function | Kind | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `fetch_recipe_detail(p_id, p_locale)` | existing RPC, recreated from `20261201140000_make_it_mocktail.sql` with two new line fields | unchanged | adds `abv`, `volume_role` per ingredient line | `anon`, `authenticated` (unchanged) | unchanged |
| `apply_ingredient_strength(proposals jsonb)` | new RPC, `security definer`, `set search_path = ''` | `[{ id uuid, abv numeric? , volume_role text? }]` | void | `service_role` only (revoked from `public`, `anon`, `authenticated`) | unknown id, `abv` on a non alcoholic row, role on an alcoholic row, out of range: raises, nothing applied |
| `admin_set_ingredient_strength(p_id, p_abv, p_volume_role)` | new RPC, `security definer`, `set search_path = ''` | `p_id uuid` (req), `p_abv numeric` (opt), `p_volume_role text` (opt) | void | `authenticated` plus `user_profiles.is_admin` check inside, like `admin_set_ingredient_allergens` | not admin: `42501`; wrong field for category or null category: `22023`; unknown id: `P0002` |
| `estimateStrength(lines, method, locale)` | pure TS, `packages/shared/src/strength.ts` | `RecipeIngredientDetail[]`, `RecipeMethod \| null`, `Locale` | `{ state, abv?: Range, drinks?: Range, grams?: Range, dilutionPercent, gramsPerDrink, hasPartLine }` where `Range = { low: number; high: number }` unrounded | n/a | none (total function) |
| `formatStrength(estimate, locale)` | pure TS, same file | estimate, locale | display strings for AC-4, AC-5 | n/a | n/a |
| `setIngredientStrength(client, id, value)` | shared client call, `adminIngredients.ts` | id, `{ abv } \| { volumeRole }` | `{ ok: true } \| { ok: false, reason: "forbidden" \| "invalid" \| "not_found" \| "network" }` | admin session | maps the RPC codes above |
| `buildStrengthInfoOpenedEvent` | pure TS, `analytics.ts` | recipe id, state, platform | PostHog event | n/a | n/a |

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Render strength line | whether to render | `recipe.credit` (null), the mocktail context (`MocktailProvider` state from spec 0076), the query state, `estimate.state` |
| Render strength line | per line ml | `amountValue`, `amountMaxValue`, `amountUnit` from `fetch_recipe_detail`; `toMl`, `COUNTED_UNIT_ML` (`units.ts`); `DEFAULT_PART_SIZE.ml` (`batch.ts`); `DROP_ML` (new constant in `strength.ts`) |
| Render strength line | alcoholic or not | `category` per line through `isAlcoholicCategory` (spec 0066) |
| Render strength line | ABV per alcoholic line | `ingredients.abv`, through `fetch_recipe_detail` |
| Render strength line | garnish or liquid | `ingredients.volume_role`, through `fetch_recipe_detail` |
| Render strength line | dilution percent | `defaultDilutionFor(recipe.method)` (`batch.ts`, spec 0054 AC-10) |
| Render strength line | grams per standard drink | `STANDARD_DRINK_GRAMS[locale]` (new, `strength.ts`); locale from the page's existing locale (web route segment, mobile locale hook) |
| Render strength line | ethanol density | constant `ETHANOL_G_PER_ML = 0.789` (`strength.ts`) |
| Render strength line | number and range formatting | `numberFormat.ts` and the batch panel's range wording keys |
| Info panel | "1 part = 30 ml" note | `estimate.hasPartLine` (any usable line with unit `part`) |
| Open info panel | analytics properties | recipe id from the page, `estimate.state` mapped to snake case, platform from the app |
| Propose script | candidate rows | `ingredients` where `category is not null and strength_reviewed_at is null` |
| Propose script | ABV, role, reason, needsCheck | Haiku output, validated by `ingredientStrengthProposals.ts`, then your review |
| Apply / admin save | `strength_reviewed_at` | `now()` inside the RPC |

**Key invariants**:
- The estimate never shows a number built on an unreviewed or unknown value: any null category, null `abv` on an alcoholic line, or unmeasured alcoholic line gives `insufficient` (AC-2).
- ABV is shown only when every line that adds liquid has a usable volume (`full`).
- `abv` is only ever read for alcoholic categories and `volume_role` only for the others; the write RPCs refuse the wrong field for the category.
- Every intermediate value stays unrounded in ml; rounding happens once, in `formatStrength`.
- One estimator for both apps: neither app computes any part of the estimate itself.
- The dilution rule is `defaultDilutionFor`, never a second table, so the estimate and the batch panel never disagree on defaults.

**Security model**: ABV and volume role are public catalog facts on the publicly readable `ingredients` table; the existing read policies and `fetch_recipe_detail` grants are unchanged. Writes happen only through the two new `security definer` RPCs: the bulk apply is `service_role` only (run by you from a script), and the admin edit checks `user_profiles.is_admin` inside the function. No direct table write grants are added. No personal data is involved; the analytics event holds a recipe id, a state, and a platform. Recipe pages already sit behind the age gate (`ageGate.ts`), and mocktails only users never reach alcoholic recipes, so the estimate adds no new exposure.

**Configuration required**: no new environment variables. The scripts reuse `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `ANTHROPIC_API_KEY` exactly as the allergen scripts do.

**Critical test scenarios**:
- Happy path: a Negroni (1 oz gin at 40, 1 oz Campari at 24, 1 oz sweet vermouth at 16, stirred, orange peel as `garnish`) gives `full`, about 22% ABV, 1.3 standard drinks, 19 g in `en`, and 1.9 drinks in `fr`, verifies **AC-2**, **AC-3**, **AC-4**, **AC-7**
- Top up: 2 oz whisky at 40 plus soda water with a null amount and role `liquid` gives `drinksOnly` with 1.3 drinks (19 g) and no ABV; the same with the soda role null also gives `drinksOnly`, verifies **AC-2**, **AC-4**
- Garnish ignored: a Martini with "1 twist" lemon peel (`garnish`) still gives `full`; a measured "1 cup" of ice (`garnish`) adds no volume, verifies **AC-2**, **AC-3**
- Failure case: one alcoholic line with a null `abv`, or "1 each" Corona, or any line with a null category gives `insufficient`, never a partial number, verifies **AC-2**
- Alcohol free: a recipe whose lines are all non alcoholic categories gives `none` and the page renders nothing, verifies **AC-1**, **AC-2**
- Range: "1 to 2 oz" gin shows a drinks range, and a single value where both ends round the same; a recipe with "1 to 2 oz" gin and "4 to 6 oz" tonic shows an ABV range whose low is below its high, verifies **AC-5**
- Blend and null: a blended recipe with every line measured gives `drinksOnly`; a recipe whose only odd line has a null category gives `insufficient`, never `none`, verifies **AC-2**
- Mocktail and community: the line is hidden with the mocktail view on and on a recipe with a `credit`, verifies **AC-1**
- Auth/permission: a signed in non admin calling `admin_set_ingredient_strength` gets `42501` and nothing changes; `anon` and `authenticated` cannot execute `apply_ingredient_strength`, verifies **AC-10**, **AC-11**
- Data rule: `admin_set_ingredient_strength` with an `abv` on a `citrus` ingredient is refused with `22023`, verifies **AC-9**, **AC-11**

## Build plan

Tracer Bullet: the first task pushes one real recipe (Negroni) through every layer (columns, RPC, shared estimator, web header) on hand set data. The next tasks thicken each segment: every state and the info panel, mobile, the full reviewed seed, the admin edit, and finishing.

1. **Thread**: one migration `supabase/migrations/<ts>_drink_strength_estimate.sql` (the three columns with checks, `fetch_recipe_detail` recreated from the newest definition (today `20261201140000_make_it_mocktail.sql`; search the migrations again before writing) with `abv` and `volume_role` per line, `apply_ingredient_strength`, `admin_set_ingredient_strength` with grants and revokes, and tracer values set by id for the Negroni's gin, Campari, sweet vermouth, and orange peel), with a rollback block in the file's comments. You run it in the dashboard SQL editor. Then regenerate `database.types.ts`, add `abv` and `volumeRole` to `RecipeIngredientDetail` and its mapper, export `dilutionPercent` from `batch.ts`, write `strength.ts` (`estimateStrength`, `formatStrength`, `STANDARD_DRINK_GRAMS`, constants) with `strength.test.ts` covering the scenarios above, and render the `full` line in the web `RecipeDetailHeader` for the Negroni. satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-7**, **AC-9**
2. **Web, every state**: `drinksOnly` and `insufficient` text, ranges, the info panel with `aria-expanded`, hiding under the mocktail view and for community recipes, and print behavior (`print:hidden` on the button and panel). satisfies **AC-1**, **AC-4**, **AC-5**, **AC-6**, **AC-8**
3. **Mobile parity**: the same line and info panel in the mobile `recipe-detail-header.tsx`, reading the mobile mocktail context and locale. satisfies **AC-1**, **AC-4**, **AC-5**, **AC-6**
4. **Reviewed seed**: `ingredientStrengthProposals.ts` with tests, `propose-ingredient-strength.ts`, `apply-ingredient-strength.ts` (wired into `packages/shared` scripts like the allergen pair), a run on all candidates, your review of the file (`needsCheck` rows first), apply, then `strength_coverage_check.sql` returning zeros. satisfies **AC-9**, **AC-10**, **AC-14**
5. **Admin edit**: the Strength field on the admin ingredient page, `setIngredientStrength` in `adminIngredients.ts` with tests for its result mapping. satisfies **AC-11**
6. **Finish**: `strength_info_opened` on both apps, every string in all nine web and mobile locale files, accessible labels, and the contrast check. satisfies **AC-12**, **AC-13**

## Consequences

**Positive**:
- Readers get an honest, labeled sense of strength on every catalog recipe the data can support, and a plain reason when it can't.
- One estimator in `packages/shared` keeps web and mobile identical and unit testable.
- `volume_role` is reusable later (for example, a batch panel ABV or a "light drinks" filter) without new data work.
- Reusing `defaultDilutionFor` means the batch panel and the estimate always agree.

**Negative / tradeoffs**:
- You review roughly 650 rows (about 283 ABVs and about 360 volume roles) before most recipes show a number. Until the seed lands, nearly every recipe shows `insufficient`.
- Volume role is per ingredient, not per line, so an ingredient that is juiced in one recipe and a wedge in another is `liquid` everywhere, and some drinks garnished with it show standard drinks only.
- Blended drinks never show an ABV.
- The batch defaults (stir 20%, shake 25%) are lower than typical measured dilution, so stirred and shaken drinks read a few points stronger than they really are in the glass. That leans cautious, but it is not exact.
- A single ABV per ingredient can't capture market differences (Campari is 24% in the EU, higher elsewhere) or generic names ("Rum"). The `needsCheck` flag points your review there, but the number stays one typical value.
- Recipes with any unmeasured alcoholic line, "each" beer lines included (about 60 recipes), never show an estimate until their measures are fixed.
- The `fetch_recipe_detail` recreate has to start from the latest definition; a stale copy would silently drop the spec 0076 swap fields.

**Neutral**:
- The migration is run by you in the dashboard SQL editor, as with recent features.
- New strings in nine locales on two apps.
- Community recipes are excluded on purpose; turning them on later is a one condition change in AC-1 once their ingredients have reviewed data.

## Follow-up

- [ ] When an ingredient is reclassified across the alcoholic line (spec 0066 reruns), clear its `strength_reviewed_at` so the propose script picks it up again; today the classify script doesn't do this.
- [ ] The 60 recipes with an unmeasured alcoholic line could be fixed by a measure review pass (`reparse-measures.ts`), which would raise coverage.
- [ ] Later candidates, not in this spec: show ABV in the batch panel and party planner, a strength badge on cards, and community recipe pages.
