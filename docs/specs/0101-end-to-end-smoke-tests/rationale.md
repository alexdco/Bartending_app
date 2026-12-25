# 0101. End to end smoke tests: rationale

## Context

The web and mobile apps have hundreds of vitest unit and integration tests in `packages/shared` and the Supabase checks, but nothing drives a real browser or a real device. A page that crashes on render, a client component that throws after hydration, a save that the optimistic UI shows as done while the server call fails, or a broken locale route all pass every check today. The repo review that produced scope feature 91 (finding I-01) named this as a launch gap: no Playwright config and no `*.test.tsx` on `main`.

The apps sit in a pnpm and Turborepo monorepo: `apps/web` (Next.js App Router on Vercel) and `apps/mobile` (Expo with a custom dev client, EAS Build). Both talk straight to one live Supabase project, BartendingAppWeb, through anonymous guest sessions with row level security. There is no local Supabase stack in daily use, and the catalog (TheCocktailDB import plus custom recipes, translated into nine locales) lives only in that project. Two prior designs shape the ground: spec 0058 designs a Playwright plus axe accessibility suite for web, with one shared anonymous session, overlay seeding, and a parallel CI job, and spec 0060 designs Maestro flows on EAS Workflows for mobile store screenshots. Neither is built yet. CI itself (spec 0039, feature 48) is also not built.

Forces: a solo developer, so the suites must be cheap to keep green and must not need secrets or test accounts to rotate; CI minutes and EAS build minutes cost money; the live project is shared with real visitors, so tests must not leave visible state or touch anyone else's rows; the same core paths exist on both platforms; and the build approach is Tracer Bullet. Without a decision, the first real guard against a crashing page stays the user who hits it.

## Options considered

### Option 1: Playwright smoke project beside 0058, Maestro on EAS Workflows, live project, fresh guest per writing test

Web smoke tests are a `smoke` project in 0058's `playwright.config.ts`, run by their own CI job on every push and pull request. Read paths reuse 0058's single saved guest; writing tests and age gate tests each start a fresh browser context so the app mints a new guest. Mobile smoke flows are Maestro YAML run in a `type: maestro` EAS Workflows job on an Android emulator, on every push to `main` and on demand, against a dedicated `e2e` build profile.

**Pros**:
- One browser stack and one mobile flow stack, each already chosen by an earlier spec, so nothing new to learn or operate.
- Fresh guests make tests parallel safe with no cleanup code and no state leaking between tests or into the a11y empty state scans.
- Only public keys involved; nothing to rotate.
- Separate CI signal for accessibility and for behavior.

**Cons**:
- Depends on the live project and its catalog; outages and catalog edits cause red runs unrelated to the change.
- Two parallel `next build`s per push (a11y and e2e).
- Maestro on EAS is alpha, and mobile runs only on `main` by default.

### Option 2: Hermetic suites against a local Supabase stack

`supabase start` in CI with every migration replayed and a seed holding the fixture recipes and ingredients; Playwright runs against it. Mobile would run on a GitHub hosted emulator pointed at the same local stack.

**Pros**:
- No dependency on the live project; tests can write anything and reset cleanly.
- Catches migration replay problems as a side effect.

**Cons**:
- Replaying 80 plus migrations and seeding a translated catalog adds minutes and a seed to maintain; some migrations reference live only objects (Vault secrets, cron), so replay is not free.
- EAS hosted emulators cannot reach a stack inside a GitHub runner, so mobile would need a GitHub hosted Android emulator, which is slow and flaky.
- Diverges from 0058, which already chose the live project, so the repo would run two backends for browser tests.

### Option 3: One shared signed in test account, tests run in series

All tests sign in as a fixed account (like spec 0060's demo users) and clean up their own rows after each test.

**Pros**:
- Fewest new guests per run.
- Exercises the signed in path too.

**Cons**:
- Needs a password secret in GitHub and EAS, and a reset story when a cleanup fails.
- Tests must run in series, and one failed cleanup breaks every later test until someone fixes the account by hand.

### Option 4: Unify web and mobile on one runner (Maestro for both, or Detox and Playwright behind one harness)

Maestro can drive web pages too; alternatively a wrapper could run both suites from one command.

**Pros**:
- One flow language for both platforms.

**Cons**:
- Maestro's web support is far less capable than Playwright (no `pageerror`, response status, or network routing), which AC-7 needs.
- Throws away 0058's Playwright base and duplicates it.

## Rationale

Option 1 wins because it reuses two stacks earlier specs already picked for the same apps, so the project keeps one browser test tool and one mobile flow tool, and because it keeps the zero secret, live project model that 0058 settled for this exact backend. The live project is the only place the real translated catalog lives; a local stack would mean maintaining a seed that drifts from it, and would not be reachable from EAS. The cost is a dependency on Supabase uptime and on three pinned catalog rows, which one CI retry and a fixture update handle.

Fresh guests per writing test beat a shared account because a solo developer cannot afford a suite that breaks for everyone after one failed cleanup. The app already mints guests on first load, so the isolation is free: an empty context is a new guest with empty lists, and the idle guest cleanup (spec 0017) removes them. Keeping read paths on 0058's one saved session holds new guests per run to 5, inside Supabase's per IP anonymous sign in limit.

Settled RECOMMEND calls and their runners up:
- **`*.smoke.ts` file suffix** over moving 0058's specs into a subfolder: 0058's projects already match `**/*.spec.ts`, so a new suffix separates the suites with no change to 0058's projects. Runner up: `testDir` per project, which works but scatters config.
- **Fail on `pageerror`, non 200 documents, and unexpected redirects** (the engineer's pick) over `console.error`: console noise from libraries would make the suite flaky and need an allow list.
- **Reload or cold restart to prove saves** over trusting the UI: both apps update lists optimistically, so only a fresh read from Supabase proves the RPC worked. Runner up: asserting the mutation response status, which proves the call but not that the list query reflects it.
- **Campari, Lime, and the Negroni as fixtures**: Campari is in the Negroni, so the batch line and the pantry test share one bottle; Lime has a different es name (`Lima`), which matters for any future es write test. Runner up: picking ingredients at run time by query, which avoids pins but makes failures harder to read.
- **Fingerprint and repack on EAS** over a full build every push: most changes are JavaScript only, and repack reuses the native build. Runner up: always build, slower but simpler, and the fallback if repack is not available.
- **A dedicated `e2e` EAS profile** (the engineer's pick) over reusing `screenshots` or `preview`: its own channel means no OTA update ever swaps the bundle under test, and analytics stay off.
- **Web job on every push, mobile on `main` plus manual** (the engineer's picks): web runs are cheap and parallel; an EAS build per branch push is not.

The engineer chose to put mobile in this spec rather than a follow up. That is sound because the paths and fixtures are the same, but it makes the mobile half depend on feature 49's Expo account steps; the build plan isolates that so the web half ships regardless.
