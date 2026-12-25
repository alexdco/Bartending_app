# 0096. Strength data upkeep: rationale

## Context

Spec 0078 shipped a strength estimate built on reviewed data: an `abv` on each alcoholic ingredient, a `volume_role` on the rest, and the measured amounts on each recipe line. It left two gaps on purpose (its Follow-up). First, when an ingredient is reclassified across the alcoholic line, its stored value stops being read, but its `strength_reviewed_at` stamp stays set, so the propose script never picks it up again. Worse, the estimator reads `abv` whenever it is not null, so if the category later flips back, an old number comes back to life without anyone checking it. Categories change through the classify script (spec 0066 reruns), the admin ingredient page, and migrations.

Second, recipes with an unmeasured alcoholic line always show "Not enough data". A live query on 2026-12-16 found 69 such lines in 57 catalog recipes (inventory below). They are not one problem. Some are parser gaps any recipe could hit (`⅙ oz`, a bare `Dash`). Some name a container whose size depends on the product (a Corona bottle, a wine bottle, a fifth). Some are proportions of a layered shot (`1/3`). Some are sparkling top ups whose amount depends on the glass. A few are broken imports, where the measure sits in the ingredient name or the ingredient itself is wrong.

Measures are shown to readers, translated per locale (`recipe_ingredient_translations`), scaled by the batch panel, and reparsed by `reparse-measures.ts`, which rebuilds amounts from measure text. Catalog recipes are import owned until an admin edit locks them (spec 0056). Any fix has to survive a reparse and an import rerun, and keep the "a person checked it" guarantee spec 0078 rests on.

The workspace is the shared package plus Supabase, with small UI touches on web and mobile. The build approach is Tracer Bullet (root `AGENTS.md`).

## Options considered

### Option 1: Script side clearing and hand edits

The classify script clears the stamp when it writes a category that crosses the line. The 57 recipes are fixed by hand in the admin recipe editor, and recipes that can't be fixed stay `insufficient`.

**Pros**:
- No migration, no new RPC.
- Uses tools that already exist.

**Cons**:
- Admin category edits and future migrations would still leave stale values.
- About 60 manual edits with no record of the decisions, and admin saves drop all of that recipe's measure translations.
- Readers can't tell "not reviewed yet" from "truly has no fixed amount".

### Option 2: Trigger, parser upgrade, reviewed fix file, line mark (chosen)

A database trigger clears the strength fields on any cross line change. General patterns go into the shared parser; line specific fixes go through a reviewed file and an in place, all or nothing RPC that locks the recipes and drops only the changed lines' translations. Lines with no fixed amount get a reviewed timestamp that the estimator turns into its own state.

**Pros**:
- No writer can forget to clear, today or later.
- Parser fixes help community recipes and future imports too.
- Every decision is in a committed file, so it is reviewable and repeatable.
- Readers get an honest reason instead of "Not enough data".

**Cons**:
- A migration, an RPC, two scripts, and new strings in nine locales on two apps.
- Bracketed lines show as converted amounts, so "bottle" and "top up" wording leave the page.
- Admin saves still drop marks.

### Option 3: A container unit with default sizes

Add a `bottle` unit with defaults (355 ml beer, 750 ml wine), a parser rule for a bare fraction as a share of a 45 ml shot, and treat top ups as fixed defaults.

**Pros**:
- Mostly automatic, with little review work.
- Keeps "bottle" on the page.

**Cons**:
- Beer and wine share the `wine_beer` category, so the default needs name matching; a new unit touches the unit toggle, batch panel, and shopping list.
- The fraction rule is wrong where fractions don't add up to 1 (B-52 is 1/3 + 1/3 + 1/4) and would change community recipes silently.
- Defaults are unreviewed numbers feeding the estimate, against spec 0078's guarantee.

### Option 4: Strength only volumes

Store reviewed volumes in separate strength only columns on the line and leave measures, amounts, and display untouched.

**Pros**:
- Recipe pages and the batch panel look exactly as today.
- No translation churn and no recipe locking.

**Cons**:
- Two sources of truth for one line's amount, which can disagree with the measure text.
- A second parse path and more columns to keep in sync through admin saves.
- The batch panel and shopping list gain nothing.

## Rationale

The trigger wins because the problem is a rule about the data, not about one writer. Three writers change categories today, and any new one would have to remember the rule. A `BEFORE UPDATE OF category` trigger costs one function and covers all of them. Clearing both values, not just the stamp, matters because the estimator reads `abv` whenever it is set: leaving it would let a later flip back revive a number nobody checked. A null category counts as a crossing because `is_alcoholic_category(null)` is true by design (fail closed), and clearing there is never harmful. Clearing on every category change was considered and set aside: a move within one side (Gin relabeled from spirit to liqueur, Lime from citrus to other) doesn't change the product, so its ABV or role is still right, and the estimator reads the same field either way. Clearing there would only send correct values back for review. Because the trigger only acts on future changes, the migration also backfills any wrong side values that already exist.

For the measures, the inventory shows a mix of general and line specific problems, so the fix is a mix too. General patterns belong in the parser so every recipe benefits. Everything that needs judgment (a product's bottle size, a shot glass, a flute) is written by a person as a measure with a bracketed volume, then parsed by the same shared parser. That keeps one source of truth (the measure text), survives any reparse, and keeps spec 0078's guarantee that every number rests on reviewed data. The dual volume rule needs one metric side and one non metric side (decided during the build, 2026-12-16): a slash between two volumes is only safe to read as "the same amount, written twice" when the two sides are in different measuring systems (`70ml/2fl oz`). `1 oz/2 shots` names two different pours in the same system, so it reads as a choice, like `1 oz or 2 shots`, and stays null. Requiring both units to be volumes alone, as first written, would have read it as 1 oz and contradicted the spec's own negative test. Only one live line (`70ml/2fl oz`) uses the pattern today. The in place RPC avoids `admin_upsert_recipe`'s delete and reinsert, which would drop every translation on the recipe, and locking stops an import from undoing the fix.

The mark lives on the line because the line is what blocks the estimate. An admin save that rewrites lines dropping the mark is the honest outcome: a changed recipe should be checked again. The cost of Option 2 is the visible wording change on bracketed lines. You chose converted amounts over a stored display flag, which would have touched every measure write path. The flag stays a Follow-up if the wording turns out to matter.

## Evidence: unmeasured alcoholic lines (live, 2026-12-16)

Recipes with a null `credit`, alcoholic category, and no usable volume: 69 lines in 57 recipes.

| Group | Lines | Examples | Handled by |
|---|---|---|---|
| Parser gaps | about 20 | `⅙ oz` (Corpse Reviver No. 2, Vieux Carré, Aromatic Chichibu, Tatami), bare `Dash` (Manhattan, Pisco Sour, Planter's Punch), `70ml/2fl oz` (Dirty Martini), `1 fifth`, `2 measures`, `1/4 glass` | AC-2 rules, else the review file |
| Bottles and cans | about 10 | Corona `1` (Buccaneer), `1 bottle` (Campari Beer, Limona Corona, Sangria, Wine Punch), `2 bottles` (Sweet Sangria), `3/4 bottle` (Lunch Box), `mikey bottle` (Rum Punch) | bracketed volume |
| Layered shot fractions | about 15 | `1/3` (ABC, B-52), `1/4` (Bubble Gum), `2/5` (Moranguito), `1/2` | bracketed volume |
| Sparkling top ups | about 11 | `Chilled` (Mimosa), `Top up` (Russian Spring Punch, Barracuda), `To Top`, `Top`, `Fill with` (Irish Russian) | bracketed range |
| Empty or broken imports | about 13 | no measure (Dirty Nipple, Lone Tree Cooler, Cafe Savoy, Zoksel), measure in the name (`–4 Drops Angostura Bitters`, `⅙ Oz Absinthe (...)`, `Spoonfuls Fernet-Branca (...)`), wrong ingredient (Wormwood `1 Fresh`), `Float Bacardi` | review file (`measure`, `noMeasure`) or `adminEdit` |
