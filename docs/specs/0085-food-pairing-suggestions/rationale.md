# 0085. Food pairing suggestions: rationale

Decision record for [index.md](index.md). `/develop` builds from `index.md`; this file holds the why.

## Context

Scope feature 109 (N-17) asks for two or three food pairings per recipe, drawn from the recipe's flavor tags, generated once by a reviewed script and stored like the recipe notes of spec 0043. Done means recipe pages show reviewed pairings, and recipes without any show nothing.

The catalog has 634 live recipes. 614 of them carry mapped taste axes (spec 0081's `recipe_taste_axes`), and 630 have reviewed bartender tips. The app ships in 9 locales. Translated recipe rows (`recipe_translations`) cover about 475 to 485 recipes per locale, and per recipe notes already add a review chore in every locale whenever text changes. Recipes keep arriving through admin creation, approved user submissions (spec 0064), and catalog imports.

Text here is user facing advice, so a wrong or silly pairing costs trust, and everything must be reviewed before it ships (the project rule since 0043). (The amendment below relaxes this for recipes added after the backfill.) AI runs only offline, in scripts, never live from clients (`AGENTS.md`). The page already reads one large RPC, `fetch_recipe_detail`, that several specs have extended with drop and recreate.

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

## Amendment 2026-12-06: daily auto pairing for new recipes

### Context

The reviewed backfill paired every live recipe (650 at the time: 1,159 rows, 88 with none). Recipes keep arriving every day through admin creation, approved submissions, and imports; three arrived during the backfill itself. Under the original design each one waits, unpaired, until you run propose, review, and apply by hand, so in practice new recipes would show no pairings for weeks. You want new recipes covered without a manual run, and you chose to accept unreviewed picks for them.

Forces: the project's content rule (since 0043) is that AI text is reviewed before it ships; `AGENTS.md` says Claude is called only from a quota checked Edge Function. The project already runs daily pg_cron jobs that call Edge Functions with a Supabase secret key (`cleanup-orphan-recipe-images`), and several Edge Functions already call Haiku. Edge Functions cannot import `packages/shared`, so shared rules are hand copied with a drift test (`_shared/taste-prompt.ts`, `generate-drink-idea/idea-checks.ts`). Pairings only ever name foods from a reviewed, translated list, so an unreviewed pick can be odd but never offensive or untranslated.

### Options considered

**A. Daily job that publishes picks without review (chosen).** pg_cron calls an Edge Function that asks Haiku about unpaired recipes and applies the picks through a service role RPC, marking them `auto`.
- Pros: new recipes covered within a day with zero effort; reuses the cron, key, and Haiku patterns already in the repo; small, bounded cost.
- Cons: unreviewed picks go live; a second copy of the prompt to keep in step; one more job to operate.

**B. Daily job that drafts picks and holds them for your approval.** Same job, but it writes to a pending table, and an admin screen lets you approve or edit before anything shows.
- Pros: keeps the review rule; still no manual script run.
- Cons: a pending table, an approve screen, and their strings in every locale; new recipes still wait for you, just with less effort.

**D. A scheduled GitHub Action running the existing script with an auto publish flag.** No Deno copy of the prompt and no Edge Function time limit.
- Pros: one copy of the prompt; reuses the tested Node script.
- Cons: the service role key and Anthropic key move into CI secrets; the project has no CI yet (scope feature 2); a second scheduler next to pg_cron.

**C. Keep it manual.** Run `propose-recipe-pairings` and `apply-recipe-pairings` now and then; propose already covers only unpaired recipes.
- Pros: nothing new to build or operate; every pick reviewed.
- Cons: depends on you remembering; new recipes show nothing until then.

### Rationale

You chose A after weighing B and C (D was added by the cross check: it trades the Deno copy for CI secrets and a CI setup the project does not have yet, so the Edge Function stays the better fit) (the review gate question during `/develop`). It is a sound fit for this field: the food list is the reviewed part and the picks are a choice among already safe options, so the worst case is a mediocre suggestion, which `--auto` and the form let you correct. B was the runner up and remains the upgrade path if auto picks turn out poor in practice: the job and RPC stay, only the target changes from live rows to a pending table.

Two of your answers shaped the details. "None" publishes and is final, like a reviewed none, so the job never pays to ask about a shooter every day. Each recipe records its source (`script`, `admin`, `auto`), so the reviewed backfill stays distinguishable from auto picks and you can review only the auto ones later.

Choices settled during the design without a question (pick, then runner up):
- **A separate `apply_auto_recipe_pairings` RPC** that skips recipes already settled, instead of a flag on `apply_recipe_pairings`: the script keeps its strict all or nothing contract, and the job's "only if still unpaired" rule lives where the row lock is. Runner up: one RPC with a `p_only_unpaired` parameter.
- **Row lock plus a re-check inside the RPC**: an admin save that lands between the job's read and its write wins, instead of being overwritten. Runner up: trusting the read, which loses an admin edit in a rare race.
- **30 recipes per run, 100 second budget, batches run one after another**: covers a normal day many times over and an import day within a few days, while staying well inside the Edge Function wall clock limit. Runner up: parallel batches, faster but harder to reason about on failure.
- **One hour minimum age**: an admin creating a recipe has time to pick pairings themself first. Runner up: no wait, which can race a form still open.
- **05:15 UTC**: after the 04:45 image sweep, a quiet hour for every locale the app serves. Runner up: any fixed quiet hour.
- **Hand copied prompt with a drift test**, not a shared npm package or a network fetch of the prompt: the repo's existing pattern for Deno, no new build step. Runner up: publishing `packages/shared` for Deno, which is a bigger change than this feature.
- **A `pairings_attempted_at` stamp, ordering never tried recipes first** (from the cross check): without it, recipes Haiku keeps failing on stay the oldest unpaired and block every newer recipe. Runner up: a failure counter that gives up after N tries, which needs a reset path.
- **SDK retries off, a 30 second call timeout, and the budget checked before every attempt** (from the cross check): makes the 12 call ceiling and the 150 second wall clock limit hold in the worst case. Runner up: the SDK default retries, which make the call count unbounded by this code.
- **Keep the column name `pairings_reviewed_at`**: renaming means another drop and recreate of RPCs and regenerated types for no behavior change; `pairings_source` carries the meaning. Runner up: rename to `pairings_set_at`.
