# 0101. End to end smoke tests for web (Playwright) and mobile (Maestro on EAS)

**Date**: 2026-12-20
**Status**: In Progress

## Summary

The core paths now get tested in a real browser and on a real Android emulator, so a broken page or screen fails a check instead of reaching users. On web, Playwright (a browser test runner) drives the built app in Chromium on every push: home, search for the Negroni, the recipe with its batch panel, and privacy in English and Spanish, plus pantry add and remove, shopping list add and buy, and both answers at the age gate in English. On mobile, Maestro (a tool that taps through the app from a YAML script) runs the same paths on an Android build in EAS Workflows (Expo's hosted build and test pipeline) on every push to `main` and on demand. Both run against the live Supabase project, and every test that changes data starts as its own fresh guest, so tests never share state.

## Requirements

**User stories**:
- As a developer, I want every push to prove the core web paths still work so that a page that crashes or a save that silently fails is caught before merge.
- As a developer, I want every change on `main` to prove the core mobile paths still work on a real Android build so that a broken screen is caught before a store build or OTA update ships it.
- As a developer, I want a failure to say which path, which locale, and what broke (with a trace or screenshot) so that I can fix it without rerunning anything.

**Acceptance criteria** (the contract, each criterion is IDed and independently checkable):

Web

- **AC-1**: `pnpm --filter web test:e2e` (and the root `pnpm test:e2e`) runs the Playwright `smoke` project in Desktop Chrome, light scheme, against `next start` on port 3100, using the shared `apps/web/playwright.config.ts`. It never runs spec 0058's a11y scans, and `test:a11y` never runs a smoke test.
- **AC-2**: In each of `en` and `es`, the read path tests pass: the home page renders its `h1`; on the search page, typing `Negroni` into the search field (search runs as you type, after its debounce; there is no submit) updates the URL to carry `q=Negroni` and shows a result link whose `href` is the localized Negroni path; clicking it opens the recipe page with the localized Negroni name in its `h1`; the batch panel (heading `batch.title` in that locale) is visible, and entering `8` in its servings field (the part size has a default, so servings alone computes) shows a result list item naming Campari inside the batch panel; the privacy page renders its `h1`.
- **AC-3**: The pantry test (en only) starts as a fresh guest with an empty pantry, adds Campari by typing it into the pantry's add ingredient field and clicking the `common.add` button on the suggestion row whose exact text is Campari, sees a Campari list item in the pantry list, reloads and still sees it, removes it, sees the empty state title, reloads and still sees the empty state title.
- **AC-4**: The shopping list test (en only) starts as a fresh guest, adds Lime through the add ingredient field and its suggestion row's `common.add` button, sees a Lime list item, reloads and still sees it, clicks that item's `shoppingList.bought` button, sees it leave the list, reloads and sees the empty state title, then opens the pantry and sees Lime there.
- **AC-5**: The age gate "yes" test (en only, fresh guest, nothing seeded) sees the age gate dialog on first load, taps `ageGate.yes`, sees the dialog close, reloads, and the dialog stays closed.
- **AC-6**: The age gate "no" test (en only, fresh guest, nothing seeded) taps `ageGate.no`, sees `ageGate.blockedTitle`, taps `ageGate.mocktailsButton`, sees the dialog close and the mocktails notice (`[data-mocktails="notice"]`, text `mocktails.badge`) visible, reloads, and both the closed gate and the badge persist.
- **AC-7**: Any smoke test fails, naming the URL, when the page under test throws: an uncaught browser exception (Playwright `pageerror`) at any point in the test, a document navigation (a `goto`, a link click that loads a document, or a `reload`) whose final status is not 200, or a final path that differs from the expected path. Console messages and failed subresource requests never fail a test on their own. A fresh guest whose anonymous session never appears fails as "anonymous session not created", not as a bare locator timeout.
- **AC-8**: Every test that writes data or exercises the age gate runs in a fresh browser context with no saved session, so the app mints its own anonymous guest. Read path tests reuse spec 0058's one saved anonymous session (`e2e/.auth/state.json`). A full run creates at most 5 anonymous users before retries.
- **AC-9**: Every smoke test except the two age gate tests starts with the age gate and the consent banner already dismissed, through the shared overlay seeding helper (spec 0058's keys and values), and fails if either overlay is visible after load.
- **AC-10**: `.github/workflows/ci.yml` (spec 0039) gains a job `e2e`, parallel to the existing jobs, with the same triggers (every push, every pull request into `main`). It fails in its first step, naming the variable, if `NEXT_PUBLIC_SUPABASE_URL` or `NEXT_PUBLIC_SUPABASE_ANON_KEY` is missing; installs Chromium only; builds with `pnpm --filter web build`; runs `test:e2e` with 1 retry and a trace on the first retry; and uploads the Playwright report and test results as the `e2e-report` artifact when it fails.
- **AC-11**: A deliberately broken core page (for example, throwing in the recipe page client component) turns the `e2e` job red, and the failure names the test, the locale, and the path.

Mobile

- **AC-12**: An EAS build profile `e2e` produces an Android APK pointed at the live BartendingAppWeb project (EAS `production` environment), with analytics off (`EXPO_PUBLIC_DISABLE_ANALYTICS=true`) and its own `e2e` update channel that no OTA publish targets.
- **AC-13**: `apps/mobile/.maestro/smoke/smoke-all.yaml` runs the mobile smoke flows and fails (non zero exit) on any missing element: read paths in `en` (home, search `Negroni` to the Negroni recipe, the batch panel with servings `8` showing a Campari line), the same read paths again after switching to `es` with `language-option-es` on the account screen, the pantry add, cold restart, remove, cold restart flow with Campari, the shopping list add, cold restart, buy, cold restart, pantry check flow with Lime, and both age gate answers. Every step targets a `testID`, never visible text.
- **AC-14**: Every mobile flow that writes data or exercises the age gate starts with `launchApp: clearState: true`, so it runs as a fresh guest. A cold restart (`stopApp` then `launchApp` without clearing state) is the persistence check, so the list on screen comes from the server, not from memory.
- **AC-15**: `apps/mobile/.eas/workflows/e2e-smoke.yml` runs on every push to `main` and on a manual run (`eas workflow:run`). It gets an `e2e` Android build for the current code, runs `smoke-all.yaml` in a `type: maestro` job on an Android emulator, and uploads the Maestro output (screenshots and logs) as an artifact even when the flow fails.
- **AC-16**: `pnpm --filter mobile test:e2e` runs `smoke-all.yaml` against a local emulator with the `e2e` APK installed, and exits 1 with a clear message when no device is connected.
- **AC-17**: A mobile screen that crashes or never renders fails the flow at its ready `testID` with a timeout, never passes silently.

Shared

- **AC-18**: `pnpm test` (vitest) picks up no Playwright or Maestro file; `pnpm lint` and `pnpm typecheck` pass with the new files; Playwright's report folders, test results, and saved state stay gitignored; `test-preferences.json` names `playwright` as `e2eTool`.

## Decision

**Chosen option**: Option 1: Playwright smoke project beside spec 0058's a11y scans, plus Maestro flows on EAS Workflows, both against the live project with a fresh guest per writing test.

The web app gets a `smoke` Playwright project sharing spec 0058's config, saved guest session, and overlay seeding, run in its own parallel CI job on every push; the Expo app gets Maestro smoke flows run on an Android emulator in EAS Workflows on every push to `main` and on demand.

**Settled RECOMMEND calls** (made at write time; runner up in [rationale.md](rationale.md)):
- **Smoke files are `*.smoke.ts`, not `*.spec.ts`.** Spec 0058's four variant projects match `**/*.spec.ts`, so a different suffix keeps the two suites apart with no change to 0058's projects. The `test:a11y` script names its projects explicitly so it never runs `smoke`.
- **Pinned fixtures**: the Negroni (id `b7e87815-6316-4b9e-988c-6b3d4dfb44fe`, name `Negroni` in both en and es, read from the live catalog 2026-12-20), Campari (`2104121e-8931-4cba-909c-fa525264de84`, `Campari` in en and es) for the pantry and the batch line, Lime (`df0c113f-4caf-446c-ba68-904cd1026c31`, en `Lime`, es `Lima`) for the shopping list. Campari is a Negroni ingredient, so one recipe and one bottle cover read and write paths.
- **Persistence proof is a reload (web) or a cold restart (mobile).** Pantry and shopping list queries are not in the persisted query keys on either app (web `PERSISTED_QUERY_KEY_PREFIXES`, mobile `_layout.tsx`), so what shows after a reload came from Supabase.
- **Mobile builds reuse native work when they can.** The workflow fingerprints the native project and repacks the last matching `e2e` build with the new JavaScript; it does a full build only when the fingerprint changes. If repack is not offered by EAS Workflows at build time, always do a full build (slower, same result).
- **The read paths on web reuse the single saved session; mobile read paths share one fresh launch.** That keeps new guests per run low (web 5, mobile 4) and inside Supabase's per IP anonymous sign in limit.

**Implementation skills**: `playwright-best-practices` (`currents-dev/playwright-best-practices-skill`, `.agents/skills/playwright-best-practices/`) · `eas-workflows` (`expo/skills`, `.agents/skills/eas-workflows/`) · `react-native-best-practices` (`callstackincubator/agent-skills`, `.agents/skills/react-native-best-practices/`) · `nextjs-app-router-patterns` (`wshobson/agents`, `.agents/skills/nextjs-app-router-patterns/`) · `vitest` (`antfu/skills`, `.agents/skills/vitest/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch**:

No database change. The suites write only ordinary guest rows (`pantry_items`, `shopping_list_items`) through the apps' own RPCs, under the guest's own RLS, which the idle guest cleanup (spec 0017) later removes with the guest. New typed, immutable modules:

| Module | Shape | Notes |
|---|---|---|
| `apps/web/e2e/support/fixtures.ts` | `SMOKE_RECIPE = { id, names: { en: "Negroni", es: "Negroni" } }`, `SMOKE_PANTRY_INGREDIENT = { id, names: { en: "Campari", es: "Campari" } }`, `SMOKE_LIST_INGREDIENT = { id, names: { en: "Lime", es: "Lima" } }`, all `as const` | Paths built with the shared `buildRecipeSlugPath` and `localizedPath`, never typed by hand |
| `apps/web/e2e/support/overlays.ts` | `seedOverlaysDismissed(page)` adds the init script from spec 0058 (age gate key and version from `@bartendingapp/shared`, `COOKIE_CONSENT_KEY` from `consent-storage.ts`); `expectOverlaysHidden(page)` | Shared with 0058. Whichever feature builds first extracts it here; 0058's `a11y.spec.ts` imports it instead of inlining the script |
| `apps/web/e2e/support/smoke-test.ts` | a Playwright `test.extend` with an `{ auto: true }` fixture that collects `pageerror` events for the whole test and fails at teardown listing each error and the URL; `gotoOk(page, path)` fails unless the navigation resolves, the final status is 200, and the decoded final path equals `path` (query ignored); `reloadOk(page)` and `clickToOk(page, locator, path)` (waits for the document response the click triggers) apply the same status and path checks; `waitForGuest(page)` waits up to 30 s for a cookie whose name starts with `sb-` and contains `auth-token`, else fails "anonymous session not created" | AC-7 in one place. Every smoke file imports `test` and `expect` from this module, never from `@playwright/test`, and navigates only through these helpers. `freshGuest` is `test.use({ storageState: { cookies: [], origins: [] } })` at file level, which overrides the project `storageState` |
| `apps/web/e2e/support/messages.ts` | `messagesFor(locale)` returns the imported `apps/web/messages/<locale>.json` (en and es only) | Every visible text locator reads its string from here, never a literal |
| `apps/web/e2e/smoke/read-paths.smoke.ts` | one `describe` per locale in `["en", "es"]`, tests `home`, `search to recipe with batch`, `privacy` | Reuses the saved session (AC-8) |
| `apps/web/e2e/smoke/pantry.smoke.ts`, `shopping-list.smoke.ts`, `age-gate.smoke.ts` | en only, each under `freshGuest` | Age gate tests skip `seedOverlaysDismissed`; they dismiss consent by seeding only `COOKIE_CONSENT_KEY` so the banner never covers the gate buttons |
| `apps/mobile/.maestro/smoke/*.yaml` | `smoke-all.yaml` calls `read-paths.yaml` (env `LOCALE`, `RECIPE_NAME`), `pantry.yaml`, `shopping-list.yaml`, `age-gate-yes.yaml`, `age-gate-no.yaml` | Pinned ids passed as flow `env`, the same ids as the web fixtures |

**State transitions**: none.

**API surface** (scripts, config, CI jobs, flows; no HTTP endpoints):

| Surface | Kind | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `pnpm --filter web test:e2e` | script, `playwright test --project=smoke` (the `setup` dependency runs first) | env `CI`; Supabase env from `.env.local` locally; a prior `pnpm --filter web build` | pass or fail per test, `playwright-report/`, `test-results/` | none | page threw, wrong status or path (AC-7); a locator never visible |
| `pnpm test:e2e` | root script, `pnpm --filter web test:e2e` | same | same | none | same |
| `pnpm --filter web test:a11y` | script, changed to `playwright test --project=desktop-light --project=desktop-dark --project=phone-light --project=phone-dark` | as spec 0058 | as spec 0058 | none | as spec 0058 |
| `apps/web/playwright.config.ts` | config, spec 0058's shape plus project `smoke`: `testMatch: "**/*.smoke.ts"`, `...devices["Desktop Chrome"]`, `colorScheme: "light"`, `reducedMotion: "reduce"`, `storageState: "e2e/.auth/state.json"`, `dependencies: ["setup"]` | `CI` | n/a | n/a | server not up in 120 s |
| `ci.yml` job `e2e` | GitHub Actions job, same shape as 0058's `a11y` job with `timeout-minutes: 15`, `run: pnpm --filter web test:e2e`, artifact `e2e-report` | repository variables `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | job status; artifact on failure (14 day retention) | Actions variables, no secrets | missing variable (AC-10), test failure |
| `eas.json` profile `e2e` | build profile: `"channel": "e2e"`, `"environment": "production"`, `"distribution": "internal"`, `"env": { "EXPO_PUBLIC_DISABLE_ANALYTICS": "true", "EXPO_PUBLIC_SITE_URL": "https://cocktailist-five.vercel.app" }` (the same site URL the `screenshots` profile sets), `"android": { "buildType": "apk" }` | EAS `production` environment variables (Supabase URL and key, set by feature 49) | APK | EAS account | missing env fails the `check-public-env.mjs` build hook (`eas-build-post-install`) |
| `.eas/workflows/e2e-smoke.yml` | EAS workflow, sketched below; follow `store-screenshots.yml` (spec 0060) for the exact current key names | push to main, `workflow_dispatch` | run status, artifact | EAS project linked to the GitHub repo | Maestro on EAS is alpha; see Consequences |
| `pnpm --filter mobile test:e2e` | script, `tsx scripts/e2e-smoke.ts`: checks `adb devices` lists a device, then runs `maestro test .maestro/smoke/smoke-all.yaml` from `apps/mobile` | local emulator with the `e2e` APK installed; Maestro CLI | Maestro exit code | none | no device: exit 1 "no Android device connected" |

EAS workflow sketch (`apps/mobile/.eas/workflows/e2e-smoke.yml`). Key names as of spec 0060's design; EAS Workflows moves fast, so check them against `store-screenshots.yml` and the `eas-workflows` skill at build time. The load bearing parts are the `needs` chain and the single build id handed to the Maestro job.

```yaml
name: E2E smoke (Android)
on:
  push:
    branches: [main]
  workflow_dispatch: {}
jobs:
  fingerprint:
    type: fingerprint
  get_build:
    needs: [fingerprint]
    type: get-build
    params:
      fingerprint_hash: ${{ needs.fingerprint.outputs.android_fingerprint_hash }}
      profile: e2e
      platform: android
  repack:
    needs: [get_build]
    if: ${{ needs.get_build.outputs.build_id }}
    type: repack
    params:
      build_id: ${{ needs.get_build.outputs.build_id }}
  build:
    needs: [get_build]
    if: ${{ !needs.get_build.outputs.build_id }}
    type: build
    params:
      platform: android
      profile: e2e
  smoke:
    needs: [repack, build]
    if: ${{ always() && (needs.repack.outputs.build_id || needs.build.outputs.build_id) }}
    type: maestro
    params:
      build_id: ${{ needs.repack.outputs.build_id || needs.build.outputs.build_id }}
      flow_path: .maestro/smoke/smoke-all.yaml
      # device_identifier: a Pixel class emulator, the same one store-screenshots.yml uses
    # after_maestro_tests: eas/upload_artifact, if: always(), type other, name maestro-smoke,
    # path the Maestro output folder (screenshots and logs)
```

The Maestro job needs no `environment`: the `e2e` APK bakes its public env in at build time. If `type: repack` is not offered, delete the `fingerprint`, `get_build`, and `repack` jobs and always build: `smoke` then needs only `build` and takes `needs.build.outputs.build_id`. Never hand `smoke` a build found by `get_build` without repacking it, because that build carries old JavaScript.

Web test flow, per AC. Locator scoping rule: an ingredient or recipe name can appear in several places on one page (the recipe's own ingredient list, the pantry page's other sections, suggestion rows), so every row assertion is scoped to a list item (`page.locator("main").getByRole("listitem").filter({ hasText: <exact name> })`) inside the region named below, never a bare `getByText`.
- **Read paths** (AC-2): `seedOverlaysDismissed`, `gotoOk(localizedPath(locale, "/"))`, `h1` visible. Then `gotoOk(localizedPath(locale, "/search"))`, fill the search field (located by the label the search page gives its `Input`, read from `messagesFor(locale)`) with `Negroni`. No Enter: the page debounces the input and calls `router.replace` with `?q=` (`search-page-client.tsx`). `expect(page).toHaveURL(/[?&]q=Negroni/)`, then expect the link whose `href` equals `buildRecipeSlugPath(locale, SMOKE_RECIPE)`, `clickToOk` it to that path, and expect `h1` to contain `SMOKE_RECIPE.names[locale]`. The batch panel is the `Card` in `batch-panel.tsx`; give it `aria-labelledby` pointing at its `batch.title` heading (a one line source change that also helps screen readers), so it is `getByRole("region", { name: batch.title })`. Inside it, fill the field labelled `batch.servings` with `8`, then expect a `listitem` containing `SMOKE_PANTRY_INGREDIENT.names[locale]` (`batch-result-lines.tsx` renders lines as `<li>`). Then `gotoOk(localizedPath(locale, "/privacy"))`, `h1` visible.
- **Pantry** (AC-3): `freshGuest`, `seedOverlaysDismissed`, `gotoOk("/en/pantry")`, `waitForGuest`, wait for `pantry.emptyTitle` in `main` (proves the new guest's empty list loaded). Fill the field labelled `pantry.addIngredient` with `Campari`. Suggestions are plain rows, each with a `common.add` button (`pantry-page-client.tsx`), and the query may match several rows, so click `common.add` inside the row whose text is exactly `Campari` (located with `getByText("Campari", { exact: true })` as the `has` filter of the row). Expect the Campari list item in the pantry list. `reloadOk`, expect it. Click the `common.remove` button inside that list item (the button's label carries no ingredient name), expect `pantry.emptyTitle`, `reloadOk`, expect it again.
- **Shopping list** (AC-4): same pattern on `/en/shopping-list` with `shoppingList.addIngredient`, `Lime`, the suggestion row's `common.add`, then the Lime list item's `shoppingList.bought` button (not its `common.remove` button), then `shoppingList.emptyTitle`; then `gotoOk("/en/pantry")` and expect the Lime list item.
- **Age gate** (AC-5, AC-6): `freshGuest`, seed only `COOKIE_CONSENT_KEY`, `gotoOk("/en")`, expect `getByRole("dialog")` with `ageGate.title`. Yes: click `ageGate.yes`, dialog hidden, `reloadOk`, dialog hidden. No: click `ageGate.no`, expect `ageGate.blockedTitle` (the blocked view stays inside the same `role="dialog"`), click `ageGate.mocktailsButton`, dialog hidden and `page.locator('[data-mocktails="notice"]')` visible (the toggle has the same "Mocktails only" text, so never locate the notice by text; if the nav renders it more than once, take the visible one with `.filter({ visible: true }).first()`), `reloadOk`, both still true.

Mobile flow, per AC (all taps by `testID`; screens opened by deep link `cocktailist://<route>` as spec 0060's flows do):
- **Read paths** (AC-13): `launchApp: clearState: true`, wait for and tap `age-gate-confirm`, wait `home-screen`; open `cocktailist://search`, tap `search-input`, `inputText: Negroni` (search runs as you type; no submit), `extendedWaitUntil` `recipe-result-${RECIPE_ID}` is visible, tap it, wait `recipe-title` and assert its text equals `${RECIPE_NAME}`, scroll to `batch-panel`, tap `batch-servings-input`, `inputText: 8`, assert `batch-line-${CAMPARI_ID}` visible. Then open `cocktailist://account`, tap `language-option-es`, and run the same steps with `RECIPE_NAME` for es; finish by tapping `language-option-en`.
- **Pantry** (AC-13, AC-14): clearState launch, confirm age, open `cocktailist://pantry`, wait `pantry-empty`, tap `pantry-add-input`, `inputText: Campari`, tap `ingredient-option-${CAMPARI_ID}`, assert `pantry-item-${CAMPARI_ID}`; `stopApp`, `launchApp`, open pantry, assert the item; tap `pantry-remove-${CAMPARI_ID}`, assert `pantry-empty`; cold restart, assert `pantry-empty`.
- **Shopping list** (AC-13, AC-14): the same with `shopping-add-input`, `ingredient-option-${LIME_ID}`, `shopping-item-${LIME_ID}`, `shopping-buy-${LIME_ID}`, `shopping-empty`, then open pantry and assert `pantry-item-${LIME_ID}`.
- **Age gate** (AC-13): yes: clearState launch, tap `age-gate-confirm`, assert `home-screen`, cold restart, assert `age-gate-confirm` not visible. No: clearState launch, tap `age-gate-deny`, assert `age-gate-blocked`, tap `age-gate-mocktails`, assert `mocktails-badge`, cold restart, assert `mocktails-badge` and no `age-gate-confirm`.
- Each wait uses `extendedWaitUntil` with a 30 s timeout (AC-17).
- Every flow file, not only read paths, starts with `launchApp: clearState: true`, so flow order never matters and a flow that fails midway (say, left in `es`) cannot affect the next one. A fresh emulator starts in `en-US`, so `en` is the starting locale.

New mobile `testID`s (reuse any spec 0060 already added for the same element, keeping its name). Only 6 exist today, so each placement is named:

| testID | Where it goes |
|---|---|
| `home-screen` | the root `View` of `src/app/index.tsx` |
| `search-input` | the search `Input` in `src/app/search.tsx` |
| `recipe-result-<id>` | the pressable result card in the search list (`recipe-card.tsx`, taking the recipe id) |
| `recipe-title` | the title `Text` in `recipe-detail-header.tsx` |
| `batch-panel`, `batch-servings-input`, `batch-line-<ingredientId>` | the root, the servings `Input`, and each result line in `src/recipes/batch-panel.tsx` and `batch-result-lines.tsx` |
| `pantry-add-input`, `shopping-add-input` | the add ingredient `Input` in `src/app/pantry.tsx` and `src/app/shopping-list.tsx` |
| `ingredient-option-<id>` | the add button on each suggestion row, on both screens (both render rows from `useIngredientSearch`; if the row markup is duplicated, set it in both places) |
| `pantry-item-<id>`, `pantry-remove-<id>`, `pantry-empty` | each `FlatList` row, its remove button, and the empty state in `src/app/pantry.tsx` |
| `shopping-item-<id>`, `shopping-buy-<id>`, `shopping-empty` | each row, its bought button, and the empty state in `src/app/shopping-list.tsx` |
| `age-gate-deny` | the existing secondary No `Button` in `age-gate-overlay.tsx` |
| `age-gate-blocked` | the title `Text` in the overlay's denied branch |

Existing and reused: `age-gate-confirm`, `age-gate-mocktails`, `language-option-<locale>`, `mocktails-badge` (on the home screen, `src/app/index.tsx`).

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Web CI build | Supabase URL and publishable key | Actions repository variables `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (shared with 0058's job) |
| Web CI build | PostHog key, site URL | unset on purpose (no analytics events; canonicals fall back to local) |
| Web local run | Supabase env | `apps/web/.env.local` |
| Read paths | locales | the constant `["en", "es"]` in `read-paths.smoke.ts` |
| Read paths | search query | `"Negroni"`, the literal from the scope row |
| Read paths | expected recipe path | `buildRecipeSlugPath` and `localizedPath` from `@bartendingapp/shared`, given `SMOKE_RECIPE` |
| Read paths | expected recipe name per locale | `SMOKE_RECIPE.names` (pinned from `recipe_translations`, 2026-12-20) |
| Read paths | batch servings and expected line | `8` (any valid count from 1 to 500) and `SMOKE_PANTRY_INGREDIENT.names[locale]` |
| Every visible text locator (web) | button, label, heading strings | `apps/web/messages/en.json` and `es.json` through `messagesFor` (`batch.title`, `batch.servings`, `pantry.addIngredient`, `pantry.emptyTitle`, `shoppingList.addIngredient`, `shoppingList.bought`, `shoppingList.emptyTitle`, `ageGate.*`, `common.add`, `common.remove`, the search field label key the search page uses) |
| Mocktails notice (web) | the indicator element | the existing `data-mocktails="notice"` attribute in `site-nav.tsx` |
| Batch panel region (web) | its accessible name | `aria-labelledby` added to the panel `Card`, pointing at its `batch.title` heading |
| Write tests | the ingredient to add | `SMOKE_PANTRY_INGREDIENT` (Campari), `SMOKE_LIST_INGREDIENT` (Lime) |
| Write and age gate tests | the guest | minted by the app's own `ensureAnonymousSession` in a fresh context |
| Read paths | the guest | `e2e/.auth/state.json` from spec 0058's `auth.setup.ts` |
| Overlay dismissal | keys and values | `AGE_CONFIRMED_KEY`, `AGE_GATE_VERSION` (shared), `COOKIE_CONSENT_KEY` (exported by `consent-storage.ts`, per spec 0058) |
| Pass or fail (AC-7) | thrown errors, status, path | Playwright `pageerror` events, `response.status()`, decoded `new URL(page.url()).pathname` |
| Retries and trace | count | `process.env.CI` (1 in CI, 0 locally), `trace: "on-first-retry"` (0058 config) |
| Mobile build | Supabase URL and key | EAS `production` environment variables (feature 49's `eas env:create`) |
| Mobile build | analytics off | `EXPO_PUBLIC_DISABLE_ANALYTICS=true` in the `e2e` profile `env` |
| Mobile flows | recipe, ingredient ids and names | flow `env` in `smoke-all.yaml`, the same pinned values as the web fixtures |
| Mobile es switch | target locale | `language-option-es` testID on the account screen (renders for guests too) |
| Mobile workflow | which build to test | fingerprint of the native project; repack of the matching `e2e` build, or a new build |

**Key invariants**:
- No writing test shares a guest with any other test; nothing cleans up, because each guest is thrown away.
- Read path tests never add, remove, or type into anything that saves, so 0058's shared saved session stays empty for the a11y empty state scans that use the same setup in the same kind of run.
- Every web text locator comes from the locale messages files, and every mobile step targets a `testID`, so a copy change never breaks a test silently and a translation change never needs a test edit.
- A page that throws, redirects, or returns a non 200 document can never pass.
- Fixture paths come from the shared slug builders, never a hand typed URL.
- The `smoke` and a11y projects never run in each other's scripts.

**Security model**:
- Only the public Supabase URL and publishable key are used, as Actions variables (web) and EAS environment variables (mobile). No service role key, no test account, no password secret.
- Every write runs as a fresh anonymous guest under the same RLS as any visitor, touching only that guest's own rows. No admin, service, or account mutation is exercised.
- `e2e/.auth/state.json` holds a short lived guest token and is gitignored.
- Pull requests from forks may not receive repository variables; the `e2e` job then fails at its guard. Solo repo today, accepted (same as 0058).

**Configuration required**:
- GitHub Actions repository variables `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (the same two spec 0058 uses; set once).
- EAS: the project initialized and the `production` environment holding `EXPO_PUBLIC_SUPABASE_URL` and the publishable key (feature 49's account steps), and the EAS project linked to the GitHub repository so pushes to `main` trigger the workflow.
- New dev dependency in `apps/web`: `@playwright/test` (if 0058 has not added it).
- Local tooling for writing mobile flows: Maestro CLI and an Android emulator (already needed by spec 0060). The dev machine is Windows: install the Maestro CLI for Windows (or run it under WSL with the emulator reachable over `adb`), with `maestro` and `adb` on PATH; `scripts/e2e-smoke.ts` spawns both without a shell, the way `store-capture-android.ts` does.
- Source change on web: `aria-labelledby` on the batch panel `Card` (`apps/web/src/recipes/batch-panel.tsx`), pointing at its heading's id.
- `.gitignore` and ESLint `globalIgnores`: the 0058 entries (`apps/web/playwright-report/`, `apps/web/test-results/`, `apps/web/e2e/.auth/`), added by whichever lands first.

**Critical test scenarios** (each maps to an acceptance criterion in ## Requirements):
- Happy path web: after `pnpm --filter web build`, `pnpm test:e2e` passes all tests (3 read tests in each of en and es, pantry, shopping list, two age gate tests), verifies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-5**, **AC-6**, **AC-9**.
- Throw: add `throw new Error("smoke")` to the recipe page client component on a throwaway branch; both recipe read tests fail naming the error and the URL, and the `e2e` job goes red with the report uploaded, verifies **AC-7**, **AC-10**, **AC-11**.
- Silent save failure: block the pantry add RPC with `page.route` returning 500 in a scratch test; the optimistic row may flash, but the post reload check fails, verifies **AC-3**.
- Guest count: note the time, run locally once, count `auth.users where is_anonymous and created_at >= <start>` read only; it is 5 or fewer, verifies **AC-8**.
- Isolation: run the suite with `--workers=4` twice in a row; pantry and shopping list tests pass both times with no leftover rows, verifies **AC-8**.
- Variable guard: rename a repository variable temporarily; the `e2e` job fails at its first step naming it, verifies **AC-10**.
- Suites apart: `test:a11y` lists no `smoke` test and `test:e2e` lists no a11y scan (`--list`); `pnpm test` collects no Playwright file, verifies **AC-1**, **AC-18**.
- Happy path mobile: on a local emulator with the `e2e` APK, `pnpm --filter mobile test:e2e` passes; with no emulator it exits 1 with the message, verifies **AC-13**, **AC-14**, **AC-16**.
- Mobile crash: a throwaway build that throws on the recipe screen fails the flow at `recipe-title` with a timeout and a screenshot in the artifact, verifies **AC-15**, **AC-17**.
- Mobile CI: a push to `main` runs `e2e-smoke.yml`; a second push with only JavaScript changes repacks instead of building (when repack is available), verifies **AC-12**, **AC-15**.

## Build plan

Tracer Bullet: prove each pipe end to end with one thin test first (web: one page through Playwright and the CI job; mobile: one screen through an EAS build and a Maestro job), then thicken path by path. Web and mobile are independent threads; web goes first because its gate (feature 48) is closer.

1. **Gate.** Feature 48's `ci.yml` is green on `main`. If spec 0058 is not built, this feature builds the shared base exactly as 0058 designs it (config with the `setup` project, `auth.setup.ts`, `COOKIE_CONSENT_KEY` export, gitignore and ESLint ignores, repository variables). Satisfies **AC-10**.
2. **Web thin thread, local.** Add the `smoke` project, `support/smoke-test.ts` (the `pageerror`, status, and path guard), `support/overlays.ts` (extracting 0058's inline script if it exists), `support/messages.ts`, `support/fixtures.ts`, and `read-paths.smoke.ts` with only the en home test. Add `test:e2e` scripts, make `test:a11y` name its projects, set `e2eTool: "playwright"`. Build, run, green. Prove the guard: a scratch `page.evaluate` that throws inside `setTimeout` fails the test. Satisfies **AC-1**, **AC-7**, **AC-9**, **AC-18**.
3. **Web thin thread, CI.** Add the `e2e` job to `ci.yml` with the variable guard and artifact upload. Push, see it pass in parallel. Prove red on a throwaway branch with a thrown error on the home page, then delete the branch. Satisfies **AC-10**, **AC-11**.
4. **Web read paths.** Add `aria-labelledby` to the batch panel card, then search to recipe with the batch panel, and privacy, in en, then the same in es. Satisfies **AC-2**.
5. **Web write paths.** `freshGuest`, then the pantry test, then the shopping list test, each with its reload checks. Run the isolation scenario with 4 workers and the guest count check. Satisfies **AC-3**, **AC-4**, **AC-8**.
6. **Web age gate.** Both age gate tests. Satisfies **AC-5**, **AC-6**.
7. **Mobile gate.** Feature 49's Expo account steps are done (`eas init`, `production` environment variables, GitHub repo linked). If not, stop the mobile thread here; the web suite ships on its own.
8. **Mobile thin thread.** Add the `e2e` profile, the `home-screen` and age gate `testID`s, `age-gate-yes.yaml` as the only flow in `smoke-all.yaml`, and `scripts/e2e-smoke.ts` with `test:e2e`. Build the APK, run locally on an emulator, green. Then add `e2e-smoke.yml` (fingerprint, get build, repack or build, maestro, artifact), run it by hand, then confirm a push to `main` triggers it. Prove red with a throwaway build. Satisfies **AC-12**, **AC-14**, **AC-15**, **AC-16**, **AC-17**.
9. **Mobile read paths.** Search, recipe, and batch `testID`s plus `read-paths.yaml`, in en then es through the account language switch. Satisfies **AC-13**.
10. **Mobile write paths and age gate no.** Pantry and shopping list `testID`s and flows with cold restarts, then `age-gate-no.yaml` with `age-gate-deny`, `age-gate-blocked`, `mocktails-badge`. Satisfies **AC-13**, **AC-14**.
11. **Hand off.** Run `/sync` so root `AGENTS.md` gets the `test:e2e` commands and drops "CI not yet installed" if still there, `apps/web/AGENTS.md` gets the smoke and a11y project split and the `*.smoke.ts` rule, and `apps/mobile/AGENTS.md` gets the smoke flows, the `testID` naming, and the `e2e` profile. Satisfies **AC-18**.

## Consequences

**Positive**:
- A crash, a redirect, or a silently failing save on any core web path fails the push, in two locales.
- Mobile gets its first automated guard on a real Android build before store builds and OTA updates.
- The web smoke project reuses 0058's whole setup, so the project runs one Playwright stack, not two.
- The new mobile `testID`s also serve spec 0060's screenshot flows.

**Negative / tradeoffs**:
- Both suites depend on the live BartendingAppWeb project and its catalog. A Supabase outage, or an edit that hides the Negroni, Campari, or Lime, turns them red for reasons unrelated to the change. One CI retry softens outages; a catalog edit needs a fixture update.
- Each web run adds up to 5 guests (more on retries), and each mobile run 4. Idle guest cleanup removes them, but repeated local web runs can hit Supabase's per IP anonymous sign in limit (30 an hour by default), which shows up as "page did not render" style failures.
- The web job costs a second `next build` in parallel with 0058's `a11y` job, a few CI minutes per push.
- Maestro on EAS is alpha. Job types, device names, and repack support may change, and each run spends EAS build minutes. A break on mobile can sit on a feature branch until it reaches `main`, since branches are not tested automatically.
- Android only: an iOS only native break is not caught.
- Mobile tests nothing until feature 49's Expo account steps are done.
- Smoke tests prove paths work, not that they look right; layout and contrast stay with 0058, deeper flows (sign in, AI ideas, submissions) are not covered.

**Neutral**:
- `test:a11y` now names its four projects instead of running every project; spec 0058's AC-1 meaning is unchanged.
- Writing `testID`s into mobile components becomes the norm for any screen a flow touches.
- Merges are not blocked on `e2e` until branch protection is turned on (spec 0039 follow up).

## Follow-up

- [ ] When branch protection lands (spec 0039), require the `e2e` check as well as `a11y`.
- [ ] Amend spec 0058's `test:a11y` script row to name its four projects, and point its overlay seeding at `e2e/support/overlays.ts` (whichever feature builds second does this in code; the spec text should match).
- [ ] `playwright-best-practices` and `eas-workflows` are installed in `.agents/skills/` but not listed in root `AGENTS.md` `## Agent skills`; they belong there (project wide test tooling), via `/sync`.
- [ ] Consider iOS in the mobile workflow once store submission starts, if an iOS only break ever slips through.
- [ ] Consider a signed in smoke path (sign in, sync across devices) once a CI safe test account approach is decided; it needs a password secret this spec avoids.
- [ ] Consider a nightly web smoke run against the production Vercel URL, which would also catch deployment and environment problems `next start` in CI can't see.
