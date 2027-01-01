# 0113. Standalone batch calculator: rationale

## Context

The only batch tool today is the recipe page panel (specs 0022, 0035, 0054), and the party planner batches several catalog recipes. Both need a recipe in the catalog. Bartenders often batch drinks that aren't there: a house spec, a riff, a recipe from a book. Today they do that by hand.

The batch math is already in `packages/shared/src/batch.ts`. `computeBatch` takes plain `BatchIngredientInput` values (name, amount, max amount, unit, category), not recipe rows. The parser in `units.ts` already reads fractions, glyphs, and ranges, and `RECOGNIZED_UNITS` is exactly the 23 units the `recipe_ingredients.amount_unit` check allows.

Forces: guests must get the full experience on the device (scope header). Every non UI piece belongs once in `packages/shared` (AGENTS.md). The two category scopes need an ingredient category, but `search_ingredients` returns only id and name. Live SQL changes go through the dashboard by hand, which makes a migration costly to ship.

## Options considered

### Option 1: Reuse the recipe page panel with fake recipe lines

Turn the rows into `RecipeIngredientDetail` objects and mount the existing `BatchPanel`.

**Pros**: almost no new UI code.
**Cons**: the panel is built around a recipe id (dilution state syncs by recipe id, the unit follows the single serving toggle, the mocktail line keys), so fake ids leak into those. Row editing still has to be built anyway.

### Option 2: A shared calculator module feeding `computeBatch`, with a local draft (chosen)

A new pure module turns draft rows into `BatchIngredientInput`s. Each app builds the row editor and controls and reuses `BatchResultLines` for output.

**Pros**: the same math and output as the recipe page; the logic is pure and tested once; no backend change.
**Cons**: a third copy of the controls block per app unless it gets pulled out; one draft per device.

### Option 3: Saved batches in the database

A `saved_batches` table with RLS, named batches, sync across devices.

**Pros**: several batches, and they follow a signed in user to other devices.
**Cons**: a migration run by hand, RLS, idle guest cleanup to extend, and more UI. You chose a local draft for this version.

## Rationale

Option 2 keeps one batch engine, which spec 0035 showed matters: correctness bugs were fixed once in `batch.ts`, and the calculator inherits those fixes. Building the input adapter in shared code follows the AGENTS.md rule and makes the row parsing testable without a UI. Option 1 saves UI work but couples the calculator to recipe specific state. Option 3 is the right later step only if people want several batches.

Calls made here, with the runner up for each:
- **Row id as the batch id.** `computeBatch` keys custom selection by `ingredientId`, so the row id goes in that slot. That makes duplicates safe (AC-9). Runner up: blocking duplicates, which you declined.
- **Amount parsing reuses the `units.ts` grammar** (exported helpers, not a copy, with the comma decimal added). Runner up: building `"<amount> oz"` and calling `parseMeasure`, which is hacky and drops `1,5`.
- **Category fetched fresh, not stored in the draft**, so a reclassified ingredient sorts correctly. Runner up: caching it in the draft, which can go stale.
- **The method starts unset (dilution none)**, so nothing is assumed about a drink the app has never seen. Runner up: starting at shake, which is a guess.
- **Typed counts always scale** (`countsAlwaysScale`). The layered shot rule exists because a catalog "1" spirit is usually a share of a shot glass. In the calculator, you typed the count on purpose. Runner up: forcing a unit other than `each`, which makes "2 egg whites" awkward.
- **Custom scope stores unchecked rows, not checked ones**, so a row added later is in the batch by default. Runner up: storing checked ids, which quietly drops new rows.
- **Copy text built per app**, because web (ICU) and mobile (i18next) format plurals differently. Runner up: a shared formatter with a count callback, which adds an abstraction for one caller per app.
- **A 300 ms debounced save**, so storage isn't hit on every keystroke. Runner up: saving on blur, which loses edits if the app is killed.
- **Icon: `flask` and `science`**, which read as measuring and mixing, and don't clash with Party's `party.popper` or Shopping's `checklist`.
