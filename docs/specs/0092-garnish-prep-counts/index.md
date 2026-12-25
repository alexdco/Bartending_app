# 0092. Garnish prep counts: slice, wedge, twist, sprig, and wheel as counted units

**Date**: 2026-12-13
**Status**: In Progress
**Amends**: [0054](../0054-batch-calculator-v2/index.md) (Consequences: "Whole items with a word stay unscaled by choice"; Follow-up: "Whole items with a word could scale as prep counts later")

Decision history (context, options, rationale): [rationale.md](rationale.md). Verify steps: [verify.md](verify.md).
## Summary

Garnish lines like `1 wedge` or `1 Sprig` show unscaled in the batch panel today, so a 25 serving batch still says `1 wedge`. This spec adds five garnish words (slice, wedge, twist, sprig, wheel) as new counted units, the same way spec 0054 added dash and drop. A batch then reads `25 wedges`, rounded to a whole number, and a range like `2-3 Wheels` reads `50–75 wheels`. The counts also flow into the party planner and the shopping list, and every count word is translated in all nine locales.

## Requirements

**User stories**:
- As a bartender batching a drink, I want `1 wedge` × 25 to read `25 wedges`, so the garnish prep count is done for me.
- As a host planning a party, I want the plan to tell me how many wedges and sprigs to prep across all drinks, and to send that count to my shopping list.

**Acceptance criteria**:
- **AC-1**: The shared parser (`parseMeasure`) recognizes five more counted units, as whole tokens, case insensitive, with one optional trailing dot, under the spec 0035 AC-1 first token rule: `slice`/`slices` as `slice`, `wedge`/`wedges` as `wedge`, `twist`/`twists` as `twist`, `sprig`/`sprigs` as `sprig`, `wheel`/`wheels` as `wheel`. Extra words after the unit are ignored, as for every unit. Must parse: `1 slice` → 1 slice, `1 Slice` → 1 slice, `1/2 slice` → 0.5 slice, `3 Slices` → 3 slice, `2 Wedges` → 2 wedge, `1 twist of` → 1 twist, `1 Sprig` → 1 sprig, `4 Sprigs` → 4 sprig, `1 Wheel` → 1 wheel, `2-3 Wheels` → 2 to 3 wheel. Words after the unit are dropped from the batch display by design (`1 twist of` × 25 reads `25 twists`). The `parseMeasure` docstring and any existing test that expects a garnish line to stay unparsed are updated. Must stay unparsed: `1 Large Sprig` (the unit is not the first word), `1 wedge, to garnish` (the comma stays on the token, as `1 oz, to taste` does today), `2 Fresh leaves`, `1 piece`, `1 cube`, `3 chunks`.
- **AC-2**: Every write path stores the new units through the existing parse: the catalog import (`transform.ts`), custom recipe import, import overrides, the admin save (`admin_upsert_recipe`), saved recipe versions, and `pnpm reparse-measures`. The database accepts `slice`, `wedge`, `twist`, `sprig`, `wheel` in `recipe_ingredients.amount_unit`, `recipe_version_ingredients.amount_unit`, and `shopping_list_items.count_unit`, and in the two functions that hardcode a unit list: `send_party_list` (its `count_unit not in (...)` guard) and `save_my_recipe_version` (its `v_units` array). Saved versions keep writing measure text as `<amount> <unit>` (`2 wedge`, singular and English), as they already do for `2 dash`. The reparse dry run prints per unit counts including the five new units, and a second live run changes zero rows.
- **AC-3**: Batching a garnish line: the count is the stored value × servings, rounded to the nearest whole number (`Math.round`, so ties go up), never below 1. It has no volume: it is not in the total or the dilution base, and it renders in the `counted` state (like `drop`). It reads `<count> <word>` with the plural word for that count and locale (`25 wedges`, `1 slice`). `1/2 slice` × 25 reads `13 slices`. The category of the ingredient never makes a garnish line unscaled (the spec 0054 shooter share rule stays limited to `each`).
- **AC-4**: A garnish range scales its low and high ends separately by the AC-3 rule, and shows through the spec 0054 AC-5 counted range contract: `2-3 Wheels` × 25 reads `50–75 wheels`, the plural word picked by the high end. If both ends round to the same count, it shows as a single count.
- **AC-5**: Garnish lines follow the batch scope presets and the Custom selection exactly as other counted lines do (spec 0054 AC-4), including a Custom checkbox. Under Except citrus a citrus garnish line is excluded; an uncategorized garnish line gets the existing `uncategorized` state under Alcohol only and Except citrus.
- **AC-6**: Outside the batch, garnish lines behave like other counted lines (spec 0054 AC-6): they show their `measure` text in the single serving oz/ml/cl toggle and in Quick Build, never make the toggle appear, and are left out of the parts view ratio. A recipe whose only parsed lines are garnish lines shows no batch control (spec 0054 AC-7: no line adds volume); `hasScalableIngredient` excludes every counted unit with no `COUNTED_UNIT_ML` size (drop, each, and the five garnish units), not a hardcoded pair. The strength estimate treats a garnish line as no alcohol volume.
- **AC-7**: The party planner sums garnish counts per ingredient and per unit, adding each drink's shown (rounded) `computeBatch` count, with a range adding its high end, as it does today for other counted units. It shows each unit (`Lime: 25 wedges · 12 wheels`). Sending a line to the shopping list sends one count, the first in `COUNTED_UNITS` order (`dash`, `splash`, `drop`, `each`, then the garnish units), as it does today for mixed counted units: a Lime used as `1` in one drink and as a wedge in another sends the `each` count (whole limes, the better number to shop with); wedges plus wheels sends wedges. The shopping list shows that count with its plural word.
- **AC-9**: Substitute amount text (Quick Build 86'd swaps and the mocktail version, web and mobile `use-substitute-amount-text.ts`) shows a garnish amount through the same plural count keys, never as `<number> <english unit>`, and rounds the count by the AC-3 rule (whole, floor 1).
- **AC-8**: The plural words for slice, wedge, twist, sprig, and wheel come from the message catalogs in all nine live locales (`en`, `es`, `pt`, `fr`, `ru`, `hi`, `ja`, `ko`, `zh`): web ICU `plural` messages (`countSlice`, `countWedge`, `countTwist`, `countSprig`, `countWheel` beside `countDash`) and mobile i18next plural suffix keys (`slice_one`, `slice_other`, and the `_few`/`_many` forms each locale needs, beside `dash_one`). The batch panel, the party plan, the shopping list, and substitute text all read the same keys. On web that means the count key maps in `batch-result-lines.tsx`, both `use-quantity-text.ts` and `use-substitute-amount-text.ts`, plus `messages.d.ts`, `src/i18n/placeholderMessages.ts` (each key's `value` variable), and the plural forms that `pluralForms.test.ts` checks. A test asserts every `COUNTED_UNITS` member except `each` has a key in every web map and every locale file on both apps. The words are drafted during the build and listed in this spec's verify steps for a native speaker check.

## Decision

**Chosen option**: Option 1: new counted `amount_unit` values.

`slice`, `wedge`, `twist`, `sprig`, and `wheel` become counted units with no volume, scaled to whole counts, and carried everywhere counted units already go.

**Implementation skills**: `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`) · `vitest` (`antfu/skills`, `.agents/skills/vitest/`)

## Feature design

**Data model sketch** (no new tables or columns):
- `recipe_ingredients.amount_unit`: check constraint gains `slice`, `wedge`, `twist`, `sprig`, `wheel`.
- `recipe_version_ingredients.amount_unit`: same five values.
- `shopping_list_items.count_unit`: same five values.
- `amount_max_value` already exists and carries the range high end (spec 0054).
- `units.ts`: `COUNTED_UNITS = ["dash", "splash", "drop", "each", "slice", "wedge", "twist", "sprig", "wheel"]`; `UNIT_SPELLINGS` gains the singular and plural spellings. `COUNTED_UNIT_ML` is unchanged (garnish has no volume). No garnish subset is needed: `roundBatchCount` already rounds every counted unit except `each` to a whole number, floor 1.
- Functions: `send_party_list` and `save_my_recipe_version` are replaced (`create or replace`, from their latest definitions) with the five units added to their hardcoded lists.

**API surface**: no new RPCs or endpoints. `fetch_recipe_detail` and `admin_upsert_recipe` pass the unit through as text; the check constraints, `send_party_list`, and `save_my_recipe_version` are the places that reject unknown values.

| Surface | Change | Errors |
|---|---|---|
| `parseMeasure` (shared) | recognizes the five words | unrecognized text stays unparsed (null) |
| `computeBatch` (shared) | garnish lines in `counted` state with a whole count | none new |
| `toRecognizedUnit` / shopping list `toCountedUnit` | accept the new units (driven by the lists) | an unknown unit still reads as null |
| `hasScalableIngredient` (shared) | excludes counted units with no ml size | none new |
| `send_party_list`, `save_my_recipe_version` (RPCs) | accept the five units | unchanged: other unknown units still raise `22023` |
| Migration | widens three check constraints, replaces the two functions | fails if a row would violate; none can, it only widens |

**Value sourcing**:
| Action | Value produced / displayed | Source |
|---|---|---|
| Parse | unit | the measure's first word after the number, via `UNIT_SPELLINGS` |
| Parse | value, max value | the number or range before the unit (spec 0035, 0054 AC-2) |
| Batch | shown count | stored `amount_value` × servings, `Math.round`, floor 1 (AC-3) |
| Batch | range ends | `amount_value` and `amount_max_value`, each by the AC-3 rule |
| Batch | line state | `counted` (no volume), or `excluded`/`uncategorized` by scope and `ingredients.category` |
| Batch | plural word | message catalog by unit, shown count (range: high end), and locale (AC-8) |
| Party plan | summed count per ingredient and unit | sum of each drink's shown `computeBatch` count (range: high end) |
| Shopping list send | count and `count_unit` | the first entry in `COUNTED_UNITS` order for that ingredient (`each` before garnish) |
| Substitute text | garnish count and word | the substitute's scaled count, AC-3 rounding, plural key (AC-9) |

**Key invariants**:
- A garnish unit never reaches `toMl` and never adds to the total or dilution base.
- The party sum adds each drink's rounded count: every drink's garnish is cut for that drink, so per drink rounding is the honest prep number.
- The shooter share rule applies only to `each`.
- The `COUNTED_UNITS` list, the three DB constraints, the two RPC unit lists, and the per unit count key maps on web and mobile list the same units (the key maps are held to it by the AC-8 test).

**Security model**: unchanged. No new tables, RPCs, or policies; the admin save stays admin only, and users write their own shopping list rows under existing RLS.

**Critical test scenarios**:
- Parser table with every AC-1 example, both must parse and must stay unparsed, verifies **AC-1**.
- `1 wedge` × 25 → count 25, state `counted`, total unchanged; `1/2 slice` × 25 → 13; `1/2 slice` × 1 → 1 (floor), verifies **AC-3**.
- `2-3 Wheels` × 25 → `50–75`, plural by 75; a range whose ends round to the same count shows one count, verifies **AC-4**.
- Except citrus excludes a lime wedge; Everything shows it; a null category sprig is `uncategorized` under Alcohol only, verifies **AC-5**.
- A recipe with only a garnish line and a `1` Lime shows no batch control; the toggle shows `measure` text, verifies **AC-6**.
- Party plan with a lime wedge drink and a lime wheel drink shows both counts and sends wedges; a `1` Lime drink plus a lime wedge drink sends the `each` count; `send_party_list` accepts a `wedge` row, verifies **AC-7**, **AC-2**.
- Saving a recipe version with a `1 wedge` line succeeds, verifies **AC-2**.
- A swap whose substitute is a garnish line reads `2 sprigs` (localized), not `1.5 sprig`, verifies **AC-9**.
- Reparse dry run lists the new units; the second live run changes zero rows, verifies **AC-2**.
- Every locale file has the new keys with the plural forms that locale needs (a key presence test like the existing catalog checks), verifies **AC-8**.

## Build plan

Tracer Bullet: one thin thread (wedge, web batch panel, real catalog data) first, then thicken.

1. **Thread: wedge end to end on web.** One migration that widens all three check constraints to the five units and replaces `send_party_list` and `save_my_recipe_version` with the units added (you run it in the dashboard SQL editor). Add the five units to `COUNTED_UNITS` and the spellings to `UNIT_SPELLINGS`; give `strength.ts` its cases; update the `parseMeasure` docstring. `computeBatch` scales garnish lines to whole counts in the `counted` state. The web batch panel renders `countWedge` (and the other four keys, through the `batch-result-lines.tsx` map, `messages.d.ts`, and `placeholderMessages.ts`) in `en` and `es`. Run `pnpm reparse-measures --dry-run`, then live. Unit tests for the parser table and batch counts, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-5**.
2. **Ranges and the outside batch views.** Range scaling through the counted range contract; change `hasScalableIngredient` to exclude counted units with no ml size; confirm the toggle, Quick Build, and parts view treat garnish as counted; route garnish through the count keys in both `use-substitute-amount-text.ts` files, satisfies **AC-4**, **AC-6**, **AC-9**.
3. **Mobile batch panel.** Count keys (`slice_one`, and so on) in mobile `en` and `es`, rendered in `batch-result-lines.tsx`, satisfies **AC-3**, **AC-4**, **AC-5**.
4. **Party plan and shopping list, web and mobile.** Add the five units to both `use-quantity-text.ts` count key maps; confirm the plan sums per unit and the send carries the garnish `count_unit` through `send_party_list`, satisfies **AC-7**.
5. **All locales.** Draft the five plural words in `pt`, `fr`, `ru`, `hi`, `ja`, `ko`, `zh` on web (`messages/*.json`) and mobile resources, with each locale's plural forms (`ru` needs `_few` and `_many`; `ja`, `ko`, `zh` only `_other`); add the key coverage test; list the words in the verify steps for a native speaker check, satisfies **AC-8**.

## Consequences

**Positive**:
- Garnish prep counts appear in the batch panel, the party plan, and the shopping list from one shared rule.
- About 40 catalog lines start scaling after one reparse.

**Negative / tradeoffs**:
- Nine counted units now each need plural copy in nine locales; a new garnish word later costs a constraint migration plus 9 locales of copy.
- `1 Large Sprig`, `1 wedge, to garnish` (4 lines), and `1 slice, to garnish` stay unparsed until the catalog text is fixed.
- A party plan that uses limes as both wedges and wheels sends only the wedge count to the shopping list; with a bare `1` Lime anywhere, only the lime count.
- The party sum of rounded counts can run slightly over the exact total (12 drinks of `1/2 slice` × 25 sum to 156, not 150).
- Saved versions store `2 wedge` (singular English) as measure text, as they already do for dashes.
- An old app reading a shopping list row with `count_unit = 'wedge'` drops the count silently (`toCountedUnit` reads it as null) until the user updates.
- `25 wedges` is a cut count, not how many limes to buy (that is the deferred "Citrus as a fruit count").

**Neutral**:
- The reparse changes rows only where the measure starts with a number and a garnish word; the dry run lists them before the live run.
- Bar recipe form units (`BAR_FORM_UNITS`) do not change.

## Migration plan

**Strategy**: widen first, then backfill (no flag needed; the change only adds values).
**Phases**:
1. Apply the constraint migration in the dashboard SQL editor. Old clients keep working: `toRecognizedUnit` reads an unknown unit as null, so an old app shows a garnish line as unparsed (its `measure` text), as today.
2. Ship the shared, web, and mobile code.
3. Run `pnpm reparse-measures --dry-run`, review the listed rows, then run it live; a second run changes zero rows.
**Rollback**: set the garnish rows back to null unit (`update recipe_ingredients set amount_unit = null, amount_value = null, amount_max_value = null where amount_unit in ('slice','wedge','twist','sprig','wheel')`), then revert the code. The widened constraints can stay.
**Risks**: a bad catalog split turns into a wrong garnish count; the dry run list is the check before the live run. Mobile builds already in stores show garnish lines unparsed until users update, which matches today's behavior.

## Follow-up

- [ ] Fix the catalog measures that stay unparsed: `1 Large Sprig` (Mint), and the `, to garnish` lines (`1 wedge, to garnish`, `1 slice, to garnish`) so they read `1 wedge` and `1 slice`.
- [ ] Native speaker check of the drafted garnish words in each locale (listed in verify steps during the build).
- [ ] If hosts ask, revisit sending several counts per shopping list row (today: first unit only).
- [ ] Localized plural measure text for saved recipe versions (`2 wedges`, not `2 wedge`), shared with the dash case, if users notice.
- [ ] `leaf`, `piece`, `cube`, `chunk` stay unscaled; add them through the same path if real recipes start using them.
