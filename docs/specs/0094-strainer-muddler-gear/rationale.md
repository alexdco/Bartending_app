# 0094. Strainer and muddler as gear: rationale

## Context

Scope feature 120 asks that users can mark a strainer and a muddler as owned, that recipes needing them are classified, and that the gear filter honors both. Spec 0075 (feature 104) left this out on purpose. Its tool requirement comes from `recipes.method` alone (shake → shaker, stir → mixing glass, blend → blender), and it noted that the `straining` column is mostly empty.

What the live catalog held on 2026-12-14 (674 live recipes):
- **Method**: shake 244, build 216, stir 133, blend 33, layer 21, null 27.
- **Straining** (free text from spec 0054's classifier): set on only 195 rows, almost all "Strain" (170), with a few "Fine strain", "Double strain", and "No strain". Meanwhile 323 recipes say "strain" in their instructions (220 shaken, 93 stirred, a handful built or blended). So the column is not a usable signal.
- **Muddling**: 42 recipes mention it, split 19 shaken, 16 built, 7 stirred. Nearly 40% are built drinks, so no method rule can find them.
- **`user_gear`**: 0 rows, so no saved gear needs migrating.

Forces:
- **The method doesn't carry this information.** A shaken drink may be dumped (a Caipirinha), and a built drink may be muddled (a Mojito). The answer lives in the instructions, which are free text.
- **The team already runs a per recipe classifier** (spec 0054) with a hash gate, a protected admin source (`method_source`), and an admin form that sets the method (spec 0090). Admins have used that override.
- **Paging must stay correct** (spec 0075): any hiding has to happen in SQL before `limit`/`offset`.
- **The unset case must be identical to today**, including for the shared `search_recipes` callers that never pass `use_gear`.
- **Home kit reality.** A cobbler shaker has a built in strainer and a Boston shaker doesn't. Both a strainer and a muddler can be improvised, but the scope's Done when asks the filter to honor both.

## Options considered

### Option 1: Classifier decided, stored, with an admin override (chosen)

Extend the existing method classifier to return `needs_strainer` and `needs_muddler`. Store them as `recipes.extra_tools text[]` with its own `extra_tools_source`, backfill with a new `--extra-tools-only` flag, let admins set them in the recipe form, and have the list functions return one `missing_tools` array.

**Pros**:
- Reads the nuance in the instructions (dumped versus strained, muddle versus slap) that text matching misses.
- Reuses a pipeline, a protection rule, and an admin form pattern the team already runs.
- An admin can fix a wrong call without rewriting the instructions.
- One array is extensible to a bar spoon or jigger with no new column.

**Cons**:
- A stored value, so it can go stale between classifier runs (the hash gate refreshes it when instructions change).
- About 68 Haiku calls to backfill, and more admin form surface.

### Option 2: Read time text rule

An immutable SQL function, in the spirit of spec 0075, reads `method` and `instructions` at query time. It flags a muddler on "muddl", and a strainer on "strain" unless the text says unstrained or dump.

**Pros**:
- Nothing stored, so nothing goes stale. No AI calls, and no admin UI.

**Cons**:
- Wording matching is fragile ("crush the mint", "strain off the ice", "do not strain"). Every miss needs a migration to fix the regex.
- Admins can't override except by editing the instructions.
- The English instructions are the only input, and the regex grows with every edge case.

### Option 3: Strainer from the method, muddler from text

Every shaken or stirred drink needs a strainer. The muddler comes from the word "muddl".

**Pros**:
- The simplest build, with no classifier change.

**Cons**:
- It wrongly flags dumped drinks (Caipirinha, many tiki drinks) as needing a strainer, which hides makeable drinks once the toggle is on.
- It keeps the muddler rule's text fragility.

### Option 4: A `recipe_tools` join table

A row per recipe and tool, filled by the classifier and admins (spec 0075's rejected Option 3).

**Pros**:
- Fully normalized, with a row per tool and room for per tool metadata.

**Cons**:
- A join in both list functions, plus a separate write path in the classifier and the admin save, for two tools. The array with a check gives the same guarantees at catalog size.

## Rationale

The deciding force is that the information lives only in the free text instructions. Muddled drinks are spread across shake, stir, and build, and strained versus dumped depends on wording. That rules out Option 3 and makes Option 2 a growing regex. The team already has a classifier that reads instructions per recipe, with a hash gate and a protected admin source, so extending it costs one schema field, a flag, and a backfill of about 68 cheap calls. A stored value is acceptable here because the hash gate already reclassifies a recipe when its instructions change, which is the only way the answer can change.

A separate `extra_tools_source` (instead of reusing `method_source`) keeps an admin's method fix from freezing the tool flags, and keeps a tool fix from turning the method into an admin pick. That matches how spec 0090 protects the method. The `text[]` with a subset check mirrors `user_gear.tools`, so the SQL comparison is plain array membership, and a future tool is a check change, not a column.

Replacing `missing_tool` with `missing_tools` costs a return type change. But both functions are dropped and recreated anyway, there are few callers, and the live gear table is empty, so old clients lose nothing real. One array keeps a single hide rule and a single chip loop.

Treating a null `extra_tools` as "needs neither" mirrors how a null method behaves (spec 0075). That keeps the read path free of a fallback rule, and the admin paths always storing a value plus the rerunnable backfill keep nulls at zero. Keeping strainer separate from the shaker, with a hint, lets Boston shaker owners say what they really own. Making both tools hide, like the shaker, delivers the scope's Done when. Checking the AI output's structured booleans is the only enforceable way to keep AI ideas in line with gear, as spec 0075 found for the method.
