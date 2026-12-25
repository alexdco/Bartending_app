# 0092. Garnish prep counts: rationale

The decision record behind [index.md](index.md).

## Context

Spec 0054 made dashes, splashes, drops, and bare numbers scale in the batch panel, but left whole items with a word unscaled by choice. In the live catalog about 45 unparsed lines use a garnish word: `slice` (23, including `1/2 slice`), `sprig` (17), `twist of` (12), `wedge` (7), and `wheel` (1, plus the range `2-3 Wheels`). Prepping garnish for a batch is exactly where a bartender wants the multiplication done for them.

Forces:
- `amount_unit` already mixes volume, ratio, and count meanings, and every reader branches on `isCountedUnit` (spec 0054). The party planner batches each drink through the same `computeBatch` ("batch maths never forks"), and it sends counts to `shopping_list_items.count_unit`, whose check constraint allows only `dash`, `splash`, `drop`, `each`. `recipe_version_ingredients.amount_unit` has its own check too.
- A half garnish (`1/2 slice`) is real, but a prep count of `12.5 slices` is not something you can cut.
- Garnish is mostly citrus, so the batch scope presets (Except citrus, Alcohol only) decide whether it shows.
- Every new piece of copy must be localized in nine locales (spec 0054 AC-13), with plural forms per locale.

Leaving this undecided keeps garnish as the one common recipe line a batch can't scale.

## Options considered

### Option 1: New counted `amount_unit` values (chosen)
Add the five words to `COUNTED_UNITS` with no ml size, and widen the three check constraints.

**Pros**: one field says the unit, as for dash and drop; every reader already branches on counted units (only `strength.ts` is an exhaustive switch the compiler checks; the key maps and branches are covered by a test, AC-8); the party plan and shopping list get it through the shared math.
**Cons**: three constraint migrations; the unit list grows to nine counted words, each needing nine locales of plural copy.

### Option 2: Store `each` plus a new `count_word` column
Keep the unit `each` and put the word in a new nullable column.

**Pros**: the unit list stays short; a future word needs no constraint change.
**Cons**: every reader needs two fields to know what a line counts; the `each` shooter share rule and the `0.5` rounding would need a garnish exception; the shopping list needs a second column too.

### Option 3: Parse the word from `measure` on the client
No data change; clients read the garnish word from the text at batch time.

**Pros**: no migration.
**Cons**: spec 0054 rejected this for the same reason: it duplicates parsing at read time in every client, and the party plan and shopping list can't carry a unit that isn't stored.

## Rationale

This is the path spec 0054 already took and shipped for dash and drop, so the only new idea is which words count. Storing the unit in `amount_unit` keeps one source of truth that the party planner and shopping list already understand, which matters because garnish is the line a party host most needs summed. Whole number rounding with ties up matches the dash and drop rule; with real catalog values (whole numbers and `1/2`) it never cuts short, so a separate "always round up" rule adds nothing. Keeping the first token rule means a few lines (`1 Large Sprig`, `1 wedge, to garnish`) stay unparsed, which is cheaper to fix in the catalog than to loosen a parser rule every unit shares.
