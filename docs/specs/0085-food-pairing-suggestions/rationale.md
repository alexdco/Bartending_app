# 0085. Food pairing suggestions: rationale

Decision record for [index.md](index.md). `/develop` builds from `index.md`; this file holds the why.

## Context

Scope feature 109 (N-17) asks for two or three food pairings per recipe, drawn from the recipe's flavor tags, generated once by a reviewed script and stored like the recipe notes of spec 0043. Done means recipe pages show reviewed pairings, and recipes without any show nothing.

The catalog has 634 live recipes. 614 of them carry mapped taste axes (spec 0081's `recipe_taste_axes`), and 630 have reviewed bartender tips. The app ships in 9 locales. Translated recipe rows (`recipe_translations`) cover about 475 to 485 recipes per locale, and per recipe notes already add a review chore in every locale whenever text changes. Recipes keep arriving through admin creation, approved user submissions (spec 0064), and catalog imports.

Text here is user facing advice, so a wrong or silly pairing costs trust, and everything must be reviewed before it ships (the project rule since 0043). AI runs only offline, in scripts, never live from clients (`AGENTS.md`). The page already reads one large RPC, `fetch_recipe_detail`, that several specs have extended with drop and recreate.

The eight taste axes alone are a coarse signal: a sour with egg white and a sour with mezcal share the axis but not the best food. Ingredients (citrus, cream, smoke, coffee) carry most of the pairing signal.

## Options considered

### Option 1: Free text pairings per recipe, in columns like the tips

Haiku writes 2 to 3 dish names (optionally with a reason) per recipe in English, translated into 8 locales with the existing notes backfill, stored as text on `recipes` and `recipe_translations`.

**Pros**:
- Most specific and evocative ("Fish tacos with lime crema").
- Reuses the 0043 notes pipeline almost unchanged.

**Cons**:
- About 634 × 3 × 9 ≈ 17,000 strings to review, and every edit drifts each locale back to English.
- The same food is worded many ways across recipes, so nothing structured is left for later features.
- Recipes missing a translation row get English only.

### Option 2: A shared reviewed food list, with reviewed per recipe picks (chosen)

A list of about 50 to 80 foods, each with a slug, a group, and 9 names, reviewed once. Haiku picks 0, 2, or 3 ids per recipe, you review the picks, and they are stored as join rows.

**Pros**:
- About 70 × 8 translations reviewed once; per recipe review is just checking picks.
- Consistent wording, no translation drift, works for recipes with no translation row.
- Structured ids enable later "drinks for this food" browsing.

**Cons**:
- Limited to the list; a perfect but unlisted dish becomes a near match or none.
- Less evocative than prose, and no "why" on the page.
- Two review passes and two pipelines to build.

### Option 3: Rule based mapping, no AI

A fixed map from taste axis and drink style family to foods (sour → ceviche, salted nuts; spirit forward → dark chocolate, cured meats), computed at read time.

**Pros**:
- Deterministic, no per recipe review, new recipes are covered automatically.
- Nothing to store per recipe.

**Cons**:
- Generic: every sour gets the same foods, which reads as filler.
- Ignores ingredients, the strongest signal, and the 20 recipes with no axes get nothing.
- Breaks the scope's "reviewed" requirement in spirit, since no one reviews the result per drink.

### Option 4: Live Haiku call at page view, cached

Generate pairings on first view through an Edge Function and cache them.

**Pros**:
- Covers every recipe instantly with no backfill.

**Cons**:
- Unreviewed text shipped to users, against the project's review rule.
- Per view AI cost and quota exposure on a public, anonymous page; `AGENTS.md` limits AI to quota checked, user triggered calls.

## Rationale

Option 2 fits the forces best. The review burden is the real cost in this project. Every content feature since 0043 has shipped only after you read every line, and with 9 locales a per recipe text design multiplies that chore by 9 and repeats it on every edit. A shared list moves almost all translation work into one small, reviewable file, and leaves per recipe review as a quick check that the picks make sense. It also keeps wording consistent across 634 pages, which free text cannot.

Haiku sees ingredients and the drink style family along with the taste axes, because the axes alone are too coarse (see Context), and because 20 recipes have no axes at all. Allowing "none" with a stated reason, and recording `pairings_reviewed_at`, keeps weak picks off the page without making the next default run ask about them again. This mirrors the allergen design's split between "not reviewed" and "reviewed, none".

Reading through `fetch_recipe_detail` keeps the page at one round trip and server rendered, and gives the My version tab the original's pairings for free. The cost is another drop and recreate of that function, a pattern this repo has done safely several times. A separate RPC was the runner up: it isolates failure, but it adds a request per page on both apps for a section that is three words long. The admin picker follows the 0043 chained save pattern, and sends pairings only when they changed. Otherwise an unrelated edit on an unreviewed recipe would mark it "reviewed, none" and hide it from the next propose run.

Choices settled during the design without a question:
- **Slug pattern** `^[a-z][a-z0-9_]{1,40}$`: readable and safe in SQL literals. Runner up: free text keys.
- **60 character name limit**: food names are short; it keeps a CJK or Hindi name from wrapping into a paragraph. Runner up: 80.
- **Batch size 10** for picks: matches 0043 and keeps the full food list plus 10 recipes well within one reply. Runner up: 25.
- **Admin select in English only**: the admin works in English, as with notes in 0043. Runner up: localized names.
- **Web section reads the catalog `recipe`**, not the version context: AC-3 then holds by construction.
