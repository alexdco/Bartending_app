# Verify: Scale whole items as prep counts · spec 0092 · updated 2026-12-13
_Steps derived from spec 0092 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## Before you start

- [x] Apply `supabase/migrations/20261213120000_garnish_prep_counts.sql` in the dashboard SQL editor → no error → AC-2
- [x] Run `pnpm reparse-measures --dry-run` → the per unit counts list `slice`, `wedge`, `twist`, `sprig`, `wheel`; the listed rows are garnish lines such as `1 wedge` and `2-3 Wheels`, and `1 Large Sprig` and `1 wedge, to garnish` are not among them → AC-1, AC-2
- [x] Run `pnpm reparse-measures` live, then run it live a second time → the second run changes 0 rows → AC-2

## UI / manual

- [ ] Web, `en`: open a recipe with a `1 wedge` lime line and a volume line, set servings to 25, scope Everything → the lime line reads `25 wedges`, with no `≈` hint; the total and the water line are the same as with the wedge line unchecked under Custom → AC-3
- [ ] Web, a recipe with a `1/2 slice` line → 25 servings reads `13 slices`; 1 serving reads `1 slice` → AC-3
- [ ] Web, a recipe with `1 twist of` lemon peel → 25 servings reads `25 twists` (the word "of" is dropped) → AC-1, AC-3
- [ ] Web, the recipe with `2-3 Wheels` → 25 servings reads `50–75 wheels`; 1 serving reads `2–3 wheels` → AC-4
- [ ] Web, scope Except citrus on the lime wedge recipe → the wedge line is excluded; Everything shows it again; Custom shows a checkbox on the wedge line, and unchecking it removes the line → AC-5
- [ ] Web, a garnish line on an ingredient with no category (if one exists) under Alcohol only → it shows the `(uncategorized)` flag and still shows its count → AC-5
- [ ] Web, single serving view of a recipe with a garnish line → the line shows its measure text (`1 wedge`) in oz, ml, and cl alike; Quick Build shows the measure text; the parts view leaves the line out of the ratio → AC-6
- [ ] Web, a recipe whose only parsed lines are garnish and a plain `1` Lime (no volume line) → no batch control → AC-6
- [ ] Web, the strength estimate on a drink with a garnish line → the same value as before the reparse → AC-6
- [ ] Web, switch locale to `es`, `ru`, and `ja` on the 25 serving wedge batch → `25 gajos`, `25 долек`, `25 くし切り` → AC-8
- [ ] Mobile: repeat the wedge, `1/2 slice`, and `2-3 Wheels` batches → the same counts and words as web → AC-3, AC-4
- [ ] Mobile: Except citrus and Custom on the wedge recipe → as on web → AC-5
- [ ] Party plan (web and mobile): add a drink with a lime wedge and a drink with a lime wheel → the merged list shows `Lime: N wedges · M wheels`, each N the sum of each drink's shown count → AC-7
- [ ] Party plan: send that line to the shopping list → the list row shows the wedge count with its plural word, not the wheels → AC-7, AC-2
- [ ] Party plan: a drink with `1` Lime plus a drink with a lime wedge → the send carries the plain Lime count (the `each` count) → AC-7
- [ ] Save a recipe version of a recipe with a `1 wedge` line → it saves; reopening shows the line as `1 wedge` → AC-2
- [ ] Quick Build with an 86'd ingredient whose substitute line is a garnish (or the mocktail version of such a recipe) → the swap reads a whole count with its plural word (`2 sprigs`, never `1.5 sprig`) on web and mobile → AC-9

## Value sourcing

- [x] Parse, unit: a measure whose first word after the number is not a garnish word (`2 Fresh leaves`, `1 piece`) stays unparsed after the reparse → value sourcing "unit"
- [x] Parse, value and max value: `2-3 Wheels` stores `amount_value` 2 and `amount_max_value` 3 in `recipe_ingredients` → value sourcing "value, max value"
- [ ] Batch, shown count: change servings 25 → 26 on `1/2 slice` → the count goes 13 → 13 (12.5 rounds up, 13 stays 13); 27 servings reads 14 → value sourcing "shown count"
- [ ] Batch, range ends: 1 serving on `2-3 Wheels` shows two ends; a range whose ends round alike shows one number → value sourcing "range ends"
- [ ] Batch, line state: the same garnish line under Everything, Except citrus, and Alcohol only gives counted, excluded, and excluded (citrus) → value sourcing "line state"
- [ ] Batch, plural word: `ru` at 1, 3, and 5 wedges reads `1 долька`, `3 дольки`, `5 долек` → value sourcing "plural word"
- [ ] Party plan, summed count: 12 drinks of `1/2 slice` at 25 servings each sum to 156 (12 × 13), not 150 → value sourcing "summed count"
- [ ] Shopping list send: wedges plus wheels on one ingredient sends `count_unit = 'wedge'` (check the row in `shopping_list_items`) → value sourcing "count and count_unit"
- [ ] Substitute text: a swap ratio of 1.5 on `1 sprig` reads `2 sprigs` → value sourcing "garnish count and word"

## Native speaker check (AC-8)

Drafted words, singular / plural (Russian: one / few / many / other). Please have a native speaker confirm each:

| Locale | slice | wedge | twist | sprig | wheel |
|---|---|---|---|---|---|
| es | rodaja / rodajas | gajo / gajos | tira de cáscara / tiras de cáscara | ramita / ramitas | rueda / ruedas |
| pt | fatia / fatias | gomo / gomos | tira de casca / tiras de casca | raminho / raminhos | rodela / rodelas |
| fr | tranche / tranches | quartier / quartiers | zeste / zestes | brin / brins | rondelle / rondelles |
| ru | ломтик / ломтика / ломтиков / ломтика | долька / дольки / долек / дольки | полоска цедры / полоски цедры / полосок цедры / полоски цедры | веточка / веточки / веточек / веточки | кружок / кружка / кружков / кружка |
| hi | स्लाइस / स्लाइस | फांक / फांकें | छिलके की पट्टी / छिलके की पट्टियाँ | टहनी / टहनियाँ | गोल टुकड़ा / गोल टुकड़े |
| ja | スライス | くし切り | ツイスト | 枝 | 輪切り |
| ko | 슬라이스 | 웨지 | 트위스트 | 줄기 | 휠 |
| zh | 片 | 角 | 条果皮 | 枝 | 圆片 |

- [ ] Each locale's words confirmed (or corrected in `apps/web/messages/<locale>.json` and `apps/mobile/src/i18n/locales/<locale>.json`) → AC-8

## Commands

- [x] `pnpm test` → all pass, including `units.test.ts` (garnish parser table), `batch.test.ts` (garnish counts), `substitutes.test.ts`, `reparseMeasures.test.ts`, and both apps' `count-keys.test.ts` → AC-1, AC-3, AC-4, AC-5, AC-6, AC-8, AC-9
- [x] SQL: `select pg_get_constraintdef(oid) from pg_constraint where conname in ('recipe_ingredients_amount_unit_check', 'recipe_version_ingredients_amount_unit_check', 'shopping_list_items_count_unit_check')` → each lists the five garnish units → AC-2
- [x] SQL: `select count(*) from pg_proc where proname in ('send_party_list', 'save_recipe_version') and prosrc like '%''wheel''%'` → 2 → AC-2

## Acceptance-criteria coverage

- AC-1: dry run step, twist step, `units.test.ts`
- AC-2: migration, reparse, recipe version save, shopping list send, the two SQL commands
- AC-3: wedge, `1/2 slice`, twist steps, mobile repeat
- AC-4: `2-3 Wheels` steps, web and mobile
- AC-5: scope and Custom steps, uncategorized step
- AC-6: single serving, Quick Build, parts view, no batch control, strength steps
- AC-7: the three party plan steps
- AC-8: locale switch step, `count-keys.test.ts`, native speaker check
- AC-9: Quick Build swap step, `substitutes.test.ts`
