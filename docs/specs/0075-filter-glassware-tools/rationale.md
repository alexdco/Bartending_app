# 0075. Filter by glassware and tools: rationale

## Context

Scope feature 104 (N-12) asks for users to mark the gear they own, so search and drink ideas can hide or label drinks they can't make properly, after normalizing the catalog's free text glass names.

What the catalog held on 2026-12-01 (577 live recipes):
- **Glass**: 34 distinct values. Spec 0036's `GLASS_MAP` had already normalized the catalog rows. One stray, `Highball Glass` on the admin recipe *Hairy Naval*, survived because that backfill checked `source = 'catalog'` only. Two admin recipes have no glass.
- **Method**: `shake` 197, `build` 190, `stir` 97, `blend` 31, `layer` 20, null 42 (spec 0054's classifier, with admin overrides).
- **Straining**: null on 388 rows, so it is not a usable signal for a strainer.

Forces:
- **Paging must stay correct.** Search and pantry drink ideas page by 20 in Postgres. Spec 0063 already showed that filtering on the device breaks page sizes and "has more".
- **Glass is soft, tools are hard.** A coupe drink works in a rocks glass, but a shaken drink can't really be made without a shaker. Strict glass matching would hide most of the catalog.
- **Most users never set preferences.** The unset case must be identical to today, including for the shared `search_recipes`, which the hero search and admin list also call.
- **Small team, existing patterns.** The `mocktails_only` flag on catalog functions, owner only RLS tables like `pantry_items`, and the AI function's check and retry path already exist and are understood.

## Options considered

### Option 1: Read time requirement functions, a user_gear row, functions read gear behind an opt in flag (chosen)

Two immutable SQL functions derive the required tool from `method` and the glass family from `glass`, called at query time. Each user has one `user_gear` row with nullable arrays. `search_recipes` and `match_recipes_to_pantry` gain `use_gear`, read the caller's row, return `missing_tool`, `missing_glass_family`, and `hidden_by_gear`, and filter before paging.

**Pros**: no tagging; every write path covered automatically; nothing stored to go stale; paging correct; default calls unchanged; one read per query.
**Cons**: the glass family map is mirrored in TS; the functions are evaluated per row on every gear query (trivial at about 600 rows); return type changes mean drop and create.

A first draft used stored generated columns. The cross check showed that stored values are not recomputed when the mapping function is replaced, and five existing functions use `recipes%rowtype`. At this catalog size, computing at read time removes both risks for no measurable cost.

### Option 2: Label and filter on the client

Fetch as today, then compare each recipe's `method` and `glass` against the user's gear in the app.

**Pros**: no database function changes; the simplest code.
**Cons**: pages shrink unpredictably when the toggle hides rows (the exact bug 0063 avoided); the logic is duplicated across web and mobile list code; the method and glass would have to be added to the list outputs anyway.

### Option 3: A hand curated or AI classified recipe_tools table

A join table listing each recipe's tools (shaker, strainer, muddler, bar spoon, and so on), filled by an AI pass and admin review.

**Pros**: precise, and supports many more tools.
**Cons**: a classification pass across 577 recipes, plus review and upkeep on every new recipe; far more work for a label most users will see as "needs a shaker". The engineer chose method tools only.

### Option 4: The client passes gear as function parameters

The same SQL filtering as Option 1, but the gear arrays and toggle are passed in by the caller.

**Pros**: pure functions, easy to test and cache by key.
**Cons**: every caller loads gear first; the stored toggle and the sent value can disagree; more surface on two already wide signatures.

## Rationale

Option 1 is the only option that keeps paging correct without inventing data. The catalog already says how each drink is made and what it's served in, so deriving requirements in Postgres costs nothing at write time and stays right when admins edit recipes. Read time functions beat a lookup table because every write path (import, admin, submissions, the SQL editor) is covered with no join and no row to remember, and keying on the lowercased name makes future case drift harmless.

Reading gear inside the functions mirrors how `match_recipes_to_pantry` already reads `pantry_items`. The opt in `use_gear` flag (default false) is needed because `search_recipes` is shared with the hero search and the admin list, which must never be filtered by the caller's gear. It also keeps the spec 0063 fixture comparison valid for default calls.

Nullable arrays model the engineer's rule exactly (unset means own everything, empty means own none, groups independent) in one row, without a second settings table. Treating glass as a note only, and letting a shaker cover stirring, reflects how people actually make drinks at home and avoids hiding drinks users can make.

For AI ideas, a structured `method` field plus a check is the only reliable enforcement: steps are free text in nine languages, so prompt wording alone can't be verified. Reusing the existing check and retry path means quota refunds and error handling come for free.
