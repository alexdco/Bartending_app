# 0078. Drink strength estimate: rationale

Decision record for [index.md](index.md). `/develop` builds from `index.md`; this file holds the why.

## Context

Scope feature 97 (N-05) asks for an approximate ABV (alcohol by volume, the share of the drink that is pure alcohol) and standard drinks (a fixed amount of pure alcohol, used by health bodies to count intake) on the recipe page, clearly labeled as an estimate, and done only once wine and beer count as alcohol (feature 84, spec 0066, built). The done line asks for estimates "from reviewed ingredient ABV data" and none on alcohol free recipes. The app runs on web (Next.js) and mobile (Expo), with shared logic in `packages/shared` and the catalog in Supabase Postgres, and its product posture is careful about alcohol: an age gate, a mocktails only mode, and a "Make it a mocktail" view (spec 0076).

Nothing in the schema holds an ABV today. A read only look at the live catalog (2026-12-02) found 283 alcoholic ingredients (101 `spirit`, 161 `liqueur`, 21 `wine_beer`) and 8 uncategorized ones. Of 563 alcoholic recipes, 302 had every line measured. 60 had at least one alcoholic line with no usable amount (a blank measure, or "1 each" for a bottle). The rest had a non alcoholic line with no amount, about 555 such lines in total, and those are a mix of true top ups ("Soda water, top", "Ginger ale", "Juice of 1/2 lemon") and garnishes that add no liquid ("Lemon peel, twist", "Cherry", "Salt for the rim", ice). Bitters, vermouth, sherry, and port are all `liqueur`; their non alcoholic versions are `other`.

The forces: an estimate that looks precise but is wrong is worse than none, both for trust and for the alcohol posture. Standard drinks depend only on the alcoholic lines, while ABV also needs every drop of liquid in the glass, so the two figures fail in different places. Dilution from ice changes ABV by 15% to 25%, and the batch panel (spec 0054) already has method based defaults. Standard drink definitions differ by country, while the app's locales are languages, not countries. And the data must be reviewed by a person, which bounds how much new data is reasonable to ask for.

## Options considered

### Option 1: Category typical values, no new data

Shared code assumes a fixed ABV per category (spirit 40, liqueur 25, wine_beer 12) and estimates from that, with the same dilution and measured amount rules.

**Pros**:
- No migration, no review work; ships in a day.
- Every recipe with measured alcoholic lines gets a number immediately.

**Cons**:
- Fails the scope's "reviewed ingredient ABV data" line.
- Badly wrong at the edges: overproof rum, Everclear, Aperol, bitters, beer versus wine in one category. The errors are invisible to the reader.
- Still can't tell a top up from a garnish, so ABV is either hidden on most drinks or wrong on highballs.

### Option 2: Reviewed per ingredient data with a pure shared estimator (chosen)

Add `abv` for alcoholic ingredients and `volume_role` (liquid or garnish) for the rest, seeded by Haiku and reviewed through the existing propose, review, apply pipeline, editable by admins. One pure function in `packages/shared` computes a state (`none`, `insufficient`, `drinksOnly`, `full`) and the figures at read time.

**Pros**:
- Meets the reviewed data requirement, and every number traces to a value a person checked.
- Splits honestly: standard drinks show whenever the alcohol is known, and ABV only when the whole glass is known.
- Garnishes no longer hide the ABV on spirit forward drinks.
- Same pipeline, RPC security, and admin pattern as allergens (spec 0043) and swaps (spec 0076); nothing new to learn.

**Cons**:
- Roughly 650 rows to review before coverage is good.
- One typical ABV per ingredient, even where brands or markets differ.
- One more field to keep right when ingredients are reclassified.

### Option 3: Store a computed estimate per recipe

Compute the estimate in SQL (or in the import job) and store ABV and grams on `recipes`, recomputed when ingredients or measures change.

**Pros**:
- Cheap to show on cards and in search, and filterable ("light drinks").
- One value per recipe, easy to audit in SQL.

**Cons**:
- A stored derived value goes stale whenever an ABV, a role, a measure, or a category changes, and needs triggers or a recompute job.
- The locale dependent part (standard drinks) still has to happen on the client, so the logic splits across SQL and TS.
- Still needs all the reviewed data from Option 2; it adds work rather than replacing any.

### Option 4: Ask Haiku for the estimate per recipe

Generate an ABV and drink count per recipe with Haiku, review, and store.

**Pros**:
- Handles messy measures ("juice of 1/2 lemon") with judgment.
- No per ingredient data model.

**Cons**:
- About 563 opaque numbers to review, with no way to check one except redoing the math.
- Edits to a recipe or ingredient leave the number stale.
- Not reproducible or unit testable.

## Rationale

The scope demands reviewed data and the posture demands honesty, which rules out Option 1's silent typical values and Option 4's opaque per recipe numbers. Between Options 2 and 3 the difference is when the math runs. Only the recipe page needs it now, `fetch_recipe_detail` already returns every input, and the standard drink part depends on the reader's locale. So computing at read time in one shared pure function is simpler, never stale, and testable with fixtures. Option 3 makes sense only if cards or filters need strength, which is a later candidate (Follow-up).

The key design move came out of the data. Standard drinks need only the alcoholic lines, so they stay correct on top up drinks where ABV can't be. Garnishes made up most unmeasured lines, which is why `volume_role` exists: without it, a lemon twist would hide the ABV on a Martini. Making the role a reviewed column rather than a measure text regex keeps the same "a person checked it" guarantee as the ABV, at the cost of about 360 more review rows, which the `needsCheck` flag and the review file workflow keep manageable. Treating an unset role as liquid means an unreviewed line can only hide the ABV, never inflate it.

Several smaller calls follow the same lean. Dilution reuses `defaultDilutionFor` so the page and the batch panel never disagree, even though measured dilution runs higher (a known bias toward reading strong). Blended drinks are the exception the defaults can't cover (half or more of the glass can be melted ice), so they show standard drinks only. An independent cross check found this, along with the reversed ABV range case and the per ingredient limit of the garnish role. Every drink count shows grams, so the US 14 g default for English is never misleading for UK or Australian readers. The estimate is hidden in the mocktail view, because a "mocktail" label next to an ABV reads as a contradiction, and the mocktail view already lists the lines that keep their alcohol. Ranges are computed from both ends, like the batch panel, and shown only when they change the rounded number.

## Evidence (live catalog, read only, 2026-12-02)

| Measure | Count |
|---|---|
| Ingredients by category | spirit 101 · liqueur 161 · wine_beer 21 · citrus 51 · other 309 · null 8 |
| Alcoholic recipe lines | 1141 (oz 767, cl 63, shot 61, dash 60, null 46, part 42, tsp 25, ml 23, each 19, other units under 15 each) |
| Recipes with any alcoholic line | 563 of 604 |
| Fully measured alcoholic recipes | 302 |
| With an unmeasured alcoholic line | 60 |
| With only unmeasured non alcoholic lines | 200 |
| Unmeasured non alcoholic lines in alcoholic recipes | null amount 305, `each` 250, `drop` 8, plus 29 staple lines |
| Recipe methods | shake 206 · build 190 · stir 98 · blend 31 · layer 20 · null 59 |
