# Verify: automated accessibility checks · spec 0058 · updated 2027-01-01
_Steps derived from spec 0058 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

Two build time changes to the spec's fixture list (chosen by the engineer on 2027-01-01, still to be recorded in the spec by `/architect`): `/popular` now redirects to its first region, so `/en/popular/american` is scanned as `popular-region-en`; and the age gate and consent banner never show together (spec 0037 AC-15), so the overlay scan is two entries, `home-en-age-gate` and `home-en-consent`. That makes 15 fixture entries and 60 scans.

## Commands
- [ ] `pnpm --filter web build`, then `pnpm test:a11y` → 61 passed (60 scans plus the setup step), exceptions list empty → AC-1, AC-2, AC-11
- [ ] In the list output, every fixture id appears once per project (`desktop-light`, `desktop-dark`, `phone-light`, `phone-dark`) → AC-2
- [ ] `home-en-age-gate` asserts the age gate dialog visible and the banner absent; `home-en-consent` asserts the banner's Accept button visible and no dialog; every other scan asserts both absent → AC-3
- [ ] `pnpm exec vitest run apps/web/e2e` → `a11y-policy.test.ts` and `a11y-exceptions.test.ts` pass (exact match on rule, selector, and page; blocking impacts are exactly serious and critical; no blank reason; no duplicate) → AC-4, AC-7
- [ ] Temporarily add a `moderate` finding (or find one in a scan's `axe-results` attachment): the scan logs it under "non blocking findings" and still passes → AC-4
- [ ] `pnpm test` lists no `*.spec.ts` or `*.smoke.ts` file; `pnpm lint` and `pnpm typecheck` pass → AC-14
- [ ] `git check-ignore apps/web/playwright-report apps/web/test-results apps/web/e2e/.auth` prints all three → AC-14
- [ ] Temporarily change the Negroni id in `a11y-pages.ts` to `00000000-0000-4000-8000-000000000000` and run `--grep recipe-en`: fails "page did not render ... status 404" (done 2027-01-01) → AC-6
- [ ] Temporarily point a fixture at `/en/popular`: fails "page did not render ... final path /en/popular/american" (seen on the first run, 2027-01-01) → AC-6
- [ ] Temporarily set `pantry-en`'s ready text to a string that never appears: fails "page did not render", never scans the spinner → AC-1, AC-6
- [ ] Note the time, run `pnpm test:a11y`, then count `auth.users where is_anonymous and created_at >= <start>` read only: 1 (give or take a real visitor) → AC-8
- [ ] Locally, a failing scan is not retried; in CI, a failure shows one retry and a trace in the report → AC-13

## CI
- [ ] Push a branch: `a11y` runs in parallel to `check` and passes with 61 passed (run 53223765638, 2027-01-01) → AC-9, AC-11
- [ ] On a throwaway branch, remove the account menu's `aria-label`: `a11y` fails with `button-name (critical)` on `/en`, naming the variant, and uploads `playwright-report` (run 53225819466, 2027-01-01) → AC-5, AC-12, AC-13
- [ ] On a throwaway branch, point `NEXT_PUBLIC_SUPABASE_ANON_KEY` at a missing variable: `a11y` fails at "Require Supabase variables" with "Missing repository variable NEXT_PUBLIC_SUPABASE_ANON_KEY", every later step skipped (run 53226566069, 2027-01-01) → AC-10
- [ ] `ci.yml` builds with `pnpm --filter web build` (never turbo) and installs Chromium only → AC-9

## Value sourcing
- [ ] CI build reads the Supabase URL and publishable key from the repository variables (`gh variable list` shows both; the job's env block reads `vars.*`)
- [ ] PostHog key and host are unset in CI: no analytics events arrive from a CI run's time window
- [ ] Site URL is unset in CI: the build succeeds and canonicals fall back to the local URL
- [ ] Locally the Supabase env comes from `apps/web/.env.local` (the run's `[WebServer]` log names `.env.local`)
- [ ] Fixture paths come from the shared slug builders and `slugify`: change the Negroni `en` name and the path changes with it
- [ ] Variants come from Playwright `devices["Desktop Chrome"]` and `devices["Pixel 7"]` with `colorScheme` per project
- [ ] Overlay dismissal uses `AGE_CONFIRMED_KEY`, `AGE_GATE_VERSION`, and `COOKIE_CONSENT_KEY` (no copied strings in `e2e/support/overlays.ts`)
- [ ] The anonymous session comes once from `auth.setup.ts` (`setup` project, retries 0), saved to `e2e/.auth/state.json`
- [ ] The rule set is `A11Y_TAGS` and the blocking impacts are `BLOCKING_IMPACTS` in `a11y-policy.ts`
- [ ] Exceptions come only from `a11y-exceptions.ts`, matched on rule, `nodeSelector`, and page id
- [ ] The failure message fields come from axe (`id`, `impact`, `help`, `nodes[].target`, `helpUrl`), plus `testInfo.project.name` for the variant
- [ ] The empty state ready texts come from `en.json` (`pantry.emptyTitle`, `favorites.emptyTitle`, `shoppingList.emptyTitle`), and the banner name from `consent.accept`
- [ ] Favorites waits for the session: on a fresh visit, no `favorites` request is sent before the `sb-...-auth-token` cookie exists (`useFavoriteRecipes` has `enabled: session !== null && ready`)
- [ ] Retries come from `process.env.CI`: 1 in CI, 0 locally

## UI / manual
- [ ] On a recipe page, the "I made this" button's accessible name (devtools accessibility pane or a screen reader) reads "I made this (Negroni)", in en and hi too, with the visible text first → AC-11 (the one fix this build needed)

## Mobile
- [ ] `git diff main -- apps/mobile/eslint.config.js` is empty, and after `/sync`, `apps/mobile/AGENTS.md` has the no lint note with its revisit trigger → AC-15

## Acceptance-criteria coverage
- AC-1 full run, pantry ready text · AC-2 full run, per project ids · AC-3 overlay entries · AC-4 policy tests, moderate finding · AC-5 red run message · AC-6 404, redirect, ready text · AC-7 exceptions tests · AC-8 anonymous user count · AC-9 green CI run, build step · AC-10 guard run · AC-11 full run with empty exceptions, made it button · AC-12 red run · AC-13 retry and trace · AC-14 vitest, ignores, lint, typecheck · AC-15 mobile config and `/sync` note
