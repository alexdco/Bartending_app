# 0081. Taste based discovery: rationale

## Context

Scope feature 106 (N-14) asks for a short taste quiz whose answers change the ranking in search, recommendations, and drink ideas, plus "more like this" on recipe pages. Today every discovery surface ranks without knowing what the user enjoys. `search_recipes` ranks by text match and fame. `recommend_recipes` (spec 0009, later extended with favorites and ratings) ranks by ingredient overlap with the user's pantry, favorites, ratings, and recent views, and falls back to A to Z for a new user. `match_recipes_to_pantry` ranks by missing ingredient ratio. The AI drink idea prompt knows the pantry and gear, but not taste.

The catalog already carries taste data. On the live database (checked 2026-12-04), 583 of 603 live recipes have at least one `kind = 'taste'` tag. The eight core tags the classifier writes (`TASTE_TAGS`) cover: sweet 348, refreshing 256, fruity 228, boozy 197, creamy 93, sour 81, bitter 63, spicy 45. Admins added about 220 free text taste tags through the admin flavor field (spec "admin flavor profile free text"). Many are synonyms of core tags: tart 115, tangy 55, citrusy 71, spirit-forward 53, bittersweet 41, lightly sweet 18. So "sour" alone misses most sour drinks.

The existing "more like this" route (spec 0009) is not item similarity. It is the full page of personal recommendations, which only excludes the viewed recipe. Nothing on a recipe page today is based on the recipe itself.

Constraints: one Supabase project (`BartendingAppWeb`) serves both apps; migrations are applied by hand in the SQL editor; guests have anonymous sessions; mocktails only mode (spec 0063) must hold everywhere; the project prefers explicit error returns, shared non UI logic in `packages/shared`, and no new native modules without a reason (each one costs a dev client rebuild and an EAS build). The workspace is the whole monorepo (both apps, `packages/shared`, `supabase/`), so the spec lives at `docs/specs/` root like its siblings.

## Options considered

### Option 1: Client side reranking

Store the profile, fetch results as today, and reorder each page in the app with a shared TypeScript function.

**Pros**:
- No SQL changes to four hot functions.
- The scoring formula is easy to unit test in vitest.

**Cons**:
- Reranking a page at a time is wrong with offset pagination: the best match for the user may sit on page 3 and never rise.
- Each result row would need its taste axes returned, which changes every function's return shape anyway.
- Two apps must apply it identically on every surface.

### Option 2: Server stored profile, reviewed axis map, scoring inside the SQL functions (chosen)

A `user_taste_profile` row per user, a nullable `tags.taste_axis` seeded from a reviewed map, a `recipe_taste_axes` view, and one `my_taste_weights` helper that every ranking function joins into its `order by`. A new `similar_recipes` function handles item similarity.

**Pros**:
- Correct across pagination, since the whole candidate set is ordered at once.
- One definition of the taste score, reused by search, recommendations, pantry ideas, and similar drinks.
- Follows the proven `user_gear` pattern (owner only table, read inside functions through `auth.uid()`, client invalidates on save).
- Works for guests with no extra path.

**Cons**:
- Touches four existing functions, so regressions are possible (mitigated by the no profile parity check).
- The scoring weights live in SQL, which is harder to tune quickly than app code.

### Option 3: Precomputed per user rankings

A job computes each user's ranked list and stores it.

**Pros**:
- Fastest reads at large scale.

**Cons**:
- Needs a job, storage, and staleness handling for about 600 recipes, where live scoring costs milliseconds.
- Doesn't combine with search text, filters, gear, and mode at query time.

### Option 4: Embeddings and vector similarity

Embed recipes and profiles with pgvector and rank by distance.

**Pros**:
- Richer similarity than tags, and it handles new flavors without a map.

**Cons**:
- A new extension, an embedding pipeline, and a model cost, for a catalog this small with good tags already.
- Hard to explain ("why is this first?") and hard to test deterministically.

## Rationale

Option 2 wins because the forces here are correctness across pagination, parity across two apps, and a team that operates its database by hand. Ordering has to happen where the full candidate set lives, which is Postgres; any client side approach is wrong past page one. The project already runs this exact shape for gear: an owner only preference table, read by ranking functions through `auth.uid()`, invalidated by the client on save. So there is nothing new to learn or operate. At about 600 recipes, live scoring is cheap, which rules out the precompute and vector options as premature.

The specific calls made during the design conversation shape the formula. "Boost likes, demote dislikes, never hide" is why taste appears only in `order by` and score terms, never in a `where`. That makes "nothing hidden" (AC-16) and "no profile means no change" (AC-15) structural, not just tested. The five point scale maps to a bounded score in [−1, 1], so a single weight per surface caps how far taste can move results: 0.5 next to ingredient overlap in recommendations, and only a tie breaker in pantry ideas, so "what can I make now" stays the promise there. A new "For you" sort, rather than silently reshaping Popular, keeps Popular the same for everyone and makes the change visible and reversible.

Smaller calls I made and their runners up:
- **Five segmented buttons, not a slider**: no native dependency, no rebuild, and a radio group is far easier to make accessible. Runner up: a real slider, which needs `@react-native-community/slider` and an EAS build.
- **Mean over the recipe's axes, neutral axes included**: a drink that is only sour beats one that is sour plus five other things for a sour lover. Runner up: a plain sum, which favors heavily tagged recipes.
- **Pantry ideas grouped by missing count, gated on having a profile**: this matches "can make now first, taste within each group", and keeps today's ratio order exactly for users without a profile. Runner up: taste only within equal ratios, which almost never ties, so it would do nothing.
- **For you with a text query orders by taste before text rank (within each match group)**: the user chose For you on purpose. Runner up: text rank first, which would make For you identical to Popular whenever a query is typed.
- **AI prompt uses only ±2 values**: this keeps the prompt short and only states clear preferences, as agreed. Runner up: include ±1 too.
- **`similar_recipes` is session optional**: the viewed recipe drives it, and the user nudge is extra, so it should never error for a missing session. Runner up: session required like `recommend_recipes`.
- **Quiz labels as UI messages, not `tag_translations`**: the quiz needs a description per taste and a "Strong" wording for `boozy`, which catalog tag names don't carry.
- **Synonym map reviewed in the migration**: the same flow you used for the seasonal collections seed (spec 0080). Runner up: a proposals JSON with `reviewed` flags (spec 0076), which suits hundreds of rows. The roughly 230 taste tags (8 core plus about 220 free text) fit comfortably in one reviewed values list.
- **One `taste_scores` function, not a copied query step per migration** (from the cross check): one definition of the formula, and `search_recipes` only joins it for For you. Runner up: an inline step in each function, which drifts.
- **Admin axis carried as a jsonb flavor list** (decided 2026-12-04, before task 7): `p_flavor_profile` becomes a jsonb array of `{ name, axis }`, the same shape `p_tags` already uses, so a new tag and its axis are written in the same transaction. Runner up: keep `text[]` and add a parallel `p_flavor_axes` map, which still needs the drop and recreate but leaves two inputs that must agree on name spelling. Rejected: a separate `admin_set_tag_taste_axis` call after the save, which avoids a signature change but is not atomic, and AC-20 makes a tag read only once it exists, so a failed second call could not be fixed from the form. Bare string elements are still accepted so the short gap between the migration and the web deploy is harmless.
- **Approval carries the axis too**: submission review reuses `AdminRecipeForm`, and both RPCs call `_upsert_recipe_core`, so hiding the picker there would only make the two admin screens behave differently. Runner up: hide the dropdown on approval.
- **A promoted catalog tag takes the picked axis**: the form only knows taste tags, so a name that matches a catalog tag looks new and shows the dropdown. Applying the pick on promotion means what the admin chose is what gets stored. A catalog tag can never already have an axis (check constraint), so nothing is overwritten. Runner up: only on true creation, which would silently drop the pick.
- **For you keeps the match group first** (from the cross check): exact name matches stay above alias and ingredient matches in every sort, so typing "Negroni" never buries the Negroni under taste matches.
