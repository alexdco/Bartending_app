# 0066. Wine, beer, and sake ingredient category: rationale

## Context

Spec 0022 added a Haiku classified `category` on `ingredients` (spirit, liqueur, citrus, other) to drive the batch calculator. Three later features reused that column to answer a different question: does this ingredient contain alcohol? Mocktails only mode (spec 0063) uses it in two views, substitutes (spec 0065) uses it in the bar snapshot function and in `pickSubstitutes`, and the batch calculator uses it for the "alcohol only" scope. Each one hard codes its own `('spirit', 'liqueur')` list, five copies in all.

The classifier prompt never names wine, beer, cider, sake, or mead, so Haiku guessed. A live read only check on 2026-11-28 (below) shows the result. Champagne and Prosecco are `spirit`, White Wine and Port are `liqueur`, and Red Wine, Beer, Lager, Corona, and Cider are `other`, which every alcohol check reads as alcohol free. Another 110 ingredients, used by 53 recipes, have no category at all. They come from custom recipe and community submission inserts that run before any classification, and the features disagree on them: the mocktail views treat null as safe, while substitutes and batch treat it as alcohol.

No mocktail safe recipe uses any of these rows today, so nobody has been shown alcohol yet. That is luck, not design. One community recipe marked non alcoholic with a splash of prosecco, or one approved submission with a new beer, would pass mocktails mode, and the next alcohol aware feature (the ABV estimate) would inherit the same gap. This is a GA feature that guards visitors under the legal drinking age, so it has to fail in the safe direction.

The workspace is repo wide: `packages/shared` (rule, classifier), `packages/import-job` (overrides), `supabase` (constraint, helper, views, function), and both apps through the shared code. Migrations are applied by hand in the dashboard SQL editor. Installed mobile builds carry their own copy of the shared code and update through EAS Update.

### Evidence: live data on 2026-11-28

Category counts: null 110, citrus 27, liqueur 98, other 197, spirit 72.

| Category | Rows matching wine, beer, cider, sake, fortified wine, or bitters names |
|---|---|
| `spirit` | Champagne, Prosecco, Guinness Stout, Sparkling Wine (suggested Amount To Top), Root Beer Vodka (correct, it is vodka) |
| `liqueur` | White Wine, Sherry, Fino Sherry, Port, Ruby Port, Lillet, Lillet Blanc, vermouths, bitters |
| `other` | Red Wine (9 uses), Wine (3), Beer (6), Lager (2), Corona (2), Cider, Apple Cider, Warmed; soft drinks correctly `other`: Ginger Ale, Ginger Beer, Root Beer |
| null | Champagne (or Dry Sparkling Wine), Sparkling Wine, Shiner Ruby Redbird Beer, Celery Bitters, Jamaican Jerk Bitters, five Noilly Prat or Dolin vermouths |

Recipes that are mocktail safe today and use any of the rows above: 0. Recipes that are mocktail safe today and use a null ingredient: 0. Staples (Ice, Water) are both `other`.

Hard coded alcoholic lists: `packages/shared/src/batch.ts` (`ALCOHOL_CATEGORIES`), `packages/shared/src/substitutes.ts` (`ALCOHOLIC_CATEGORIES`), `mocktail_safe_recipes` and `mocktail_visible_ingredients` (20261119140000), `fetch_bar_service_data` (20261123130000).

## Options considered

### Option 1: Fix the prompt and rerun the classifier

Name wine, beer, cider, and sake in the prompt as `other`'s exceptions, add the new value, run `classify-ingredients --all`, and add the value to each of the five lists.

**Pros**:
- Smallest change, no new shared module or SQL function.
- Every row is labeled by the same prompt.

**Cons**:
- Keeps five lists that the next category or feature must remember to update, which is how this bug happened.
- A full rerun can flip unrelated rows at random (citrus versus other changes the batch "except citrus" scope), and the result differs between runs.
- Leaves the null disagreement in place: mocktails would still treat unclassified ingredients as safe.
- Nothing stops a later `--all` run from undoing a hand fix.

### Option 2: One shared rule, fail closed, reviewed reclassification

Add `wine_beer`, one TS rule and one SQL helper that both count null as alcohol, replace the five lists, fix known rows through a reviewed overrides list that the classifier honors, classify only the nulls, and ship the code before the data.

**Pros**:
- One definition of "alcoholic" in each language, pinned to each other by identical truth tables.
- Fails closed on null and on unknown values, which suits an under age safety feature.
- The fix produces the same result every time, can be reviewed as a diff, and survives reruns.
- No change to payload shapes, so no client cache busting.

**Cons**:
- More moving parts in one feature: a module, a helper, two migrations, a schema key, a classifier option.
- Unclassified new ingredients hide alcohol free community recipes from mocktails mode until the next run.
- Two encodings of the rule remain (TS and SQL), kept in step by tests rather than by construction.

### Option 3: Server computed alcohol flag

Add an `is_alcoholic` boolean per ingredient to `fetch_recipe_detail` and `fetch_bar_service_data`, so clients never read categories for alcohol at all.

**Pros**:
- Old mobile binaries get the right answer with no update.
- Only SQL encodes the rule.

**Cons**:
- Changes two payload shapes and needs cache busters on both apps.
- Batch still needs categories for "except citrus" and shooter shares, so the client keeps a category model anyway.
- More work than the problem needs, given that EAS Update is already set up (spec 0040).

### Option 4: Split `wine` and `beer` categories

The same as Option 2, but with two new values instead of one.

**Pros**:
- More precise labels for a future feature that cares about the difference.

**Cons**:
- No feature today tells wine from beer, and the ABV estimate will read per ingredient ABV rather than category.
- Haiku must draw lines nobody uses (sake, mead, cider), and every list gains two values.

## Rationale

The root cause is not a missing prompt word but duplicated policy: an alcohol rule copied into five places, each one free to drift, with no agreed meaning for an unclassified row. Option 1 fixes today's rows and leaves the shape that broke. Option 2 removes the copies and settles null in the safe direction. For a feature that protects visitors under the drinking age, the cost of a false "alcoholic" (a drink hidden until the next classifier run) is far smaller than the cost of a false "safe".

The reviewed reclassification beats a full rerun because category drives more than alcohol: "except citrus" and shooter shares both read it, and a random flip there is a new batch bug. The overrides map lives in the curated file from spec 0036, so a fix is a reviewed line in source control that the classifier applies before Haiku on every run, `--all` included. Keying it by `normalized_name`, which is unique, keeps entries readable and stable across renames of case or spacing.

Code first, then data, closes the one real gap Option 3 targets (old binaries) at a fraction of the cost. The new TS is harmless before any row carries `wine_beer`, so shipping web and an EAS Update first means by the time a row changes, every updated client already knows the value. `wine_beer` deliberately stays out of the shooter share set: "1 Corona" means one bottle per drink, not a third of a shot glass.

Decisions made at write time:
- `isAlcoholicCategory` takes `string | null` and treats unknown strings as alcoholic, because `BarSubstituteItem.category` is a plain string and an unknown future value should fail closed. Runner up: take `IngredientCategory | null` and cast at the call site.
- The helper is `language sql immutable` with an empty `search_path`, as the project requires for every function. Postgres will not inline a function that has a `set` clause, so it runs once per row as a call. At about 500 ingredients that cost is negligible. Its body is written as `not in ('citrus', 'other')` so it fails closed on unknown values, the same as the TS rule. Runner up: inline the list in each view (that is the duplication we are removing).
- A house recipe built on a base recipe now uses `mocktail_safe_recipes` for its base, not the raw `alcoholic_status` label, so one definition of "alcohol free" covers catalog and house recipes alike. Runner up: keep the label check, which trusts a label we already know can be wrong.
- The null count prints at the end of `classifyIngredients`, which every import run and the script call, rather than in the RPC based freshness report, which has no ingredient data. Runner up: a new field in the `import_catalog` report.
- The classifier keeps its current Haiku model. Changing the model is outside this decision.
- Classifying at community recipe approval (an Edge Function call) was rejected for now: fail closed already keeps it safe, and it adds an AI call to an admin flow.
