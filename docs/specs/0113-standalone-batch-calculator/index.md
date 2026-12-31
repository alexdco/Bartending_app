# 0113. Standalone batch calculator

**Date**: 2026-12-31
**Status**: In Progress

## Summary

A batch calculator you open on its own, with no recipe needed. You add ingredient rows (search the catalog or type any name), give each an amount and a unit from the 23 units the database knows, and get the same batch result the recipe page gives: servings, output unit, dilution, and which ingredients to batch. It lives in the mobile Menu (Plan group) and in the web pantry dropdown, works for guests, and keeps your rows as a draft on the device. No database change: the math is the existing shared batch code, fed by rows instead of recipe lines.

## Requirements

**User stories**:
- As a bartender prepping my own or a house recipe, I want to type in ingredients and amounts and batch them, so I don't need the recipe in the catalog first.
- As a bartender, I want the same servings, unit, dilution, and scope controls as the recipe page, so the two calculators give the same answer for the same lines.
- As a bartender, I want my rows kept when I leave and come back, so a half built batch isn't lost.
- As a bartender, I want to copy the result as text, so I can paste it into a prep sheet or message.

**Acceptance criteria**:
- **AC-1**: Mobile: the Menu tab's Plan group lists "Batch calculator" with its own icon (SF Symbol `flask`, Material `science`), after Party; tapping it opens the `/batch` screen. Web: the pantry dropdown (`PantryShoppingSwitcher`) lists "Batch calculator" as a 4th entry after Party plans, linking to `/[locale]/batch`, and the `/batch` page shows the same dropdown in its header with that entry current.
- **AC-2**: The calculator opens with one empty row when there is no draft. "Add ingredient" appends an empty row and is disabled at 30 rows. Each row has a remove button; removing the last row leaves one empty row. "Clear all" asks for confirmation, then resets to one empty row and the default controls.
- **AC-3**: Each row's name field searches catalog ingredients (the existing `search_ingredients`, staples included, 20 results). Picking a result links the row to that ingredient id and its localized name. Typing a name and leaving the field without picking keeps it as a custom ingredient (trimmed, 1 to 80 characters, `maxLength` 80). Tapping a suggestion wins over the blur that the tap causes. Search waits 250 ms after the last keystroke and shows no results for an empty query. Editing a linked row's name text unlinks it back to custom. A linked row keeps the name in the language it was picked in, even after a language change.
- **AC-4**: Each row has a measure dropdown listing all 23 `RECOGNIZED_UNITS` (volume units, `part`, then counted units, in that order); a new row defaults to `oz`. Each unit shows a short label from a new unit label key set (one key per unit, `each` reads "each"), in all nine locales on both apps.
- **AC-5**: The amount field accepts a decimal with `.` or `,` (`1.5`, `1,5`), a fraction (`3/4`, `1 1/2`), a fraction glyph (`½`, `1½`), or a range joined by `-`, `–`, or `to` (`2-3`, `2 – 3`, `1/2 to 3/4`; `or` is not a range here). The whole text must match with finite values. A nonempty value that doesn't parse (`abc`, `1/0`, `2 oz`), or is 0 or less, or a range whose high end isn't above its low end, shows an inline error on that row; that row is left out of the result. On mobile the field uses the `numbers-and-punctuation` keyboard on iOS and the default keyboard on Android, so `/` and `-` can be typed.
- **AC-6**: The controls match the recipe page panel: servings (starts empty, 1 to 500, `validateServings`), output unit (oz / ml / cl / l, default oz), dilution (none / 15 / 20 / 25 / custom 0 to 50%), scope (everything / alcohol only / except citrus / custom), and the "1 part =" size (default 1 oz), shown only when a row uses `part`. Changing the output unit converts the part size through `partSizeInputForUnit`, as the recipe panel does. A method picker (shake / stir / build / blend / layer, starting unset) sets the dilution default through `defaultDilutionFor` and shows the same method hint, until you pick a dilution yourself; changing the method after that keeps your level.
- **AC-7**: Results update live below the rows: every complete row (a name plus a valid amount) renders through `computeBatch` and the result component, with the water line and total, the same as the recipe page for the same lines. Rows with an empty name or empty amount are skipped silently. With no result, the result area shows the first hint that applies, in this order: "Enter a number of servings", "Fix the dilution percent", "Fix the part size", "Add an ingredient with an amount". It never shows a zero total.
- **AC-8**: A catalog row's category comes from `ingredients.category` by id, so "alcohol only" and "except citrus" sort it as on the recipe page. A custom row shows an optional type picker (Spirit / Liqueur / Wine & beer / Citrus / Other). With a type picked, the scopes sort it by that type; without one (or a catalog ingredient whose category is null, still loading, or failed to load), it shows the existing "uncategorized" flag under those two scopes. Picking another ingredient doesn't flicker other rows back to uncategorized.
- **AC-14**: A plain count you typed scales on every row, whatever its category: "2 each" of a spirit, a liqueur, or an untyped row at 10 servings shows 20, never "not scaled". (The recipe page's layered shot rule, spec 0054 AC-4, stays on the recipe page only.)
- **AC-9**: The same ingredient may appear on more than one row; each row batches on its own and has its own checkbox under the custom scope. Under the custom scope every row starts checked, including rows added later; you uncheck the ones to leave out.
- **AC-10**: The rows and every control are saved as a draft on the device (AsyncStorage on mobile, localStorage on web) and restored when the calculator opens again, including after an app restart or a reload. A draft that is corrupt or from an unknown version is discarded without an error, and the calculator opens empty. Nothing is written to the database.
- **AC-11**: In mocktails only mode (the under age mode: `useMocktailsOnly` on mobile and its web twin, not the adult drink filter) the calculator is shown: search lists only mocktail visible ingredients, the type picker leaves out Spirit, Liqueur, and Wine & beer, and the "alcohol only" scope is hidden (a restored draft with that scope falls back to "everything"). Rows restored from an earlier draft that are alcoholic (by catalog or picked type) stay in the list but are left out of the result, with a note on the row.
- **AC-12**: "Copy result" copies the batch as plain text (copy only, no share sheet): a header line with the servings and dilution ("no dilution" when none), one line per included ingredient (name and batch amount or count, plus the "≈" volume when shown; an unscaled line with its typed text), the water line if any, and the total, with amounts and labels in the current locale. Each app builds the lines with the same helpers its result component uses, so the copy matches the screen. A short "Copied" confirmation shows. It is disabled while there is no result.
- **AC-13**: Every new string exists in all nine locales (en, es, pt, fr, ru, hi, ja, ko, zh) on web (`apps/web/messages/*.json`) and mobile (`apps/mobile/src/i18n/locales`). The mobile batch result and control text that is hardcoded English today ("Total", "Water", "uncategorized", "not scaled, adjust manually", "Nothing to dilute", scope and dilution labels) moves into i18next, because the calculator reuses it.

## Decision

**Chosen option**: Option 2: a shared calculator module feeding the existing `computeBatch`, with a local draft.

Rows become `BatchIngredientInput` values in a new pure module, `packages/shared/src/batchCalculator.ts`. The apps own only the UI, the search, the category lookup, and the device storage.

**Implementation skills**: `vitest` (`antfu/skills`, `.claude/skills/vitest/`) · `react-native-best-practices` (`callstackincubator/agent-skills`, `.claude/skills/react-native-best-practices/`) · `nextjs-app-router-patterns` (`wshobson/agents`, `.claude/skills/nextjs-app-router-patterns/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch** (device only, no table, no migration):

`BatchCalculatorDraft` (one per device, key `batch-calculator-draft`):
| Field | Type | Notes |
|---|---|---|
| `version` | `1` | literal; any other value discards the draft |
| `rows` | `readonly BatchCalculatorRow[]` | 1 to 30 |
| `servings` | `string` | the raw input text, as the panel keeps it |
| `unit` | `BatchUnit` | default `oz` |
| `scope` | `BatchScope` | default `everything` |
| `customExcludedRowIds` | `readonly string[]` | row ids you unchecked under `custom`; every other row (including new ones) is checked. The custom set passed to `computeBatch` is all row ids minus these. Removing a row drops its id here too |
| `method` | `RecipeMethod \| null` | default null |
| `dilutionLevel` | `DilutionLevel` | default from `defaultDilutionFor(method)` |
| `dilutionPicked` | `boolean` | true once you choose a level; stops the method default and hint |
| `customDilution` | `string` | raw input |
| `partSize` | `{ input: string; unit: PartSizeUnit }` | default `{ input: "1", unit: "oz" }` (from `DEFAULT_PART_SIZE.oz`); an output unit change converts it through `partSizeInputForUnit` and `partSizeUnitFor` |

`BatchCalculatorRow`:
| Field | Type | Notes |
|---|---|---|
| `rowId` | `string` | random id made on the client (`crypto.randomUUID` on web, `expo-crypto` `randomUUID` on mobile); unique per draft |
| `name` | `string` | the text in the field |
| `ingredientId` | `string \| null` | set only when picked from search |
| `customCategory` | `IngredientCategory \| null` | custom rows only; ignored when `ingredientId` is set |
| `amount` | `string` | the raw input text |
| `unit` | `RecognizedUnit` | default `oz` |

The catalog category is not stored in the draft. It is read fresh by id, so a reclassified ingredient sorts correctly.

**State transitions**: none (a draft is just saved over).

**API surface** (pure functions in `packages/shared/src/batchCalculator.ts`, plus one read):
| Function | Inputs | Outputs | Auth | Key errors |
|---|---|---|---|---|
| `parseBatchAmount(raw)` | `string` | `{ ok: true; value: number \| null; maxValue: number \| null }` or `{ ok: false }` | n/a | empty gives `value: null`. It replaces a decimal comma with a dot, then runs the `units.ts` number grammar (`parseLeadingNumber` and the range separator, exported) and requires an empty rest, finite values, value > 0, and maxValue > value. `-`, `–`, and `to` join a range; `or` does not. Anything else gives `ok: false` |
| `toBatchInputs(rows, categories, mocktailsOnly)` | rows, `ReadonlyMap<ingredientId, IngredientCategory \| null>` | `BatchIngredientInput[]` for complete, valid rows; `ingredientId` = `rowId`; `measure` = the typed amount and unit label, so an unscaled line still shows what you typed. Under mocktails only mode, alcoholic rows are dropped and reported back as a set of row ids for the row note (AC-11) | n/a | none (incomplete rows are dropped) |
| `computeBatch(inputs, { ...options, countsAlwaysScale: true })` | a new optional `BatchOptions.countsAlwaysScale` (default false) in `batch.ts` | when true, `isShooterShare` is skipped, so `each` counts scale for any category (AC-14); the recipe page leaves it unset | n/a | none |
| `readBatchCalculatorDraft(raw)` | `string \| null` | `BatchCalculatorDraft \| null` | n/a | bad JSON, an unknown version, or an invalid field gives null |
| `emptyBatchCalculatorDraft(newRowId)` / `addRow` / `removeRow` / `updateRow` | draft plus change | a new draft (never mutated) | n/a | `addRow` at 30 returns the same draft |
| `fetchIngredientCategories(client, ids)` | Supabase client, `readonly string[]` | `Map<string, IngredientCategory \| null>` | anon or signed in (RLS `ingredients_select using (true)`) | a Supabase error is thrown into TanStack Query, so the query errors and rows show uncategorized |

App hooks (per app, folder `batch-calculator/`): `useBatchCalculatorDraft` (load, debounced save at 300 ms, clear) and `useIngredientCategories(ids)` (TanStack Query, key `["ingredients", "categories", sortedIds]`, a long `staleTime`, `placeholderData: keepPreviousData` so other rows keep their category while a new pick loads; offline or on error, rows with no known category show uncategorized). Search reuses each app's `useIngredientSearch(query, { includeStaples: true })` behind a 250 ms debounce. Dilution state reuses `initialDilutionState`, `pickDilution`, and `dilutionHintMethod` with the fixed id `"batch-calculator"` in place of a recipe id. Copy text: each app adds `batchCopyText(result, header)` beside its result component, built from the same line formatting helpers the component renders with (so web ICU plurals and mobile i18next plurals each stay in their own app); `navigator.clipboard.writeText` on web, `expo-clipboard` on mobile.

**Value sourcing**:
| Action | Value produced / displayed | Source |
|---|---|---|
| Menu item and dropdown entry (AC-1) | label, icon, route | new i18n key `batchCalculator.title`; icon decided here; route `/batch` |
| Search a row (AC-3) | results, localized names | `search_ingredients` RPC via `searchIngredients`, locale from the app, `mocktailsOnly` from the mode hook |
| Measure dropdown (AC-4) | 23 units and their labels | `RECOGNIZED_UNITS`; labels from a new `batchCalculator.units.<unit>` key per unit (23 keys, nine locales, both apps); the existing plural count keys stay for result lines only |
| Row amount (AC-5) | value, maxValue | `parseBatchAmount(row.amount)` |
| Row category (AC-8) | category | catalog row: `ingredients.category` via `fetchIngredientCategories`; custom row: `row.customCategory` |
| Batch lines, water, total (AC-7) | display strings | `computeBatch(toBatchInputs(...), options)`; options from the draft fields; locale from the app |
| Method default and hint (AC-6) | dilution level, hint | `defaultDilutionFor(draft.method)`, `dilutionHintMethod` logic on `dilutionPicked` |
| Draft restore (AC-10) | every field | device storage key `batch-calculator-draft`, read through `readBatchCalculatorDraft` |
| Copy text (AC-12) | header, lines, total | each app's `batchCopyText`, using its result component's line helpers and message catalog |
| Blocked result hint (AC-7) | which hint | derived: `validateServings`, `validateCustomDilutionPercent`, `validatePartSize`, then the complete row count, checked in that order |
| Mocktails mode (AC-11) | hidden scope, limited types and search, row notes | `useMocktailsOnly()` (web `age-gate/age-gate-store.ts`, mobile `mocktails/mocktails-context.tsx`), the under age mode only |

**Key invariants**:
- Each row's `rowId` is unique and is the `ingredientId` passed to `computeBatch`, so duplicate catalog ingredients never collide (AC-9).
- A draft is never mutated in place; every change returns a new draft.
- Amounts stay unrounded until `computeBatch` formats them (the spec 0035 rule); the calculator adds no rounding of its own.
- Rows ≤ 30; servings and dilution limits are the existing shared validators, not new numbers.
- Under mocktails only mode, the scope passed to `computeBatch` is never `alcohol_only`.

**Security model**: public, no sign in. The only network calls are reads that guests already make (`search_ingredients`, a select on `ingredients`). Drafts stay on the device and hold no personal data. No RLS change.

**Configuration required**: none.

**Critical test scenarios**:
- Happy path: three rows (2 oz gin, 3/4 oz lemon, 1-2 dash bitters), 10 servings, stir, oz: lines, water at 20%, and total equal `computeBatch` on the same `BatchIngredientInput`s, verifies **AC-5**, **AC-6**, **AC-7**
- Scope: a custom row typed Citrus is excluded by "except citrus"; an untyped custom row shows uncategorized; a catalog row uses its DB category, verifies **AC-8**
- Counts: "2 each" on an untyped custom row and on a Spirit row at 10 servings both show 20; the same line on the recipe page panel still follows the shooter rule, verifies **AC-14**
- Duplicates: the same catalog ingredient on two rows, custom scope, unchecking one leaves the other; a row added after that is checked, verifies **AC-9**
- Blocked: empty servings shows "Enter a number of servings", not a total, verifies **AC-7**
- Failure case: `1/0`, `abc`, `0`, and `3-2` each show the row error and are left out; a corrupt or `version: 2` draft opens an empty calculator, verifies **AC-5**, **AC-10**
- Limits: the Add button is disabled at 30 rows; removing the only row leaves one empty row, verifies **AC-2**
- Mocktails only: no alcohol only chip, the type picker has no Spirit, and a restored `alcohol_only` draft runs as everything, verifies **AC-11**
- Copy: the text for the happy path batch matches a fixed string in en and fr (decimal comma), verifies **AC-12**
- Auth/permission: a guest with no account opens and uses the calculator end to end; nothing is written to Supabase, verifies **AC-1**, **AC-10**

## Build plan

Tracer Bullet: one thin row through shared code, web, and mobile first, then thicken.

1. Shared core: `batchCalculator.ts` with draft types, `emptyBatchCalculatorDraft`, `addRow`, `removeRow`, `updateRow`, `parseBatchAmount` (the `units.ts` number and range grammar, exported rather than copied), `toBatchInputs`, and `readBatchCalculatorDraft`; `countsAlwaysScale` in `computeBatch`; beside tests; export from `index.ts`, satisfies **AC-2**, **AC-5**, **AC-9**, **AC-10**, **AC-14**
2. Thin thread on web: `/[locale]/batch` page, a 4th switcher entry, one row (custom name, amount, unit dropdown), servings and unit, live result through `BatchResultLines`, satisfies **AC-1**, **AC-4**, **AC-7**
3. Thin thread on mobile: a `/batch` stack screen, the Menu `batch` item in the Plan group with its icon and route, the same one row thread through the mobile `BatchResultLines` (moving its hardcoded English into i18next first), the amount keyboard per AC-5, satisfies **AC-1**, **AC-4**, **AC-5**, **AC-7**, **AC-13**
4. Rows and search on both apps: Add ingredient (cap 30), remove, Clear all with confirmation, search linking with `includeStaples: true`, unlinking on edit; `fetchIngredientCategories` plus `useIngredientCategories`; the custom type picker, satisfies **AC-2**, **AC-3**, **AC-8**, **AC-9**
5. Full controls on both apps: dilution, method picker and hint, scope chips and custom checkboxes (excluded ids), part size and its unit conversion, the blocked result hints; mocktails only rules and row notes, satisfies **AC-6**, **AC-7**, **AC-9**, **AC-11**
6. Draft persistence on both apps: `useBatchCalculatorDraft` over localStorage and AsyncStorage, debounced save, discard on a bad read, satisfies **AC-10**
7. Copy result: `batchCopyText` in each app beside its result component, with tests; a copy button (web Clipboard API, mobile `expo-clipboard`) with a Copied confirmation, satisfies **AC-12**
8. Strings: every new key (including the 23 unit labels and the moved mobile batch strings) in all nine locales on both apps, satisfies **AC-4**, **AC-13**

## Consequences

**Positive**:
- One batch engine: the calculator and the recipe page can't disagree, and fixes to `batch.ts` reach both.
- No migration, no RLS change, no new backend surface.

**Negative / tradeoffs**:
- One draft per device: you can't keep two batches at once, and the draft doesn't follow you across devices or survive clearing site data.
- The controls block (servings, unit, dilution, scope, part size) now exists in three places per app (recipe panel, party plan, calculator) unless step 5 pulls it out into a shared component; leaving it duplicated risks drift.
- Custom rows sort by your own type pick, so a wrong pick puts a line under the wrong scope without warning.
- A second category round trip after each pick; until it returns, a catalog row briefly reads as uncategorized under the two category scopes.

**Neutral**:
- Mobile adds `expo-clipboard` (a new native module, so the custom dev client needs a rebuild). Row ids on mobile use the already installed `expo-crypto` (`randomUUID`).
- `batch.ts` gains one option, `countsAlwaysScale`, which only the calculator sets; the recipe page's behavior is unchanged.
- The mobile recipe page batch panel picks up the localized strings moved for AC-13, a small visible change outside the calculator.
- The 23 unit dropdown includes units bartenders rarely type (`gal`, `qt`, `dl`); they cost nothing and match the DB.

## Follow-up

- [ ] Start from a recipe: copy a recipe's lines into the calculator to edit (not in this version).
- [ ] Consider pulling the shared batch controls out of the recipe panel into one component per app during step 5, so all three batch surfaces stay in step.
- [ ] `posthog-instrumentation`: if usage matters, a `batch_calculator_used` event (row count and unit only), which you left out of this version.
