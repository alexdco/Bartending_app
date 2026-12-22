# Verify: End to end smoke tests · spec 0101 · updated 2026-12-20
_Steps derived from spec 0101 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones. Web only so far: the CI job waits on feature 48's `ci.yml`, and mobile waits on feature 49._

## Commands
- [ ] `pnpm --filter web build`, then `pnpm test:e2e` → 11 tests pass (setup, home, search to recipe with batch, and privacy in en and es, pantry, shopping list, age gate yes and no) → AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-9
- [ ] `pnpm --filter web exec playwright test --project=smoke --list` → only `*.smoke.ts` tests plus setup, no a11y scan → AC-1
- [ ] Add a scratch smoke test that throws inside `setTimeout` after `gotoOk("/en")` → it fails with "the page threw", naming `http://localhost:3100/en` → AC-7
- [ ] Scratch test `gotoOk` on a recipe path with a random uuid → fails "document status ... Expected: 200 Received: 404" naming the URL → AC-7
- [ ] Scratch test `gotoOk(page, "/privacy")` → fails on the final path (`/en/privacy`), naming both paths → AC-7
- [ ] Block anonymous sign ins (or point a fresh guest test at a page with no session) → fails "anonymous session not created", not a bare locator timeout → AC-7
- [ ] Note the UTC time, run `pnpm test:e2e` once, count `auth.users where is_anonymous and created_at >= <start>` (read only) → 5 or fewer (measured 2026-12-21: 10 across two runs) → AC-8
- [ ] `pnpm --filter web exec playwright test --project=smoke --workers=4` twice in a row → both pass, no leftover rows → AC-8
- [ ] In a scratch test, `page.route` the `pantry_items` POST to return 500 → the pantry test fails at the save check, never passes → AC-3
- [ ] `pnpm test` collects no `*.smoke.ts` or `*.setup.ts`; `pnpm lint` and `pnpm typecheck` pass; `git status` shows no `playwright-report/`, `test-results/`, or `e2e/.auth/` → AC-18
- [ ] `test-preferences.json` has `"e2eTool": "playwright"` → AC-18

## UI / manual
- [ ] On `/en/recipes/negroni-b7e87815-6316-4b9e-988c-6b3d4dfb44fe`, a screen reader (or the accessibility tree) lists a region named "Batch this recipe" → AC-2
- [ ] Throw in the recipe page client component, rebuild, run `pnpm test:e2e` → both recipe tests fail, naming the test, the locale (`read paths (en)` / `(es)`), and the path → AC-11 (local half)

## Value sourcing
- [ ] Rename a key value in `messages/es.json` used by a locator (for example `batch.title`) → the es test still passes, since the locator reads the file → messages source
- [ ] Change `SMOKE_RECIPE.id` to a random uuid → the recipe link is not found; paths come from `buildRecipeSlugPath` and `localizedPath`, never typed → fixture paths source
- [ ] Remove `seedOverlaysDismissed` from a read test → it fails at `expectOverlaysHidden` → overlay keys source (`AGE_CONFIRMED_KEY`, `AGE_GATE_VERSION`, `COOKIE_CONSENT_KEY`)
- [ ] Delete `e2e/.auth/state.json` and run only `--project=smoke` → setup reruns first and recreates it → saved session source
- [ ] `CI=1 pnpm --filter web exec playwright test --project=smoke` → retries set to 1, trace on first retry → retries source

## Pending (not built yet)
- [ ] `ci.yml` job `e2e`: variable guard names the missing variable, Chromium only, build, `test:e2e`, `e2e-report` artifact on failure → AC-10 (after feature 48)
- [ ] A throwaway branch with a thrown error turns the `e2e` job red → AC-11 (after feature 48)
- [ ] Mobile Maestro flows and EAS workflow → AC-12 to AC-17 (after feature 49)

## Acceptance criteria coverage
- AC-1: commands 1, 2 (a11y split pending spec 0058) · AC-2: command 1, manual 1 · AC-3: commands 1, 9 · AC-4, AC-5, AC-6: command 1 · AC-7: commands 3 to 6 · AC-8: commands 7, 8 · AC-9: command 1, value sourcing 3 · AC-10, AC-11: pending, manual 2 · AC-12 to AC-17: pending · AC-18: commands 10, 11
