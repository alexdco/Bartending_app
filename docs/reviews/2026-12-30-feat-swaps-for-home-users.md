# Review, feat/swaps-for-home-users, 2026-12-30

**Reviewed by**: claude-sonnet-5-6 (author on Opus)
**Scope**: 64 files, branch vs main (merge base 3e29eb1)
**Verdict**: Changes requested

## Summary
The change adds reviewed ingredient swaps to recipe pages and "(you have X)" labels to drink ideas, on web and mobile, plus a `--top n` seed option (spec 0111). The quality is high: both SQL function bodies match their latest predecessors apart from the intended additions, both rollbacks match those predecessors, and the selection rules are pure and well tested. I found no user visible correctness or security bug. The one major is that the glue around those rules, including the AC-11 analytics dedupe (which the verify run could not observe live), is copied into both apps and has no test.

## Major
### 🟠 Swap row derivation and analytics gating are duplicated per app and untested, `apps/web/src/recipes/ingredient-list.tsx:87` and `apps/mobile/src/recipes/ingredient-list.tsx:93`
**Problem**: About 65 lines of non UI logic are the same in both files: mapping the pantry query to `ownedIds` (null when failed), `excludeAlcoholic = alcoholFree || mocktail !== null`, the `mocktailLine.kind !== "unchanged"` test for an alcoholic line, the per line `pickHomeSwaps` plus `homeSwapDisplay` composition, and the once per mount `home_swaps_shown` and once per line `home_swaps_opened` dedupe. Only the `platform` string differs. The shared tests cover the functions being composed, not the composition or the dedupe.
**Why it matters**: AGENTS.md says non UI logic lives once in `packages/shared` and is never duplicated per app. A fix to the alcohol rule wiring or the dedupe on one platform can silently miss the other, and AC-6 and AC-11 currently have no automated guard.
**Suggested fix**: Move the row derivation into one pure function in `packages/shared` (lines, mocktail lines, pantry query, flags in; display and picks per line out) and the dedupe decision into a small pure helper. Test the mocktail, alcohol free, failed pantry, version line, and "never sends twice" cases there.

## Minor
### 🟡 `--top` with no value silently runs the default proposal, `packages/shared/scripts/propose-ingredient-substitutes.ts:198`
**Problem**: `flagValue("--top")` returns `undefined` when `--top` is the last argument, so `parseTopFlag` treats it as not passed. The clash check is skipped too, so `--all --top` runs `--all`.
**Why it matters**: A mistyped run sends the whole unreviewed catalog (about a thousand ingredients) to the paid API.
**Suggested fix**: Check `process.argv.includes("--top")` first and exit when there is no value.

### 🟡 Closed toggles can't be told apart by screen readers, `apps/web/src/recipes/home-swaps.tsx:128` and `apps/mobile/src/recipes/home-swaps.tsx:142`
**Problem**: Every collapsed line's button is named only "Swaps (N)".
**Why it matters**: With an empty pantry (every new user) a recipe shows several identical buttons with no ingredient.
**Suggested fix**: Give the button an accessible name that includes the ingredient; `homeSwaps.listLabel` could be reused with the count.

### 🟡 Mobile list label is never announced, `apps/mobile/src/recipes/home-swaps.tsx:54`
**Problem**: `accessibilityLabel` is set on a plain `View` that is not `accessible`, so VoiceOver and TalkBack ignore it.
**Why it matters**: "Swaps for {ingredient}" (translated in 9 locales) does nothing on mobile.
**Suggested fix**: Put the ingredient context on an element that is read (the heading text's accessibility label, for example). Don't make the whole container `accessible`, which would merge the swaps into one announcement.

### 🟡 Persisted web recipe details have no `swaps`, guarded only by an unexplained prop, `apps/web/src/offline/offline-recipe-view.tsx:96`
**Problem**: The web persister stores mapped `RecipeDetail` objects under `["recipes","detail",…]` for 30 days and the buster stays `offline-v1`. Entries saved before this change have `line.swaps === undefined`, although the type says it is an array. `pickHomeSwaps` calls `input.swaps.filter`, so it would throw. Today only the offline view reads that cache into `IngredientList`, and `homeSwaps={false}` skips the call.
**Why it matters**: Turning swaps on in the offline view, or any new reader of `.swaps` on cached data, would crash for returning users. The prop's doc comment describes print only copies, so nothing warns the next author.
**Suggested fix**: Default to `[]` where the value is read (`line.swaps ?? []`) or comment the constraint at this call site.

### 🟡 A mobile locale change can send `home_swaps_shown` again, `apps/mobile/src/app/recipe/[id]/index.tsx:63`
**Problem**: The detail query key includes the locale, so a language change while the screen stays mounted shows the spinner, unmounts `IngredientList`, and resets `shownSent` and `openedLines`.
**Why it matters**: AC-11 says locale changes never send the event again. It is unlikely in practice.
**Suggested fix**: Hold the dedupe refs above the loading branch, or record this as an accepted remount.

## Nits
- ⚪ `docs/specs/0111-swaps-for-home-users/index.md:22`, AC-3 and AC-8 list "spirit, liqueur, or null", but the code (correctly, fail closed) also drops `wine_beer`; update the wording.
- ⚪ `docs/scope/scope.md:1777`, the mobile, strings, and analytics box is still unchecked although that work is in this branch.
- ⚪ `apps/web/src/recipes/home-swaps.tsx:128`, `aria-controls` points at an id that is not in the DOM while the toggle is closed.
- ⚪ `apps/mobile/src/recipes/ingredient-list.tsx:248`, "In pantry" and "Add to pantry" are hardcoded English (predates this change) and now sit beside the localized swap block.

## Strengths
- `pickHomeSwaps`, `homeSwapDisplay`, and `homeSwapPantryState` are small, pure, and tested against the spec's decision table, including keeping loaded items when a refetch fails.
- The drink ideas SQL pages first and adds `owned_swap` afterwards, so ratio, filter, order, and paging cannot be affected, and a parity script is checked in.
- `toHomeSwaps` and `toMissingIngredients` fail closed, with unknown categories treated as alcoholic.
- Pantry joins are scoped to `auth.uid()` and the functions keep `security invoker` with an empty `search_path`.

## Test coverage
Shared logic is well covered: payload mapping, swap picking, display states, pantry state, analytics builders, `missingIngredientParts`, and `--top` ranking. Untested: the per app composition and analytics dedupe (the major above), the `--top` flag parsing, and the SQL rules for `swaps` and `owned_swap`, which rest on the manual verify run and the parity script. I did not run the tests or the apps in this review.
