# Scope: Bartending App

A recipe and pantry app for home bartenders: search cocktail recipes with instructions and images, track what is in your pantry, get drink ideas from what you already have, and browse popular drinks by region. Sign in is optional; guests get the full experience on device, signing in adds sync across devices.

**Build approach:** Tracer Bullet (prove the whole pipe works end to end with one thin real thread, then thicken it one segment at a time).
**Workflow:** Beta (after /develop: `/check verify`, then `/test`). The project default level of rigor. `/architect` is the recommended first stop for a feature with a real decision, but skippable when you already know the build. Any feature can carry its own tag (e.g. `· GA`) to do more or less.

_These are recommendations to keep your build orderly, not requirements. Skip anything that does not fit: if you already know how to build a feature, use `/develop` and skip `/architect`. You decide when a feature is `done`._

## At a glance

| # | Feature | Phase | Status |
|---|---------|-------|--------|
| 1 | Stack & architecture | Foundation | done |
| 2 | Coding standards & tooling | Foundation | in-progress |
| 3 | Data model | Foundation | done |
| 4 | Design system & UI foundation | Foundation | done |
| 5 | Recipe search and detail (core loop) | Slice 1 | in-progress |
| 6 | Guest pantry | Slice 2 | in-progress |
| 7 | Drink ideas from pantry | Slice 3 | in-progress |
| 8 | AI generated pantry drink ideas | Slice 4 | in-progress |
| 9 | Sign in and cross device sync | Slice 5 | in-progress |
| 10 | Recipe recommendations | Slice 6 | in-progress |
| 11 | Popular drinks by region | Slice 7 | done |
| 12 | SEO for public recipe pages | Slice 8 | in-progress |
| 13 | Privacy policy and cookie consent | Slice 9 | in-progress |
| 14 | Basic product analytics | Slice 10 | in-progress |
| 15 | Recipe favoriting | Slice 11 | in-progress |
| 16 | Idle anonymous account cleanup job | Slice 12 | in-progress |
| 17 | Personalized homepage | Slice 13 | in-progress |
| 18 | Green and charcoal rebrand | Foundation | in-progress |
| 19 | User profile and nav badge | Slice 14 | in-progress |
| 20 | Sentry error monitoring | Slice 15 | planned |
| 21 | Cron job run monitoring | Slice 16 | planned |
| 22 | Mobile friendly collapsible nav | Slice 14 | in-progress |
| 23 | Multi language support | Slice 17 | in-progress |
| 24 | Recipe ingredient unit conversion | Slice 18 | done |
| 25 | Batch cocktail conversion | Slice 19 | in-progress |
| 26 | Bartender Mode | Slice 20 | in-progress |
| 27 | Recipe rating | Slice 21 | done |
| 28 | Learn section | Slice 22 | done |
| 29 | Learn quizzes | Slice 23 | in-progress |
| 30 | Recipe comments | Slice 24 | done |
| 31 | Comment moderation admin UI | Slice 25 | in-progress |
| 32 | Admin recipe management | Slice 26 | in-progress |
| 33 | Shopping list | Slice 27 | in-progress |
| 34 | Recipe comment photos | Slice 28 | in-progress |
| 35 | Admin privilege escalation fix | Hardening | in-progress |
| 36 | Privacy page crash and real contact | Hardening | planned |
| 37 | Production site URL, canonicals, and crawl rules | Hardening | done |
| 38 | Locale aware links | Hardening | in-progress |
| 39 | Learn article accuracy pass | Hardening | in-progress |
| 40 | AI quota abuse via anonymous sessions | Hardening | in-progress |
| 41 | Finish Spanish UI translation | Hardening | in-progress |
| 42 | Batch calculator correctness | Hardening | in-progress |
| 43 | Shopping list follow ups | Hardening | done |
| 44 | Recipe catalog cleanup | Hardening | in-progress |
| 45 | Brand, metadata, and launch readiness | Hardening | in-progress |
| 46 | Empty states, UX polish, and accessibility | Hardening | in-progress |
| 47 | Recipe page performance | Hardening | in-progress |
| 48 | Repo hygiene | Hardening | in-progress |
| 49 | EAS build and submit setup | Hardening | in-progress |
| 50 | Self hosted recipe images | Hardening | done |
| 51 | Quiz answer source links | Slice 23 | in-progress |
| 52 | Recipe drink style, tips, and allergens | Slice 29 | in-progress |
| 53 | Google and Apple sign in | Slice 30 | in-progress |
| 54 | Brazilian Portuguese and language agnostic locales | Slice 31 | in-progress |
| 55 | Staples in AI drink ideas | Hardening | done |
| 56 | Learn route caching | Hardening | in-progress |
| 57 | Batch calculator v2 | Hardening | in-progress |
| 58 | Locale aware number formatting | Hardening | in-progress |
| 59 | Catalog freshness rules | Hardening | in-progress |
| 60 | Store listing copy and app icon | Hardening | in-progress |
| 61 | Automated accessibility checks | Hardening | in-progress |
| 62 | Search sort control | Slice 32 | in-progress |
| 63 | Comment safety | Slice 33 | in-progress |
| 64 | Translate Learn and quizzes | Slice 34 | planned |
| 65 | Ingredient substitution suggestions | Slice 35 | in-progress |
| 66 | Shared shift log | Slice 36 | planned |
| 67 | Mocktails only mode | Slice 37 | in-progress |
| 68 | User submitted recipes | Slice 38 | in-progress |
| 69 | French | Slice 39 | in-progress |
| 70 | Russian | Slice 39 | done |
| 71 | Hindi | Slice 39 | in-progress |
| 72 | Japanese | Slice 39 | in-progress |
| 73 | Korean | Slice 39 | in-progress |
| 74 | Simplified Chinese | Slice 39 | in-progress |
| 75 | Arabic | Slice 39 | planned |
| 76 | European Portuguese | Slice 39 | planned |
| 77 | Accent insensitive search | Slice 39 | planned |
| 78 | Korean initial consonant search | Slice 39 | planned |
| 79 | Traditional to Simplified search folding | Slice 39 | planned |
| 80 | Traditional Chinese | Slice 39 | planned |
| 81 | Drink idea names and garnish | Hardening | in-progress |
| 82 | Store screenshots and preview video | Hardening | in-progress |
| 83 | Mobile hardcoded strings sweep | Hardening | planned |
| 84 | Wine, beer, and sake ingredient category | Hardening | in-progress |
| 85 | Private comment photo storage | Hardening | in-progress |
| 86 | Display name screening | Hardening | in-progress |
| 87 | Web security headers | Hardening | in-progress |
| 88 | Submission edits and the daily cap | Hardening | done |
| 89 | Mobile tab icons and glass placeholder | Hardening | planned |
| 90 | One shared Claude model constant | Hardening | done |
| 91 | End to end smoke tests | Hardening | in-progress |
| 92 | Launch verify backlog | Hardening | planned |
| 93 | Buy one bottle, unlock more drinks | Slice 40 | in-progress |
| 94 | Share and print a recipe | Slice 40 | in-progress |
| 95 | Party planner | Slice 40 | in-progress |
| 96 | Named collections | Slice 40 | in-progress |
| 97 | Drink strength estimate | Slice 40 | in-progress |
| 98 | Make it a mocktail | Slice 40 | in-progress |
| 99 | Home bar starter kit | Slice 40 | in-progress |
| 100 | Snap your bottles | Slice 40 | in-progress |
| 101 | Personal recipe notes and made it log | Slice 40 | in-progress |
| 102 | Save my version of a recipe | Slice 40 | in-progress |
| 103 | Guided make it mode | Slice 40 | in-progress |
| 104 | Filter by glassware and tools | Slice 40 | in-progress |
| 105 | Homemade syrup tracker | Slice 40 | in-progress |
| 106 | Taste based discovery | Slice 40 | in-progress |
| 107 | Drink of the day and seasonal picks | Slice 40 | in-progress |
| 108 | Technique glossary links | Slice 40 | in-progress |
| 109 | Food pairing suggestions | Slice 40 | in-progress |
| 110 | Offline web app | Slice 40 | in-progress |
| 111 | Weekly drink idea digest | Slice 40 | planned |
| 112 | Pour cost and menu pricing | Slice 40 | planned |
| 113 | Guest menu with QR code | Slice 40 | planned |
| 114 | Community creator pages | Slice 40 | in-progress |
| 115 | Admin Learn article management | Slice 41 | in-progress |
| 116 | Emerald Speakeasy palette | Foundation | in-progress |
| 117 | Mobile stack navigation | Slice 42 | in-progress |
| 118 | iOS check of mobile stack navigation | Slice 43 | planned |
| 119 | Modal capture flows on mobile | Slice 43 | done |
| 120 | Open shared links in the app | Slice 43 | in-progress |
| 121 | Mobile pantry strings to i18next | Slice 43 | done |
| 122 | Mocktail version beyond the recipe page | Slice 43 | in-progress |
| 123 | Shared matching CTE | Slice 43 | planned |
| 124 | Dismiss an unlock suggestion | Slice 43 | done |
| 125 | Swap editing admin page | Slice 43 | done |
| 126 | Swaps for home users | Slice 43 | in-progress |
| 127 | Party plan sharing with a co-host | Slice 43 | in-progress |
| 128 | Per ingredient bottle sizes | Slice 43 | planned |
| 129 | Citrus fruit count and mobile plan print | Slice 43 | planned |
| 130 | AI drink idea name variety | Slice 43 | in-progress |
| 131 | Decimal separator rule in drink idea steps | Slice 43 | planned |
| 132 | Manual order in a collection | Slice 43 | in-progress |
| 133 | Glossary admin tab | Slice 43 | in-progress |
| 134 | More syrup kinds and Learn coverage | Slice 43 | in-progress |
| 135 | Connected accounts section | Slice 43 | planned |
| 136 | Password for provider only accounts | Slice 43 | planned |
| 137 | Apple revoke on web and Android deletes | Slice 43 | planned |
| 138 | Google One Tap on web | Slice 43 | planned |
| 139 | Translated merge aliases | Slice 43 | in-progress |
| 140 | Canadian French | Slice 43 | planned |
| 141 | No break space between number and unit | Slice 43 | planned |
| 142 | Scale whole items as prep counts | Slice 43 | in-progress |
| 143 | Classify recipes with no method | Slice 43 | in-progress |
| 144 | Strainer and muddler as gear | Slice 43 | done |
| 145 | Starter kit budget tier | Slice 43 | in-progress |
| 146 | Strength data upkeep | Slice 43 | in-progress |
| 147 | Suspend posting for repeat offenders | Slice 43 | planned |
| 148 | Accessibility scans of filled and signed in pages | Slice 43 | planned |
| 149 | Bartender search 86'd marker | Slice 43 | in-progress |
| 150 | Mobile accessibility lint | Slice 43 | planned |
| 151 | Caching for other public pages | Slice 43 | planned |
| 152 | Monetization | Slice 43 | planned |
| 153 | Substitute aware pantry matching | Slice 43 | planned |
| 154 | Public starter kit page | Slice 43 | in-progress |
| 155 | Mobile offline parity | Slice 43 | planned |
| 156 | Store keyword tuning | Slice 43 | planned |
| 157 | Fuzzy search on translated names | Slice 43 | planned |
| 158 | Mobile ingredient list strings to i18next | Slice 43 | planned |
| 159 | Offline recipe reading on mobile | Slice 43 | in-progress |
| 160 | Standalone batch calculator | Slice 44 | done |

## Foundations

### 1. Stack & architecture · done
Decide the stack for a product spanning mobile and web from one backend (recipe data source, mobile framework, web framework, API layer, hosting), then scaffold a runnable project so every later slice builds on real structure.
**Done when:** the stack is recorded in a spec and the empty scaffold boots locally (mobile and web) and passes build.
- [x] Decide the stack (spec): `/architect stack & architecture`
- [x] Scaffold from the decision: `/develop stack & architecture`
- [x] Smoke check it runs: `/test`
Spec [0001](../specs/0001-stack-and-architecture.md) · code in `apps/web`, `apps/mobile`, `packages/shared`

### 2. Coding standards & tooling
Capture conventions, then install lint, format, and pre-commit enforcement from the real scaffolded project.
**Done when:** root `AGENTS.md` reflects the real stack, and lint/format/pre-commit run clean.
- [x] Capture conventions + tooling choices: `/audit`
- [x] Install the tooling: `/develop tooling`
- [ ] Check it runs clean: `/test`
code in root `package.json`, `turbo.json`, `.prettierrc.json`, `.husky/`, plus per-package `eslint.config.*` and `typecheck` scripts

### 3. Data model · done
Core entities every feature builds on: recipes, ingredients, pantry items, users (optional accounts), favorites, regions/tags. Recipes and ingredient reference data are sourced from a public cocktail API and cached locally.
**Done when:** entities and relationships support search, pantry, generation, favorites, and region filtering without a breaking migration.
- [x] Design it (spec): `/architect data model`
- [x] Build it: `/develop data model` — applied to the live Supabase project `BartendingAppWeb` (ctuzjhhpnkkhooneporu) via the Supabase MCP server
  - [x] Migration, indexes, and RLS policies for all seven tables (recipes, ingredients, recipe_ingredients, tags, recipe_tags, pantry_items, favorites), satisfies AC-1, AC-2, AC-3, AC-5, AC-6, AC-7 — applied from `supabase/migrations/20260906202328_core_data_model.sql`; a follow up migration (`20260907000343_harden_search_path_and_extension_schema.sql`) pinned the `set_updated_at` function's search_path and moved `pg_trgm` into an `extensions` schema, clearing both security advisories
  - [x] Full text and trigram search indexes for recipe/ingredient search, satisfies AC-1 — applied in the same migration
  - [x] Generated TypeScript types in `packages/shared`, satisfies AC-1 through AC-5 — regenerated for real in `packages/shared/src/database.types.ts` from the live schema via the Supabase MCP type generator
  - [x] Import job (upsert, transactional, reconciliation via `deleted_at`), satisfies AC-6 — run twice against the live project (426 recipes, 293 ingredients, 60 tags, 1662 recipe_ingredients, 635 recipe_tags both times, confirming idempotent reimport); a within-recipe ingredient/tag name collision (two source names normalizing to the same canonical row) was hit on the first run and fixed in `20260907001512_import_catalog_dedupe_join_rows.sql` (`on conflict (recipe_id, ingredient_id) / (recipe_id, tag_id) do nothing`)
- [x] Verify it: `/check verify data model` — PASS. All 7 ACs met live against BartendingAppWeb; reconciliation (AC-6) exercised end to end (soft delete + restore via real reimport); RLS/grants (AC-7) confirmed via live policy introspection. `region` browsing (part of AC-5) has no data yet, expected per spec's own Follow-up (tagging method deferred to the recipe search and detail feature).
- [x] Test it: `/test data model` — 26 vitest tests in `packages/import-job/src/{transform,theCocktailDb}.test.ts` (AC-1, AC-5, AC-6 import side); AC-4 already covered by `packages/shared/src/pantryMatching.test.ts`; DB side AC-2/3/6/7 stay verified live (no local Postgres harness)
Spec [0002](../specs/0002-data-model.md) · code in `supabase/migrations`, `packages/shared/src/database.types.ts`, `packages/import-job`

### 4. Design system & UI foundation · done
Visual language, layout primitives, and base components shared by mobile and web so recipe cards, pantry chips, and detail pages feel cohesive and accessible (WCAG AA).
**Done when:** `design.md` covers type/color/spacing/components, and base components handle focus and keyboard on web and touch targets on mobile.
- [x] Design it (spec): `/architect design system & UI foundation`
- [x] Build it: `/develop design system & UI foundation`
  - [x] Write `docs/design/design.md` (tokens, typefaces, spacing, radii) and its automated WCAG contrast test in `packages/shared` (`tokens.test.ts`, 16 pairs, all passing), satisfies AC-2, AC-5, AC-6
  - [x] Shared TypeScript token module in `packages/shared` (`tokens.ts`: semantic color/spacing/type/radii tokens, both themes), satisfies AC-1
  - [x] Wire tokens into web (Tailwind v4 + generated `@theme` block, CSS variables, `prefers-color-scheme`, Fraunces/Inter via `next/font`) and mobile (`useTheme()` hook over `Appearance`, replacing the scaffold `theme.ts`/`global.css`; a `LegacyColors`/`useLegacyTheme()` shim keeps the pre-existing Expo starter screens compiling untouched), satisfies AC-1, AC-2
  - [x] Build the core component set (Button, Text, Card, Chip, Input, Spinner, EmptyState) on both platforms; web uses native elements plus Radix `Toggle` for Chip (a native `<button>` needs no Radix wrapper), mobile via `StyleSheet` with accessibility props and 44×44 minimum hit targets, satisfies AC-3, AC-4
  - [x] Document the finished component inventory (real props, states, bases) in `docs/design/design.md`, satisfies AC-6
- [x] Verify it: `/check verify design system & UI foundation` — PASS. All 6 ACs met with live evidence (fresh typecheck/lint/test/build, a temporary live render of all 7 components on web and mobile). Mobile's full on-device visual/touch confirmation wasn't possible (no simulator in this environment); confirmed via compiled bundle content instead.
- [x] Test it: `/test design system & UI foundation` — 25 new vitest tests: `packages/shared/src/contrastRatio.test.ts` (WCAG math, AC-5), `tokens.test.ts` extended (theme key parity, hex validity, pair parity, scale ordering; AC-1, AC-2, AC-5), `apps/web/src/app/theme.generated.test.ts` (generated CSS matches tokens: dark default, light media query, `data-theme` overrides, `@theme` exposure; AC-1, AC-2). Components and theme hooks not covered, since there's no jsdom/Testing Library or React Native test setup yet
Spec [0003](../specs/0003-design-system-ui-foundation/index.md) · code in `packages/shared`, `apps/web`, `apps/mobile`, `docs/design/design.md`

### 18. Green and charcoal rebrand
Replaces the dark amber and copper "cocktail bar" palette from feature 4 with a dark charcoal and green palette, matching a reference screenshot; also grows Card corner radius and switches Chip's selected state to a solid accent fill. Colors only: font, spacing, and structure are unchanged.
**Done when:** both themes in `packages/shared/src/tokens.ts` use the new palette, the WCAG contrast test still passes, Card and Chip reflect the new radius/fill, `docs/design/design.md` is updated, and no screen in either app still shows the old amber/copper colors.
- [x] Design it (spec): `/architect green and charcoal rebrand`
- [x] Build it: `/develop green and charcoal rebrand`
  - [x] Replace dark/light color token values in `packages/shared/src/tokens.ts` and confirm the WCAG contrast test still passes, satisfies AC-1, AC-2, AC-3 — all 16 `verifiedContrastPairs` pass (`pnpm test`)
  - [x] Update Card radius and Chip selected fill on both web and mobile, satisfies AC-4 — Card now uses `radius.large` on both platforms; web Chip's selected state already used a solid `color.accent` fill (Radix `data-[state=on]`), mobile Chip's selected state already used `theme.accent`/`theme.accentText`, so both were already compliant once the token values changed
  - [x] Update `docs/design/design.md`'s palette and component notes, satisfies AC-5
  - [x] Visual pass (via source search, not a live render) over the repo for leftover amber/copper hex values, satisfies AC-6 — none found outside the regenerated `apps/web/src/app/theme.generated.css` (rebuilt via `pnpm --filter web generate-theme`) and stale `.next/` build cache (regenerates on next build); a live on-screen check in both apps still hasn't been done in this environment
- [ ] Verify it: `/check verify green and charcoal rebrand`
- [ ] Test it: `/test green and charcoal rebrand`
Spec [0014](../specs/0014-green-charcoal-rebrand/index.md) · code in `packages/shared`, `apps/web`, `apps/mobile`, `docs/design/design.md`

## Slice 1: Recipe search and detail (core loop)

### 5. Recipe search and detail (core loop)
The thinnest real thread through the whole product: a user (signed in or guest) searches cocktail recipes by name or ingredient, sees results with images, and opens a detail page with full instructions and image. Works on mobile and web against the real recipe data source. No pantry, no generation, no accounts yet.
**Done when:** a user can search, see image backed results, open a detail page with instructions, and it works on both mobile and web against real data.
- [x] Design it (spec): `/architect recipe search and detail`
- [x] Build it: `/develop recipe search and detail`
  - [x] `search_recipes` Postgres function (union search, ranking, pagination, soft delete exclusion) plus regenerated shared types, satisfies AC-1, AC-2, AC-3, AC-5
  - [x] Web image config (`next.config.ts` TheCocktailDB domain), satisfies AC-6
  - [x] Shared query layer (`searchRecipes`/`useRecipeDetail` TanStack Query hooks) and `RecipeCard`/`RecipeDetailHeader` components on spec 0003's design system, satisfies AC-1 through AC-8
  - [x] Web search page (`/`) and detail page (`/recipes/[id]`), satisfies AC-1 through AC-8
  - [x] Mobile Search tab and detail screen (pushed via Expo Router), satisfies AC-1 through AC-8
  - [x] Cross platform parity check (same query, same live data, both platforms), satisfies AC-9
- [ ] Verify it: `/check verify recipe search and detail` · last run 2026-10-26: BLOCKED (web passes every AC including AC-5; mobile steps and AC-9 parity still need an emulator or phone)
  - [x] Fix AC-5 ranking: `/debug recipe search ranking`. Applied live 2026-10-26; checked: "margarita" returns Margarita first, "gin" returns Gin names first. `search_recipes` gives every full text name match the same `ts_rank`, so ties fall to A to Z and "House Margarita" outranks "Margarita" (same for "gin"). Fix written as `supabase/migrations/20261010140000_search_recipes_rank_fix.sql` (length normalized `ts_rank`, trigram fallback moved to its own bucket after full text) and verified against live data with a read only query; apply it in the SQL editor, then rerun `/check verify`
- [x] Test it: `/test recipe search and detail` — closed on a layout only change to `RecipeDetailHeader` (centered `max-w-3xl` hero, `sizes` hint corrected to 768px); no new tests, since class names and image hints aren't durable assertions and `apps/web` has no component test setup yet
Spec [0004](../specs/0004-recipe-search-and-detail/index.md) · code in `supabase/migrations`, `packages/shared`, `apps/web`, `apps/mobile`

## Slice 2: Guest pantry

### 6. Guest pantry
A pantry list a user (guest or signed in) can add and remove ingredients from, stored on device. This is the segment the generator and recommendations later depend on.
**Done when:** a user can add, remove, and view pantry ingredients, and it persists across app restarts on device.
- [x] Design it (spec): `/architect guest pantry`
- [x] Build it: `/develop guest pantry`
  - [x] Anonymous session bootstrap on both platforms (`ensureAnonymousSession`, persisted storage, wired into mobile `_layout.tsx` and web `providers.tsx`), satisfies AC-10
  - [x] `search_ingredients` Postgres function plus the shared `pantry.ts` fetch/add/remove layer, satisfies AC-1, AC-2, AC-9
  - [x] Shared TanStack Query hooks with optimistic update and rollback, satisfies AC-6, AC-7, AC-8
  - [x] Dedicated pantry screen/page (mobile and web) with the ingredient search picker and empty state, satisfies AC-1, AC-2, AC-3
  - [x] Recipe detail inline add and "already in pantry" marker, plus cross platform parity check, satisfies AC-4, AC-5
- [ ] Verify it: `/check verify guest pantry`
- [ ] Test it: `/test guest pantry`
Spec [0005](../specs/0005-guest-pantry.md) · code in `packages/shared`, `apps/web`, `apps/mobile`, `supabase/migrations`

## Slice 3: Drink ideas from pantry

### 7. Drink ideas from pantry
Filters the existing recipe library down to drinks the user can make now (or is close to making) with what is in their pantry.
**Done when:** given pantry contents, the user sees a list of matching or near matching real recipes, ranked by fewest missing ingredients.
- [x] Design it (spec): `/architect drink ideas from pantry`
- [x] Build it: `/develop drink ideas from pantry`
  - [x] `match_recipes_to_pantry` Postgres function (one ranked, paginated list at or under the near match cutoff, short recipe floor exception, session required), satisfies AC-1, AC-2, AC-3, AC-6, AC-7, AC-9 — applied to the live Supabase project `BartendingAppWeb` (ctuzjhhpnkkhooneporu) via `supabase/migrations/20260907133100_match_recipes_to_pantry_function.sql`; security advisor clean, verified live (no-session 28000 error, missing-count-exception qualifying a 0.5 ratio recipe)
  - [x] Extend spec 0005's pantry mutation hooks to also invalidate the drink ideas query key, satisfies AC-5 — both apps' `use-pantry-mutations.ts`
  - [x] Shared `drinkIdeas.ts` fetch function in `packages/shared`, plus a `useDrinkIdeas()` infinite query hook per app (web and mobile, matching the existing per-app hook pattern used by `useRecipeSearch`, since shared has no React dependency), satisfies AC-1, AC-2, AC-3, AC-8
  - [x] `RecipeCard` missing ingredients prop, satisfies AC-2 — both apps' `recipe-card.tsx`, using a shared `formatMissingIngredients` truncation helper
  - [x] Dedicated drink ideas screen/page (mobile and web), client side section split, empty state, and retryable error state, satisfies AC-1 through AC-4, AC-6, AC-8 — `apps/web/src/app/drink-ideas/page.tsx` (+ nav link) and `apps/mobile/src/app/drink-ideas.tsx` (+ tab entry)
  - [x] Cross platform parity check — both apps share identical query keys, page size/cutoff constants, and section split logic via the same `fetchDrinkIdeaMatches`
- [ ] Verify it: `/check verify drink ideas from pantry`
- [ ] Test it: `/test drink ideas from pantry`
Spec [0006](../specs/0006-drink-ideas-from-pantry/index.md) · code in `packages/shared`, `apps/web`, `apps/mobile`, `supabase/migrations`

## Slice 4: AI generated pantry drink ideas

### 8. AI generated pantry drink ideas
On top of the recipe matching, offer an AI generated novel drink idea from the pantry contents when no strong existing match is found (or as an extra option).
**Done when:** a user can request a generated idea from their pantry and receives a plausible, safely worded original recipe with ingredients and steps, clearly labeled as generated.
- [x] Design it (spec): `/architect AI generated pantry drink ideas`
- [x] Build it: `/develop AI generated pantry drink ideas`
  - [x] `ai_generation_quota` migration (no client RLS policy, atomic reservation), satisfies AC-4, AC-8 — applied to the live Supabase project `BartendingAppWeb` (ctuzjhhpnkkhooneporu) via `supabase/migrations/20260907145247_ai_generation_quota.sql` and `supabase/migrations/20260907145830_reserve_ai_generation_quota_function.sql` (atomic reservation function); verified live (two-of-two-then-reject test against a temporary user, cleaned up), security advisor clean (only the expected `rls_enabled_no_policy` info lint, by design)
  - [x] `generate-drink-idea` Supabase Edge Function (auth check, pantry read, quota reservation, Claude Haiku call via `messages.parse()`, pantry verification, retry/error handling, Sentry), satisfies AC-1, AC-4, AC-6, AC-7, AC-8 — `supabase/functions/generate-drink-idea/index.ts`, deployed and ACTIVE on the live project; `ANTHROPIC_API_KEY` (and optional `SENTRY_DSN`) must still be set as Edge Function secrets by the engineer (no MCP tool available here to set secrets; the CLI needs an interactive `supabase login` this environment can't do)
  - [x] Shared `generateDrinkIdea.ts` fetch wrapper in `packages/shared`, satisfies AC-1, AC-6, AC-7 — `packages/shared/src/generateDrinkIdea.ts`, exported from `packages/shared/src/index.ts`
  - [x] Generate action and result card on the drink ideas page (spec 0006), both apps, satisfies AC-1 through AC-4, AC-6, AC-7 — web: `apps/web/src/drink-ideas/{use-generate-drink-idea.ts,generated-recipe-card.tsx}` wired into `drink-ideas-page-client.tsx`; mobile: `apps/mobile/src/drink-ideas/{use-generate-drink-idea.ts,generated-recipe-card.tsx}` wired into `apps/mobile/src/app/drink-ideas.tsx`
  - [x] Cross platform parity check — both apps share the same `generateDrinkIdea` fetch wrapper, the same minimum pantry gate, and the same error-reason-to-message mapping
- [ ] Verify it: `/check verify AI generated pantry drink ideas`
- [ ] Test it: `/test AI generated pantry drink ideas`
Spec [0007](../specs/0007-ai-generated-pantry-drink-ideas/index.md) · code in `packages/shared`, `apps/web`, `apps/mobile`, `supabase/functions`, `supabase/migrations`

## Slice 5: Sign in and cross device sync

### 9. Sign in and cross device sync
Optional sign in. Guests keep full functionality on device; signing in syncs pantry, favorites, and preferences to the account and across devices.
**Done when:** a signed out user retains full guest functionality; a signed in user's pantry and favorites sync across two devices.
- [x] Design it (spec): `/architect sign in and cross device sync`
- [x] Build it: `/develop sign in and cross device sync`
  - [x] `user_preferences` migration and RLS policies, satisfies AC-9 — applied live via `supabase/migrations/20260907201908_user_preferences.sql`; security advisor clean
  - [x] Shared `auth.ts` (sign up/in/out, password reset, change email) and `preferences.ts` in `packages/shared`, satisfies AC-1 through AC-3, AC-5 through AC-8
  - [x] `delete-account` Edge Function and shared wrapper, satisfies AC-10 — `supabase/functions/delete-account/index.ts`, deployed and ACTIVE
  - [x] Account/profile screen or page (mobile and web) and the shared auth callback route (email confirmation, password reset, email change), satisfies AC-1, AC-2, AC-4 through AC-6, AC-8, AC-10, AC-11 — engineer still needs to configure the web callback URL and mobile custom scheme as allowed redirect URLs in the Supabase Auth dashboard (no MCP tool exposes this setting)
  - [x] Session expiry handling and cross platform parity check, satisfies AC-7, AC-11, AC-12
- [ ] Verify it: `/check verify sign in and cross device sync`
- [ ] Test it: `/test sign in and cross device sync`
Spec [0008](../specs/0008-sign-in-and-cross-device-sync/index.md) · code in `packages/shared`, `apps/web`, `apps/mobile`, `supabase/functions`, `supabase/migrations`

## Slice 6: Recipe recommendations

### 10. Recipe recommendations
Simple rules based "you may also like" suggestions using pantry contents and recently viewed recipes (shared ingredients), working for guests via local activity too. Favorites was dropped from this revision's signal set since favoriting doesn't exist in the app yet; see spec 0009's Follow-up.
**Done when:** a user sees a suggestions section on the recipe detail page that changes based on their pantry and recent views, with a stable default when there is no activity yet.
- [x] Design it (spec): `/architect recipe recommendations`
- [x] Build it: `/develop recipe recommendations`
  - [x] `recommend_recipes` Postgres function (weighted ingredient overlap scoring, stable name ordered fallback, offset pagination) plus regenerated shared types, satisfies AC-1, AC-2, AC-3, AC-8, AC-9 — applied to the live Supabase project `BartendingAppWeb` (ctuzjhhpnkkhooneporu) via `supabase/migrations/20260907210000_recommend_recipes_function.sql`; security advisor clean; verified live (pantry-only scoring, cold-start name-ordered fallback, recent-view-only scoring, malformed/duplicate/unknown/soft-deleted `recent_recipe_ids` silently ignored, no-session 28000 error, zero soft-deleted leakage)
  - [x] Local recently viewed tracking (shared pure `appendRecentlyViewed` helper + per app storage adapter) wired into recipe detail, satisfies AC-6 — `packages/shared/src/recentlyViewed.ts`, `apps/web/src/recipes/recently-viewed-storage.ts` (localStorage), `apps/mobile/src/recipes/recently-viewed-storage.ts` (AsyncStorage)
  - [x] Shared `recommendations.ts` fetch function and `useRecipeRecommendations()` hook (web + mobile), satisfies AC-1, AC-4, AC-7 — `packages/shared/src/recommendations.ts`, `apps/web/src/recipe-recommendations/use-recipe-recommendations.ts`, `apps/mobile/src/recipe-recommendations/use-recipe-recommendations.ts`
  - [x] Extend pantry mutation hooks to invalidate the recommendations query, satisfies AC-5 — both apps' `use-pantry-mutations.ts`
  - [x] "You may also like" section on the recipe detail page (web + mobile) with a "See more" action to a dedicated full page/screen and retryable error state, satisfies AC-1, AC-4, AC-7 — web: `apps/web/src/recipe-recommendations/{recommendations-section.tsx,more-like-this-client.tsx}` + `apps/web/src/app/recipes/[slug]/more-like-this/page.tsx` (relocated from `[id]` to `[slug]` by spec 0011's SEO slugged URLs); mobile: `apps/mobile/src/recipe-recommendations/recommendations-section.tsx` + `apps/mobile/src/app/recipe/[id]/more-like-this.tsx` (detail screen relocated to `apps/mobile/src/app/recipe/[id]/index.tsx` to coexist with the new nested route)
  - [x] Cross platform parity check — both apps share identical query key shape, page size/cap constants, and byte-identical pantry mutation invalidation
- [ ] Verify it: `/check verify recipe recommendations`
- [ ] Test it: `/test recipe recommendations`
Spec [0009](../specs/0009-recipe-recommendations/index.md) · code in `packages/shared`, `apps/web`, `apps/mobile`, `supabase/migrations`

## Slice 7: Popular drinks by region

### 11. Popular drinks by region · done
A browsable section of popular drinks, curated per region using recipe source data and tagging, with a region filter.
**Done when:** a user can browse a popular drinks list and filter it by region, and results are real curated recipes with images.
- [x] Design it (spec): `/architect popular drinks by region`
- [x] Build it: `/develop popular drinks by region`
  - [x] Migration applied live (`region` check constraint, `fame_score`, `popularity_rank`, the partial unique index) and the one time tagging + apply run (`packages/shared/scripts/{tag-regions,apply-regions}.ts`), satisfies AC-3, AC-7. Confirmed live on `BartendingAppWeb` 2026-12-27: `recipes_region_check` and the partial unique index `recipes_region_popularity_rank_key` exist; 624 of 729 live recipes carry a region, 724 a fame score; `list_popular_regions()` returns 9 regions, each with exactly 10 ranked recipes, ranks contiguous 1..10. One ranked recipe has no image (House Margarita, Mexican rank 2), worth a look in verify against the Done when's "with images"
  - [x] `popular_recipes_by_region` and `list_popular_regions` Postgres functions plus regenerated shared types, satisfies AC-1, AC-2, AC-3
  - [x] Shared `packages/shared/src/popularByRegion.ts` fetch layer and per app TanStack Query hooks, satisfies AC-1, AC-5, AC-6
  - [x] Web `/popular` page and mobile `Popular` tab (region picker, ranked list reusing `RecipeCard`, loading/error/empty states), satisfies AC-1 through AC-5
  - [x] Cross platform parity check, satisfies AC-6
  - [x] Web fixes from the first verify run: `"use client"` on `RecipeCard` (every region page returned 500) and a `/popular` error boundary with Retry, satisfies AC-1, AC-5
- [x] Verify it: `/check verify popular drinks by region`
- [x] Test it: `/test popular drinks by region`
- [x] Review it (fresh model): `/check review popular drinks by region`
Spec [0010](../specs/0010-popular-drinks-by-region/index.md) · code in `supabase/migrations`, `packages/shared`, `apps/web`, `apps/mobile`

## Slice 8: SEO for public recipe pages

### 12. SEO for public recipe pages
Public recipe and popular drinks pages on web get metadata, clean URLs, and structured data so they are discoverable via search engines.
**Done when:** public recipe pages have unique titles/descriptions, structured data for recipes, a sitemap, and clean shareable URLs.
- [x] Design it (spec): `/architect SEO for public recipe pages`
- [x] Build it: `/develop SEO for public recipe pages`
  - [x] Site base URL config + slug and region-matching helpers, satisfies AC-3, AC-5, AC-6, AC-9 — `NEXT_PUBLIC_SITE_URL` in `apps/web/.env.local`, `metadataBase` on the root layout, `packages/shared/src/seo.ts` (`slugify`, `buildRecipeSlugPath`, `extractIdFromRecipeSlug`, `matchRegionSlug`, `absoluteUrl`), `apps/web/src/lib/site-url.ts`
  - [x] Recipe detail metadata, JSON-LD, and slugged URL with legacy redirect, satisfies AC-1, AC-2, AC-3 — `apps/web/src/app/recipes/[slug]/page.tsx` (moved from `[id]`; a bare or mis-slugged id 308s to the canonical slug via the same route), `apps/web/src/recipes/recipe-json-ld.ts`; verified live (unique title, valid Recipe JSON-LD, 308 from bare UUID to slugged canonical, 404 on unknown/deleted id)
  - [x] Search page dynamic metadata + noindex on query pages, satisfies AC-4 — `apps/web/src/app/page.tsx` `generateMetadata` reading the `q` search param; `apps/web/src/recipes/search-page-client.tsx` now syncs `q` into the URL via `router.replace` (it previously held the query only in local state, a gap the spec assumed already existed); verified live (`?q=margarita` renders a "margarita recipes" title with `noindex, follow`, bare `/` stays indexable)
  - [x] Popular page server rendering, per-region routes, and redirects, satisfies AC-5, AC-6 — `apps/web/src/app/popular/page.tsx` (redirects to the first region, or an empty state when none are tagged yet) and `apps/web/src/app/popular/[region]/page.tsx` (server rendered, per-region metadata, `notFound()` on an unmatched slug); replaces the old client only `popular-page-client.tsx`/`use-popular-by-region.ts` (removed). Region redirect/404 paths verified via the `seo.ts` slug/match logic directly (unit level), not live: no region has been tagged against the catalog yet (feature 11's tagging script hasn't been run), so `listPopularRegions()` returns empty in this environment
  - [x] Sitemap and robots, satisfies AC-7, AC-8 — `apps/web/src/app/sitemap.ts` (every non deleted recipe's slugged URL, home, real region URLs), `apps/web/src/app/robots.ts` (disallows `/account`, `/auth`, `/pantry`); verified live
- [x] Verify it: `/check verify SEO for public recipe pages`
- [ ] Test it: `/test SEO for public recipe pages`
Spec [0011](../specs/0011-seo-for-public-recipe-pages/index.md) · code in `apps/web`, `packages/shared`

## Slice 9: Privacy policy and cookie consent

### 13. Privacy policy and cookie consent
A privacy policy page and cookie/consent notice for the web app, covering account data and analytics collection.
**Done when:** the privacy policy is published and linked from the app, and a consent notice appears before non essential tracking runs.
- [x] Design it (spec): `/architect privacy policy and cookie consent`
- [x] Build it: `/develop privacy policy and cookie consent`
  - [x] Shared privacy policy URL constant + `/privacy` page content (data categories, effective date, contact, account deletion reference), satisfies AC-1, AC-2, AC-3, AC-5
  - [x] Web site footer with a `/privacy` link, satisfies AC-4
  - [x] Cookie consent notice bar (client component + localStorage helper), satisfies AC-6, AC-7, AC-8, AC-9
  - [x] Mobile account screen "Privacy Policy" row via `ExternalLink`, plus cross platform check, satisfies AC-5
- [ ] Verify it: `/check verify privacy policy and cookie consent`
- [ ] Test it: `/test privacy policy and cookie consent`
Spec [0012](../specs/0012-privacy-policy-and-cookie-consent/index.md) · code in `packages/shared/src/seo.ts`, `apps/web/src/app/privacy/`, `apps/web/src/components/site-footer.tsx`, `apps/web/src/consent/`, `apps/mobile/src/app/account.tsx`

## Slice 10: Basic product analytics

### 14. Basic product analytics
Track core activation events (search performed, pantry item added, drink idea generated) using PostHog, to measure whether users complete a core action. Recipe favoriting does not exist yet (spec 0009 deferred it), so its event is deferred too; see spec 0013's Follow-up.
**Done when:** activation events fire for the core actions and are visible in the PostHog dashboard, for both guest and signed in users.
- [x] Design it (spec): `/architect basic product analytics`
- [x] Build it: `/develop basic product analytics`
  - [x] Shared event builders, types, and unit test in `packages/shared`, plus each app's PostHog client module (init, no op fallback, `track()` wrapper), satisfies AC-5, AC-7, AC-8, AC-9 — `packages/shared/src/{analytics.ts,analytics.test.ts}`, `apps/web/src/analytics/posthog-client.ts`, `apps/mobile/src/analytics/posthog-client.ts`; no `PostHogProvider`/autocapture wiring used on either platform, so AC-7 holds by construction
  - [x] Web consent store wiring so PostHog only initializes after cookie notice acceptance, satisfies AC-4 — `apps/web/src/consent/consent-storage.ts` grew a subscriber list notified from `acceptCookieConsent()`; `apps/web/src/app/providers.tsx` subscribes and calls `initAnalyticsIfConsented`
  - [x] Identity establishment (`posthog.identify`) from each app's root, satisfies AC-6 — `apps/web/src/app/providers.tsx` and `apps/mobile/src/app/_layout.tsx`, each reading `useSession()` once and calling `identify(session.user.id)` guarded against re-firing the same id
  - [x] Event wiring: pantry add mutation, search page client, drink ideas page client (matched + AI paths, including the Edge Function's new `pantry_size` field), satisfies AC-1, AC-2, AC-3 — both apps' `use-pantry-mutations.ts` (`onSuccess`, not `onSettled`), `search-page-client.tsx`/`search.tsx` (last fired query ref), `drink-ideas-page-client.tsx`/`drink-ideas.tsx` (first page effect) and `use-generate-drink-idea.ts`; `supabase/functions/generate-drink-idea/index.ts` now returns `pantry_size`, mirrored in `packages/shared/src/generateDrinkIdea.ts`'s `GeneratedDrinkIdea` type
  - [x] Update spec 0012's consent notice copy and the `/privacy` page for the new PostHog data category, plus cross platform check — `apps/web/src/consent/consent-banner.tsx`, `apps/web/src/app/privacy/page.tsx`; both apps share identical event names/property shapes via the same shared builders (locked by the shared unit test), and `identify` fires once per app instance on both
- [ ] Verify it: `/check verify basic product analytics`
- [ ] Test it: `/test basic product analytics`
Spec [0013](../specs/0013-basic-product-analytics/index.md) · code in `packages/shared`, `apps/web`, `apps/mobile`, `supabase/functions`

## Slice 11: Recipe favoriting

### 15. Recipe favoriting
A toggle favorite control on the recipe card and detail page, backed by the existing `favorites` table from spec 0002. Surfaced repeatedly as a real gap: spec 0009 (recipe recommendations) dropped favorites from its signal set because this does not exist yet, and spec 0013 (basic product analytics) deferred a `recipe_favorited` event for the same reason.
**Done when:** a signed in or guest user can favorite and unfavorite a recipe from the card or detail page, see their favorites list, and it persists across sessions for signed in users.
- [x] Design it (spec): `/architect recipe favoriting`
- [x] Build it: `/develop recipe favoriting`
  - [x] `recommend_recipes` migration adding the favorited-recipes weighted signal (0.75) and the already-favorited exclusion, plus regenerated shared types, satisfies AC-7 — applied to the live Supabase project `BartendingAppWeb` (ctuzjhhpnkkhooneporu) via `supabase/migrations/20260909053700_recommend_recipes_favorites_signal.sql`; security advisor clean (only the pre-existing expected `ai_generation_quota` info lint); signature unchanged so no type regeneration was needed
  - [x] Shared `favorites.ts` fetch/add/remove/list layer in `packages/shared`, plus `isFavorited` added to `fetchRecipeDetail`, satisfies AC-1, AC-3, AC-4, AC-6, AC-10 — `packages/shared/src/favorites.ts`, `packages/shared/src/recipes.ts`
  - [x] Per app query/mutation hooks (`useFavoriteRecipeIds`, `useFavoriteRecipes`, `useToggleFavorite`) with optimistic update, silent rollback, and invalidation of the favorites and recommendations query keys, satisfies AC-2, AC-3, AC-5, AC-8 — both apps' `favorites/use-favorites.ts` and `favorites/use-favorite-mutations.ts`, mirroring `use-pantry-mutations.ts`'s pattern
  - [x] Favorite toggle on `RecipeCard` and the recipe detail page, plus the `recipe_favorited` analytics event on confirmed success, satisfies AC-1, AC-2, AC-9 — both apps' `recipe-card.tsx`/`recipe-detail-header.tsx`, a new `favorites/favorite-toggle.tsx` per app, `buildRecipeFavoritedEvent` in `packages/shared/src/analytics.ts` fired from each mutation's `onSuccess`
  - [x] Dedicated favorites list page/screen, paginated, with empty state, plus cross platform parity check, satisfies AC-4, AC-5, AC-1 through AC-10 — web `/favorites` (`apps/web/src/app/favorites/page.tsx` + nav link) and mobile `apps/mobile/src/app/favorites.tsx` (reachable from the account screen); both share byte identical query key shapes, page size constant (`FAVORITES_PAGE_SIZE` = `RECIPE_SEARCH_PAGE_SIZE`), and mutation behavior
- [ ] Verify it: `/check verify recipe favoriting`
- [ ] Test it: `/test recipe favoriting`
Spec [0015](../specs/0015-recipe-favoriting/index.md) · code in `packages/shared`, `apps/web`, `apps/mobile`, `supabase/migrations`

## Slice 12: Idle anonymous account cleanup job

### 16. Idle anonymous account cleanup job
A scheduled job that sweeps anonymous Supabase sessions idle past a retention window, per spec 0001's original design. Never built; spec 0008 (sign in and cross device sync) flagged that whenever this job is designed, it must explicitly exclude `linked` (non anonymous) users from the sweep.
**Done when:** idle anonymous sessions past the retention window are cleaned up on a schedule, and a linked user is never swept.
- [x] Design it (spec): `/architect idle anonymous account cleanup job`
- [x] Build it: `/develop idle anonymous account cleanup job`
  - [x] Enable `pg_cron`/`pg_net` and add the `select_idle_anonymous_accounts()`/`is_candidate_still_idle()` SQL functions, satisfies AC-1, AC-2, AC-2b, AC-4, AC-7b
  - [x] Register the weekly pg_cron job (Vault secret, `net.http_post` call), satisfies AC-3, AC-9
  - [x] `cleanup-anonymous-accounts` Edge Function (auth check, candidate log, per id re-check + delete, partial failure handling, Sentry), satisfies AC-5, AC-6, AC-7, AC-7b, AC-8, AC-9
  - [x] Deploy and confirm the scheduled job is registered live, satisfies AC-3
- [ ] Verify it: `/check verify idle anonymous account cleanup job`
- [ ] Test it: `/test idle anonymous account cleanup job`
Spec [0017](../specs/0017-idle-anonymous-account-cleanup-job/index.md) · code in `supabase/migrations`, `supabase/functions/cleanup-anonymous-accounts`

## Slice 13: Personalized homepage

### 17. Personalized homepage
Replaces the current search-first landing page (`/` on web, the default Search tab on mobile) with a browsable homepage of carousels (recommended drinks, recently viewed, drink ideas from pantry, popular by region), built on the existing recommendations, recently viewed, drink ideas, and popular-by-region data. Search moves to its own dedicated route/tab.
**Done when:** a user lands on a homepage with multiple scrollable carousels of real recipes drawn from their pantry and activity, a stable default for users with no activity yet, and search remains fully reachable from its own route/tab on both platforms.
- [x] Design it (spec): `/architect personalized homepage`
- [x] Build it: `/develop personalized homepage`
  - [x] Route split: web's new `/search` (carrying the current search experience, unconditionally `noindex`) plus the `/?q=` redirect, and web's `/` rewritten to a homepage shell; mobile's unused `explore` tab removed, `index` confirmed first/default, satisfies AC-8, AC-10, AC-11
  - [x] Shared horizontal carousel UI pattern (web CSS scroll snap row, mobile horizontal `FlatList`) plus the hero, satisfies AC-2, AC-8, AC-9
  - [x] Drink ideas carousel (zero-match call to action card, session-error retry banner) and the new `fetchRecipesByIds` shared function powering the recently viewed carousel, satisfies AC-1, AC-3, AC-4, AC-5, AC-9
  - [x] Recommended drinks carousel (homepage-scoped query, no "see more"), satisfies AC-1, AC-3, AC-9
  - [x] Region shortcut row and popular by region carousel, including mobile's new `region` route param on the Popular screen, satisfies AC-1, AC-3, AC-6, AC-7, AC-9, AC-13
  - [x] Guest/signed-in parity and cross platform parity check, satisfies AC-12
- [ ] Verify it: `/check verify personalized homepage`
- [ ] Test it: `/test personalized homepage`
Spec [0016](../specs/0016-personalized-homepage/index.md) · code in `packages/shared/src/{recipes.ts,homepage.ts}`, `apps/web/src/{app/page.tsx,app/search,homepage}`, `apps/mobile/src/{app/index.tsx,homepage}`

## Slice 14: User profile and nav badge

### 19. User profile and nav badge
Right now a signed in user has no visual sign that they are signed in. Add a real user profile (a name field, collected at sign up or added after) and show an initials badge in the top right corner of the nav on web and in a new thin header bar above the mobile tab bar, so sign in state is visible at a glance. The name lives as a new `display_name` column on the existing `user_preferences` table.
**Done when:** a signed in user's initials appear as a badge in the top right nav (web) and the mobile header bar, a guest sees a neutral state instead, and a name can be set and edited from the account page.
- [x] Design it (spec): `/architect user profile and nav badge`
- [x] Build it: `/develop user profile and nav badge`
  - [x] Data model and shared logic: migration for `display_name`, regenerated types, the shared initials algorithm, `avatarSize` token, and the column scoped save function, satisfies AC-1, AC-2, AC-6, AC-7, AC-10, AC-11 — applied live to `BartendingAppWeb` via `supabase/migrations/20260910120000_user_preferences_display_name.sql`; `packages/shared/src/{initials.ts,preferences.ts,tokens.ts}`
  - [x] Sign up flow: optional name field on sign up plus the non blocking post link save, satisfies AC-4 — `packages/shared/src/auth.ts` (`signUpWithPassword`), both apps' sign up forms
  - [x] Web: account page name field with live preview, and the nav badge in `site-nav.tsx`, satisfies AC-1 through AC-3, AC-5, AC-8, AC-9, AC-11
  - [x] Mobile: account screen name field with live preview, and the new header bar badge above the tab bar, satisfies AC-1 through AC-3, AC-5, AC-8, AC-9, AC-11 — `app-tabs.web.tsx` untouched (stale starter template, not the real app, per spec's own allowance)
  - [x] Cross platform parity check — both apps consume the same `getInitials`/`validateDisplayName`/`updateDisplayName`/`avatarSize` exports from `@bartendingapp/shared`
- [ ] Verify it: `/check verify user profile and nav badge`
- [ ] Test it: `/test user profile and nav badge`
Spec [0018](../specs/0018-user-profile-and-nav-badge/index.md) · code in `packages/shared`, `apps/web`, `apps/mobile`, `supabase/migrations`

### 22. Mobile friendly collapsible nav
The web nav (`apps/web/src/components/site-nav.tsx`) is one non wrapping flex row with no responsive behavior today. Below 768px, it collapses behind a hamburger toggle in the upper right that opens a Radix Dialog side drawer holding the nav links and the full account menu (Account, Theme, Sign out); desktop keeps today's inline layout unchanged. Adds a `breakpoints.mobileNav` and a `motion.drawerDurationMs` token to `packages/shared/src/tokens.ts`, wired into the web app's generated theme CSS. Mobile app is out of scope here; it already has its own tab bar (feature 19).
**Done when:** on a mobile viewport, the nav links and account menu collapse behind a single upper right toggle that opens and closes a side drawer with all current nav links and account content reachable and operable by keyboard/touch; on a desktop viewport, the nav is unchanged from today.
- [x] Design it (spec): `/architect mobile friendly collapsible nav`
- [x] Build it: `/develop mobile friendly collapsible nav`
  - [x] Add and wire the new breakpoint/motion tokens (`tokens.ts` plus `generate-theme-css.mjs`), satisfies AC-1, AC-2, AC-7
  - [x] Build the `MobileNavToggle`/`MobileNavDrawer` components (icon, aria labeling, drawer content with full account parity including Account, Theme, Sign out), satisfies AC-3, AC-4, AC-9
  - [x] Wire the `md:` visibility split and all drawer close behaviors (overlay, Escape, toggle, link click, route change), satisfies AC-1, AC-2, AC-5
  - [x] Add the resize `matchMedia` force close and the full height/scroll/animation styling, satisfies AC-6, AC-7
- [ ] Verify it: `/check verify mobile friendly collapsible nav`
- [ ] Test it: `/test mobile friendly collapsible nav`
Spec [0019](../specs/0019-mobile-friendly-collapsible-nav/index.md) · code in `packages/shared/src/tokens.ts`, `apps/web/scripts/generate-theme-css.mjs`, `apps/web/src/components/site-nav.tsx`, `apps/web/src/app/globals.css`

## Slice 15: Sentry error monitoring

### 20. Sentry error monitoring · needs a decision
Real Sentry install across web, mobile, and Supabase Edge Functions (the observability layer named in `AGENTS.md` but never built as its own feature). Spec 0007 left `SENTRY_DSN` as an optional secret an engineer still has to set; spec 0016 left recently viewed and homepage error paths logging via `console.error` with a `TODO` marker, waiting on this.
**Done when:** errors on web, mobile, and Edge Functions reach Sentry with useful context, the deferred `console.error` TODOs are swapped to `Sentry.captureException`, and `SENTRY_DSN` is a real configured secret rather than optional/unset.
Nov 28 review (F-07): web and mobile still only `console.error`, so production client errors are invisible. TODOs to swap sit in `apps/web/src/comments/moderation-warning.ts`, `apps/web/src/homepage/recently-viewed-carousel.tsx`, and their mobile twins. Recommended: send client events only after analytics consent (same gating as PostHog), attach release and locale, and set it up with the `sentry-get-started` skill. Feature 21's cron monitors build on this.
- [ ] Design it (spec): `/architect sentry error monitoring`

## Slice 16: Cron job run monitoring

### 21. Cron job run monitoring · needs a decision
Alert if the idle anonymous account cleanup job (feature 16, spec 0017) silently stops firing, whether from a bad Vault secret or an unreachable function. Spec 0017 flagged this as a real gap but not required for its initial build, since per run Sentry reporting already covers the more likely failure mode of individual delete failures within a run that does fire.
**Done when:** a run that never fires in the expected window (not just a run that fires and fails) is flagged, whether via a periodic check or a Sentry cron monitor.
Nov 28 review (I-05): the gap is wider now. Anonymous cleanup, the orphan photo and image sweeps, submission cleanup, and photo and submission screening all run on pg_cron, and any of them can stop silently (a bad Vault secret, an undeployed function). Cover every job, not just feature 16's; a good check is that disabling one job's secret raises an alert within a day.
- [ ] Design it (spec): `/architect cron job run monitoring`

## Slice 17: Multi language support

### 23. Multi language support
Adds Spanish alongside English across web, mobile, and the recipe catalog itself: app chrome through standard i18n libraries, recipe/ingredient/tag content translated once via the existing Claude Haiku integration and cached in Postgres. Auto detects a user's language from device or browser, remembers a manual override, and never blocks on a missing translation (falls back to English).
**Done when:** a Spanish speaking user can browse, search, use pantry and drink ideas, and read recipe instructions entirely in Spanish, with English available as a stable fallback and no broken or blank content.
- [x] Design it (spec): `/architect multi language / internationalization`
- [x] Build it: `/develop multi language support`
  - [x] Data model: `recipe_translations`/`ingredient_translations`/`tag_translations`/`recipe_ingredient_translations`, `recipes_localized`/`ingredients_localized` views, `user_preferences.locale`, per locale search indexes, satisfies AC-6, AC-9, AC-13, AC-14, AC-15, AC-17
  - [x] UI i18n wiring: `next-intl` on web (`[locale]` routing) and `i18next`/`react-i18next`/`expo-localization` on mobile, satisfies AC-1, AC-3, AC-5
  - [x] Catalog translation pipeline: one-time backfill script plus the import job's ongoing translation step (hash gated), satisfies AC-9, AC-11, AC-17. Backfill script and import job wiring are done and typecheck/lint/build clean; the actual one-time run against the live catalog (427 recipes) is still pending, tracked in spec 0020 build plan step 3.
  - [x] Locale aware reads: search/browse/recommend/pantry-match functions, plus `fetch_recipe_detail`/`fetch_pantry_items`/`fetch_favorite_recipes`/`fetch_recipes_by_ids` RPC functions replacing the detail/pantry/favorites/homepage PostgREST embeds (the originally planned `recipes_localized`/`ingredients_localized` views were dropped, see spec 0020's Correction), satisfies AC-2, AC-6, AC-7, AC-13, AC-14
  - [x] Locale switch control, sign in merge behavior, and `generate-drink-idea`'s locale aware generation with corrected pantry verification, satisfies AC-4, AC-10, AC-16
  - [x] Locale aware recipe slugs, sitemap, and hreflang alternates, satisfies AC-8, AC-12
- [ ] Verify it: `/check verify multi language support`
- [ ] Test it: `/test multi language support`
Spec [0020](../specs/0020-multi-language-support/index.md) · code in `packages/shared`, `apps/web`, `apps/mobile`, `supabase/migrations`, `supabase/functions`

## Slice 18: Recipe ingredient unit conversion

### 24. Recipe ingredient unit conversion · done
On the recipe detail page, add a toggle so a user can switch how ingredient measurements are displayed, between oz, ml, and cl. Converted values round to the nearest tenth.
**Done when:** a user on a recipe detail page can toggle ingredient units between oz, ml, and cl, and every measured ingredient amount updates and rounds to the nearest tenth.
- [x] Design it (spec): [0021](../specs/0021-recipe-ingredient-unit-conversion/index.md)
- [x] Build it: /develop recipe ingredient unit conversion
  - [x] Schema migration (amount_value/amount_unit/amount_max_value on recipe_ingredients) plus the upsert conflict handling fix on both import paths, satisfies AC-5, AC-6 — applied live to BartendingAppWeb
  - [x] Measure parsing function, wired into both the TheCocktailDB and custom recipe import call sites, satisfies AC-3, AC-5, AC-6, AC-7
  - [x] Conversion and formatting functions in packages/shared (oz/ml/cl math, formatOunces, per locale unit labels), satisfies AC-2, AC-7
  - [x] Unit toggle UI on web and mobile ingredient lists, satisfies AC-1, AC-3, AC-4, AC-7
  - [x] Run the import job to populate existing recipes, satisfies AC-5 — run live (426 catalog recipes, 2 custom recipes; 841/1665 ingredient lines parsed)
- [x] Verify it: `/check verify recipe ingredient unit conversion` — PASS (web). Live browser driven (toggle click, ml/cl/oz values, unparseable line stays unchanged, Spanish locale), live schema and import job evidence. Mobile UI not exercised (no simulator/device in this environment); `units.ts` has no committed test file yet (`/test` to add).
- [x] Test it: `/test recipe ingredient unit conversion`
Spec [0021](../specs/0021-recipe-ingredient-unit-conversion/index.md) · code in `supabase/migrations`, `packages/shared`, `packages/import-job`, `apps/web`, `apps/mobile`

## Slice 19: Batch cocktail conversion

### 25. Batch cocktail conversion
Given a recipe and a target number of servings, scale every ingredient into a batch quantity in oz, ml, or liters, with an optional dilution percentage (none/15/20/25/custom) and a choice of which ingredients to batch (everything, alcohol only, everything except citrus, or a custom ingredient selection). Displays total batch volume. Builds on feature 24's parsed ingredient amounts; adds a Haiku classified `category` column on `ingredients` to drive the alcohol/citrus presets.
**Done when:** a bartender can enter a serving count for any recipe, choose a batching scope and unit, optionally apply dilution, and see every batched ingredient amount plus total volume, rounded to bartender friendly values with no floating point display errors.
- [x] Design it (spec): [0022](../specs/0022-batch-cocktail-conversion/index.md)
- [ ] Build it: `/develop batch cocktail conversion`
  - [x] Ingredient category migration (`category` + hash gated `category_source_name_hash` on `ingredients`, `fetch_recipe_detail` extended) and classification (Haiku structured output call in `packages/shared/src/ingredientClassification.ts`, wired into both import call sites, plus the one time `classify-ingredients.ts` backfill script mirroring spec 0020's pattern), satisfies AC-4, AC-9 — applied live to `BartendingAppWeb` (ctuzjhhpnkkhooneporu) via `supabase/migrations/20260915000000_batch_cocktail_conversion.sql` and `20260915000100_ingredient_category_source_hash.sql`; security advisor clean (no new findings)
  - [x] Batch computation functions in `packages/shared/src/batch.ts` (scaling, scope/selection filtering, dilution, liter unit support, single-pass rounding from unrounded ml), satisfies AC-2, AC-3, AC-4, AC-6, AC-7, AC-8 — 15 unit tests covering every AC in `batch.test.ts`, all passing
  - [x] "Batch this recipe" panel on the recipe detail page, web (`apps/web/src/recipes/batch-panel.tsx`) and mobile (`apps/mobile/src/recipes/batch-panel.tsx`) (servings, scope, unit, dilution, flagged lines, total volume), satisfies AC-1, AC-3, AC-4, AC-5, AC-6, AC-7, AC-10
  - [ ] Run the classification backfill against the live catalog, satisfies AC-9 — script is written and typechecks (`pnpm classify-ingredients` in `packages/shared`) but not yet run: needs `ANTHROPIC_API_KEY`/`SUPABASE_SERVICE_ROLE_KEY` run locally by the engineer (no MCP tool exposes the real service role key in this environment)
- [ ] Verify it: `/check verify batch cocktail conversion`
- [ ] Test it: `/test batch cocktail conversion`
Spec [0022](../specs/0022-batch-cocktail-conversion/index.md) · code in `supabase/migrations`, `packages/shared`, `packages/import-job`, `apps/web`, `apps/mobile`

## Slice 20: Bartender Mode

### 26. Bartender Mode
A part of the app for working bartenders during a shift, with full parity on mobile and web: a shared "bar" (venue/team) that staff join with a real account, house recipes that override a catalog cocktail or stand alone, a curated current menu, and an out of stock (86'd) ingredient list any staff member can update. Adds ranked search with bartender shorthand ("old f" for Old Fashioned) and ingredient list matching ("gin campari vermouth" for Negroni), plus a distraction free "Quick Build Mode" screen (large type, high contrast, oz/ml/parts toggle, keep screen awake, offline tolerant) so a bartender can find the correct spec in about 2 to 3 seconds. Also fully usable by an independent bartender with no bar: search, Quick Build, and pinning work standalone, and the Service screen presents that as a complete workflow rather than an incomplete setup. Umbrella spec split into four child decisions: the bar data model, search, Quick Build Mode, and independent bartender mode. Mobile shipped first; web parity (the first three child specs, plus a browser equivalent for keep-awake and offline persistence) was added in a later spec revision.
**Done when:** an owner can create a bar and invite staff by email; house recipes, the current menu, and the 86 list stay in sync across every staff member; search resolves shorthand and ingredient list queries and ranks house/menu/pinned results first; Quick Build Mode renders a recipe in large, high contrast type with a working unit toggle, keep-awake option, and offline support that survives an app restart; and a bartender with no bar sees a working solo view rather than an empty state — all of the above on both mobile and web.
- [x] Design it (spec): `/architect bartender mode`
- [x] Build it: `/develop bartender mode` (all milestones below built, mobile and web)
  - [x] Bar data model (mobile): bars/bar_members/bar_invites/bar_recipes/bar_menu_items/bar_ingredient_stock/pinned_recipes schema, RLS (including the linked-account-only and `WITH CHECK` rules), and the Service tab shell with bar switcher and no-bar empty state, satisfies AC-1 through AC-10 (bar data model spec) — applied live to `BartendingAppWeb`
  - [x] House recipe creation, invite send/accept, and 86 toggle UI (mobile, owner/staff scoped), satisfies AC-2 through AC-5, AC-10 (bar data model spec); house recipe edit/delete, menu reorder, and pin reorder UI deferred (tracked in spec 0023-bar-data-model.md Follow-up)
  - [x] Ranked search (mobile): `recipe_aliases` table, ingredient overlap RPC (F1 scored), and the unified `search_bartender` RPC with deterministic 7-tier ranking, plus the mobile search screen, satisfies AC-1 through AC-6 (search spec) — applied live to `BartendingAppWeb`, verified end to end (Negroni scores 1.0 for "gin campari vermouth"); the `classify-method-and-aliases` backfill script exists but has not been run against the live catalog yet, so seeded shorthand aliases are still pending
  - [x] Quick Build Mode screen (mobile): large type layout (existing `display` scale reused, no new token), method/straining line, unit toggle (oz/ml/parts) with the parts ratio edge case handling, keep-awake, and fast exit, satisfies AC-1 through AC-5, AC-7, AC-8 (Quick Build spec) — also required extending `fetch_recipe_detail` to surface method/straining, not caught by the original spec
  - [x] Offline persistence (mobile): AsyncStorage query persister across app restarts, the "not available offline" state, and bar-removal cache eviction, satisfies AC-6, AC-9 (Quick Build spec)
  - [x] Bar management on web: "Service" nav item/shell, bar switcher, no-bar/guest empty states, house recipe creation, invite send (owner) and invite accept (an in-app "pending invites for my email" list, backed by a new `list_my_pending_invites` security definer RPC — `bar_invites`' own RLS only let an owner read invites, so this narrow read path was added and flagged to the engineer during the build, approved), 86 toggle, and pin/unpin (added on web now, ahead of mobile which has the mutations but no UI yet — flagged to the engineer, approved), all under `apps/web/src/app/[locale]/service/`, reusing `packages/shared/src/bar.ts` unchanged aside from the new `listMyPendingInvites` wrapper, satisfies AC-1 through AC-10 (bar data model spec)
  - [x] Search on web: Service search page (`apps/web/src/app/[locale]/service/search/`) wired to the existing `search_bartender` RPC via `searchBartender`, debounced, tiered, query kept in the URL for back-navigation restore, no new backend work, satisfies AC-1 through AC-6 (search spec)
  - [x] Quick Build Mode on web: the same screen (`apps/web/src/app/[locale]/service/build/[kind]/[id]/`), keep-awake via the Screen Wake Lock API with a disabled/unsupported fallback and visibilitychange re-acquire, a `localStorage` backed offline persister (`local-storage-persister.ts`) wrapped via `PersistQueryClientProvider` in `providers.tsx` (gated to mount after hydration — `PersistQueryClientProvider` does not establish its QueryClient context synchronously during Next.js static prerendering, which would otherwise break every statically generated page; a plain `QueryClientProvider` is used until the client has mounted, same `QueryClient` instance throughout), bar-removal eviction on window focus plus a 5 minute fallback interval, and sign-out/user-change cache clearing for the shared-terminal case, satisfies AC-1 through AC-9 (Quick Build spec)
  - [x] Independent bartender mode (mobile + web): replaced the "No bar joined yet" empty state with a working solo panel shown whenever there is no current bar, regardless of `isLinked`, including guests (mobile previously hid this section for guests; web showed a separate sign in card instead) — presentation only, no schema or backend change, satisfies AC-1 through AC-6 (independent bartender mode spec)
  - [x] Bartender Mode on/off toggle (mobile + web): `bartender_mode_enabled` column on `user_preferences` (migration applied, schema confirmed live), account menu toggles on both platforms (web `NavBadge`/`DrawerAccountSection`, mobile `AccountMenu`/`account.tsx`), route guards that redirect away from Bartender Mode routes when off (web `service/layout.tsx`, mobile `useBartenderModeGuard` across all 5 gated screens) with no effect on existing bar membership or data, and an invite-accept exemption/auto-enable on both platforms, satisfies AC-1 through AC-10 (bartender mode toggle spec); typecheck/lint/vitest (48 passing) and `next build` (full static generation) all green
  - [x] Quick Build Mode condensed instructions line (mobile + web): a new shared pure helper (`packages/shared/src/quickBuildInstructions.ts`) composes each ingredient's already-formatted amount and name plus method, straining, glass, and garnish into one arrow-joined "bare minimum" line (e.g. "1.5 oz Applejack → 1 oz Grapefruit Juice → Shake → Double Strain → Coupe → Grapefruit Twist"), rendered alongside (not replacing) the existing large-type ingredient list and bold method line on both `apps/web/src/service/quick-build-page-client.tsx` and `apps/mobile/src/app/bartender-build/[kind]/[id].tsx`; satisfies Quick Build spec AC-1's "method as one bold line" intent with a fuller condensed build sequence
- [ ] Verify it: `/check verify bartender mode` — recommended before `done`; web verified via `next build` (full static generation succeeds), lint, typecheck, the existing vitest suite (45 passing), and a dev-server smoke check of all six new routes (200s, correct empty/guest states rendered); no real browser/device interaction testing has been run in this environment
- [x] Test it: `/test bartender mode` — 16 new unit tests on `packages/shared/src/preferences.ts` (AC-1, AC-8, AC-9); route guard/redirect logic (AC-4, AC-5, AC-7) and the invite-accept auto-enable sequencing (AC-10) are React hooks with no hook-testing infra in this repo yet, deferred to `/check verify`'s manual steps
Spec [0023](../specs/0023-bartender-mode/index.md) · code in `supabase/migrations`, `packages/shared`, `apps/mobile`, `apps/web`

## Slice 21: Recipe rating

### 27. Recipe rating
A signed in user can rate any recipe from 1 to 5 stars on its detail page, change that rating anytime, and see a recipe's average rating and count (guests see the average too, but can't rate). Personal ratings feed back into the existing "You may also like" recommendations (feature 10): a user's own 4 and 5 star rated recipes add weight to the ingredient overlap scoring in `recommend_recipes`, alongside pantry, favorites, and recently viewed.
**Done when:** a signed in user can submit and change a 1 to 5 star rating on a recipe, everyone sees that recipe's average rating and count (or a neutral "no ratings yet" state), a guest sees the picker disabled with a sign in prompt, and a user's own 4 to 5 star ratings measurably shift their "You may also like" recommendations toward similar ingredients.
- [x] Design it (spec): [0024](../specs/0024-recipe-rating/index.md)
- [x] Build it: `/develop recipe rating`
  - [x] `ratings` table migration (RLS, check constraint, non anonymous write gate) plus regenerated shared types, satisfies AC-1, AC-2, AC-3, AC-9 — applied to the live Supabase project `BartendingAppWeb` (ctuzjhhpnkkhooneporu) via `supabase/migrations/20260917120000_recipe_ratings.sql`; security advisor clean (no new findings beyond the expected owner-scoped anon-access info lint, matching favorites/pantry_items); check constraint and non anonymous RLS gate confirmed live
  - [x] `recipe_rating_summary` function (average + count, excludes soft deleted recipes), satisfies AC-4, AC-5, AC-8 — applied via `supabase/migrations/20260917120100_recipe_rating_summary_function.sql`; verified live (`{average: null, count: 0}` for an unrated recipe)
  - [x] `recommend_recipes` extended with the rating weighted signal (5 star = 1.0, 4 star = 0.6) and rated-recipe exclusion, satisfies AC-6, AC-7, AC-8 — applied via `supabase/migrations/20260917120200_recommend_recipes_ratings_signal.sql` (full function replace, favorites/pantry/recent signals unchanged)
  - [x] Shared `ratings.ts` helpers plus the star rating UI (web and mobile): average/count display, neutral zero state, session gated picker, recommendations query invalidation on rate, satisfies AC-1 through AC-5 — `packages/shared/src/ratings.ts` (+ `ratings.test.ts`), both apps' `ratings/{use-ratings.ts,use-rating-mutations.ts,star-rating.tsx,recipe-rating.tsx}`, wired into `recipe-detail-header.tsx` on both platforms
  - [x] AC-8 write gate (spec 0024 Build plan step 8): `ratings` insert and update policies refuse a soft deleted recipe, and `recommend_recipes` favorites branch skips soft deleted recipes, satisfies AC-8. Applied via `supabase/migrations/20270101120000_ratings_live_recipe_gate.sql`; `recipe_rating_soft_delete_check.sql` 12/12 PASS live; security advisor shows no new findings
- [x] Verify it: `/check verify recipe rating`
- [x] Test it: `/test recipe rating`
Spec [0024](../specs/0024-recipe-rating/index.md) · code in `supabase/migrations`, `packages/shared`, `apps/web`, `apps/mobile`

## Slice 22: Learn section

### 28. Learn section · done
A new top level "Learn" nav item (web and mobile, alongside Home/Search/Pantry/Drink Ideas/Popular/Service) holding curated educational pages about bar tools, spirits, wine, beer, and related basics. Articles are drafted via the existing Claude Haiku integration from a topic prompt (same one time generation pattern as spec 0020's translation pipeline and spec 0022's ingredient classification, never called live from clients) and reviewed/edited by the app owner directly in Supabase Studio before publishing; no user submitted content or comments/ratings in this feature. English only for v1; category is a fixed enum (tools, spirits, wine, beer, other).
**Done when:** a user can browse Learn articles by category (tools, spirits, wine, beer, other) and open one to read it, on both web and mobile, and every published article started as an owner reviewed Haiku generated draft.
- [x] Design it (spec): `/architect learn section`
- [x] Build it: `/develop learn section`
  - [x] `learn_articles` migration (check constraints, RLS, `published_at` trigger) plus regenerated shared types, satisfies AC-4, AC-6, AC-9 — applied to the live Supabase project `BartendingAppWeb` (ctuzjhhpnkkhooneporu) via `supabase/migrations/20260919050000_learn_articles.sql`; security advisor clean (no new findings)
  - [x] Generation script (`generate-learn-article.ts`, Haiku structured output) and the shared `learnArticles.ts` fetch layer, satisfies AC-7, AC-8 — `packages/shared/src/{learnArticleGeneration.ts,learnArticles.ts}`, `packages/shared/scripts/generate-learn-article.ts`
  - [x] Markdown rendering dependency on both apps, satisfies AC-3 — `react-markdown` (web), `react-native-markdown-display` (mobile)
  - [x] Web Learn nav entry and category/article routes, satisfies AC-1 through AC-6 — `apps/web/src/app/[locale]/learn/{page.tsx,[category]/page.tsx,[category]/[slug]/page.tsx}`, `site-nav.tsx` nav entry
  - [x] Mobile Learn tab entry and category/article routes, satisfies AC-1 through AC-6 — `apps/mobile/src/app/learn/{index.tsx,[category]/index.tsx,[category]/[id].tsx}`, `app-tabs.tsx` tab entry
  - [x] Generate and publish a first real article end to end, satisfies AC-1 through AC-9 — run during `/check verify` on 2026-09-19: `pnpm generate-learn-article --title "What Is a Jigger?" --category tools --topic "..."` against `BartendingAppWeb`, run twice to also prove AC-8 (two distinct draft rows, `d7389446…` and `5c7e190d…`); `d7389446…` flipped to `published` in Supabase Studio/SQL (confirmed `published_at` trigger fired), `5c7e190d…` flipped to `archived` as the AC-4 fixture
- [x] Verify it: `/check verify learn section`
- [x] Test it: `/test learn section`
Spec [0025](../specs/0025-learn-section.md) · code in `supabase/migrations`, `packages/shared`, `apps/web`, `apps/mobile`

## Slice 23: Learn quizzes

### 29. Learn quizzes
Lets a user test their knowledge of recipes and Learn content (tools/spirits/wine/beer) via quizzes, built once feature 28 has published content and the existing recipe catalog to draw questions from. Supersedes the deferred "Bartender training / quiz mode" line (originally from spec 0023, a study mode for house recipes separate from live service); this initial version scopes to general recipe/Learn content quizzes only, with house recipe quizzing left as a possible later extension. Quizzes are AI drafted the same way Learn articles are (spec 0026): one quiz per Learn category, or per recipe tag/region grouping; questions are multiple choice or true/false with a fixed order; a user's best score per quiz is remembered, guest or signed in.
**Done when:** a user can take a quiz on a Learn topic or on recipes, get scored, and see their result, on both web and mobile.
- [x] Design it (spec): `/architect learn quizzes`
- [x] Build it: `/develop learn quizzes`
  - [x] Migration: `quizzes`/`quiz_questions`/`quiz_attempts` tables, RLS policies, and the `published_at` trigger, plus regenerated shared types, satisfies AC-6, AC-7, AC-11 — applied to the live Supabase project `BartendingAppWeb` (ctuzjhhpnkkhooneporu) via `supabase/migrations/20260930000000_learn_quizzes.sql`; also adds a `submit_quiz_attempt` security invoker Postgres function (PostgREST upsert can't express the "only overwrite if higher" condition AC-5 needs); security advisor clean (only the expected `auth_allow_anonymous_sign_ins` info lint, matching favorites/pantry_items)
  - [x] Generation scripts (Learn category quiz, recipe tag/region quiz) using the existing Haiku pipeline, satisfies AC-8, AC-9, AC-10 — `packages/shared/src/quizGeneration.ts` (kept out of the export barrel, service role only) plus `packages/shared/scripts/{generate-learn-category-quiz,generate-recipe-quiz}.ts`, mirroring `generate-learn-article.ts`'s single-call, no-dedupe shape
  - [x] Shared `quizzes.ts` fetch/upsert layer in `packages/shared`, satisfies AC-1 through AC-7
  - [x] Web: Quizzes index and detail pages, plus quiz links on Learn category and Popular by region pages, satisfies AC-1 through AC-7 — no recipe tag browsing page exists in the app yet (only `popular/[region]`), so the tag grouping link surface from AC-1 has no page to attach to today; the recipe tag source type and generation path still work, exercised end to end via the Quizzes index instead
  - [x] Mobile: Quizzes tab, index and detail screens, plus the same conditional links, satisfies AC-1 through AC-7
  - [x] Run both generation scripts for a first real quiz each, review and publish manually, confirm end to end on both apps, satisfies AC-1 through AC-11 — "Bar Tools Quiz" (learn_category/tools) and "IBA Classics Quiz" (recipe_tag) generated, reviewed, and published live; confirmed rendering on the web dev server (Quizzes index, quiz detail, and the Learn category page's conditional link); mobile screens share the same shared fetch layer and were confirmed via typecheck/lint, not a live device render (no simulator in this environment)
- [ ] Verify it: `/check verify learn quizzes`
- [ ] Test it: `/test learn quizzes` — unit tests already added alongside the build (`quizzes.test.ts`, `quizGeneration.test.ts`), full `/test` pass still pending
Spec [0026](../specs/0026-learn-quizzes.md) · code in `supabase/migrations`, `packages/shared`, `apps/web`, `apps/mobile`

### 51. Quiz answer source links · in-progress
On the quiz result screen, each question's explanation links to the Learn article or recipe that holds its answer: the anchor phrase inside the explanation becomes the link, with a "Read more" line as the fallback. Questions store their source and anchor, both generation scripts produce them, and a reviewed backfill fills in the existing quizzes. Following a link and going Back keeps the result screen. Extends feature 29.
**Done when:** every published quiz question on web and mobile links to its source article or recipe from the result screen, Back returns to the same result, and newly generated quizzes carry sources automatically.
- [x] Design it (spec): `/architect quiz answer source links`
- [x] Build it: `/develop quiz answer source links`
  - [x] One linked question end to end: migration (source FKs, anchor, check), shared read plus `splitExplanationAtAnchor`, web inline link and "Read more" fallback, satisfies AC-1 to AC-4, AC-10
  - [x] Kept result and "Take again" on web (sessionStorage) and mobile (in memory), plus the mobile result screen links, satisfies AC-1 to AC-5
  - [x] Generation scripts emit and validate source and anchor, satisfies AC-6, AC-7
  - [x] Backfill script (dry run plan file, then apply) run across all 7 quizzes, satisfies AC-8
  - [x] `quiz_source_link_clicked` analytics on both apps, satisfies AC-9
- [ ] Verify it: `/check verify quiz answer source links`
- [ ] Test it: `/test quiz answer source links`
Spec [0042](../specs/0042-quiz-answer-source-links.md) · code in `supabase/migrations`, `packages/shared`, `apps/web`, `apps/mobile`

## Slice 24: Recipe comments

### 30. Recipe comments · done
A signed in user can post, edit, and delete their own comments on a recipe's detail page (plain text, 1 to 1000 characters); anyone, signed in or guest, can read them. Comments are a flat list, newest first, paginated with stable keyset pagination so a comment posted mid scroll never shifts already loaded rows. No threading, rate limiting, or moderation in this first version.
**Done when:** a signed in user can post, edit, and delete their own comments on a recipe, any viewer (guest or signed in) can read the full paginated comment list with a neutral zero state, a guest sees a sign in prompt instead of a working composer, and ownership/soft delete rules are enforced by the database, not only the UI.
- [x] Design it (spec): [0027](../specs/0027-recipe-comments/index.md)
- [x] Build it: `/develop recipe comments`
  - [x] `comments` table migration (trimmed length check constraint, keyset friendly index, conditional `updated_at` trigger, column level update grant, soft delete scoped RLS on select/insert/update, owner scoped RLS on update/delete) plus regenerated shared types, satisfies AC-1, AC-2, AC-3, AC-5, AC-6, AC-10, AC-11
  - [x] Shared `comments.ts` module (validation, error mapping) plus keyset paginated query and mutation hooks (optimistic update, refetch-on-zero-rows resolution), satisfies AC-1 through AC-4, AC-7, AC-10
  - [x] Comment list, composer, edit, and delete UI on the recipe detail page (web and mobile), plus cross platform parity check, satisfies AC-1 through AC-11
- [x] Verify it: `/check verify recipe comments`
- [x] Test it: `/test recipe comments`
Spec [0027](../specs/0027-recipe-comments/index.md) · code in `supabase/migrations`, `packages/shared`, `apps/web/src/comments`, `apps/mobile/src/comments`

## Slice 25: Comment moderation admin UI

### 31. Comment moderation admin UI
Gives you, the site's one admin, a way to see every comment posted across all recipes and delete any of them, closing the moderation gap spec 0027 shipped without (today the only recourse is a hand run SQL command). Adds an `is_admin` flag on `user_preferences`, widens the `comments` delete RLS policy to also allow an admin, and builds a server gated, unlisted `/admin/comments` page on web only (mobile is out of scope for this admin surface).
**Done when:** you can open `/admin/comments`, see a paginated, newest first list of comments across all recipes with recipe and author context, delete any comment from it, and a non admin or guest hitting the route is redirected to the home page with no admin content ever reaching them.
- [x] Design it (spec): [0028](../specs/0028-comment-moderation-admin-ui.md), server session prerequisite: [0029](../specs/0029-server-side-session-reading-web.md)
- [ ] Build it: `/develop comment moderation admin ui`
  - [x] `is_admin` column migration on `user_preferences` (excluded from the `authenticated` update grant) plus the widened `comments` delete RLS policy (owner OR admin), and regenerated shared types, satisfies AC-3, AC-5
  - [x] Adopt `@supabase/ssr` per spec 0029: the three client factories (browser, cookie aware server, public anon), the middleware cookie refresh composed into `proxy.ts`, and the one time anonymous session carry over, satisfying this feature's own AC-4 (a gated page needs a real server side session read to redirect before any markup reaches a non admin)
  - [x] Shared `isAdmin` check and an admin scoped, keyset paginated comments query (joined to recipe name) in `packages/shared`, satisfies AC-1, AC-2, AC-6
  - [x] Web: server gated `/admin/comments` page (redirect on non admin, built under `[locale]` per spec 0029's canonical pattern) with the comment list and a delete action per row, satisfies AC-1 through AC-6
  - [ ] Manually set `is_admin = true` for your own account and confirm end to end, satisfies AC-1 through AC-6
- [ ] Verify it: `/check verify comment moderation admin ui`
- [ ] Test it: `/test comment moderation admin ui`
Spec [0028](../specs/0028-comment-moderation-admin-ui.md), [0029](../specs/0029-server-side-session-reading-web.md) · code in `supabase/migrations`, `packages/shared`, `apps/web/src/app/[locale]/admin`, `apps/web/src/lib`, `apps/web/src/proxy.ts`

## Slice 26: Admin recipe management

### 32. Admin recipe management
Gives you, the site's one admin, a page to create, edit, and soft delete recipes by hand, independent of the TheCocktailDB import job in `packages/import-job`. Adds a `source` column on `recipes` (catalog vs admin), `is_admin` scoped write policies on the recipe tables, and two Postgres functions (`admin_upsert_recipe`, `admin_delete_recipe`) for the transactional multi table save and soft delete.
**Done when:** you can open `/admin/recipes`, see a searchable paginated list of recipes with a source indicator, add a new recipe with ingredients and tags, edit any existing recipe (imported or admin made), and soft delete one, all while a non admin or guest hitting the route is redirected with no admin content ever reaching them.
- [x] Design it (spec): [0030](../specs/0030-admin-recipe-management/index.md)
- [x] Build it: `/develop admin recipe management`
  - [x] `recipes.source` column, `is_admin` scoped INSERT/UPDATE policies on `recipes`/`ingredients`/`recipe_ingredients`/`recipe_tags`, and the `admin_upsert_recipe`/`admin_delete_recipe` functions, plus regenerated shared types, satisfies AC-2, AC-3, AC-4, AC-5, AC-7, AC-8 — applied to the live Supabase project `BartendingAppWeb` (ctuzjhhpnkkhooneporu) via `supabase/migrations/20260930200000_admin_recipe_management.sql`; all 12 `is_admin` scoped RLS policies and both `SECURITY DEFINER` functions confirmed live via introspection; security advisor clean (the two new functions showing up as admin/authenticated callable is expected, matching the existing `accept_bar_invite`-style pattern: the in-function `is_admin` check is the real gate, not the grant)
  - [x] Shared admin recipes query module in `packages/shared` (keyset paginated list with search, single recipe fetch with ingredients/tags, form validation, and `admin_upsert_recipe`/`admin_delete_recipe` RPC wrappers), satisfies AC-1, AC-2, AC-3, AC-5 — `packages/shared/src/adminRecipes.ts`, exported from `packages/shared/src/index.ts`
  - [x] Web: server gated `/admin/recipes` list page (search box, source indicator, delete action) plus one shared add/edit form component used by both `/admin/recipes/new` and `/admin/recipes/[id]/edit`, and a shared `AdminNav` linking it with `/admin/comments`, satisfies AC-1 through AC-6, AC-8 — `apps/web/src/app/[locale]/admin/recipes/{page.tsx,new/page.tsx,[id]/edit/page.tsx}`, `apps/web/src/admin/{admin-nav.tsx,admin-recipe-list.tsx,admin-recipe-form.tsx,use-admin-recipes.ts,use-admin-recipe-mutations.ts}`; `/admin/comments` also updated to render the new shared `AdminNav`
- [ ] Verify it: `/check verify admin recipe management`
- [ ] Test it: `/test admin recipe management`
Spec [0030](../specs/0030-admin-recipe-management/index.md) · code in `supabase/migrations`, `packages/shared`, `apps/web/src/app/[locale]/admin`

## Slice 27: Shopping list

### 33. Shopping list
A shopping list tab next to Pantry where a user keeps track of ingredients they want to buy. Each recipe's ingredient list gets a new "add to shopping list" button next to the existing "add to pantry" button, shown only for ingredients the user doesn't already have. Marking an item bought moves it from the shopping list into the pantry in one atomic action. Built entirely on the pantry feature's already proven session, RLS, and query hook pattern.
**Done when:** a user can add, remove, and view shopping list items from a dedicated tab, add an ingredient to the list straight from a recipe page, and mark an item bought so it moves into the pantry, with every change reflected live across open views.
- [x] Design it (spec): [0031](../specs/0031-shopping-list/index.md)
- [x] Build it: `/develop shopping list`
  - [x] `shopping_list_items` migration (mirroring `pantry_items`' RLS) plus the atomic `buy_shopping_list_item` Postgres function, satisfies AC-1, AC-2, AC-4, AC-11
  - [x] Shared `shoppingList.ts` fetch/add/remove/buy module and TanStack Query hooks with optimistic update and rollback, satisfies AC-1, AC-2, AC-4, AC-7, AC-9, AC-10
  - [x] Dedicated shopping list tab/page (mobile and web), reusing the pantry ingredient search picker and empty state, with a buy action per item, satisfies AC-1, AC-2, AC-3, AC-4, AC-8
  - [x] Recipe detail "add to shopping list" button next to "add to pantry," shown only for missing ingredients and reflecting on list state, plus cross platform parity check, satisfies AC-5, AC-6, AC-7
- [ ] Verify it: `/check verify shopping list`
- [x] Test it: `/test shopping list`
Spec [0031](../specs/0031-shopping-list/index.md) · code in `supabase/migrations`, `packages/shared`, `apps/web`, `apps/mobile`

## Slice 28: Recipe comment photos

### 34. Recipe comment photos
A signed in user can attach up to 3 photos to a recipe comment, on web and mobile, and a comment can be text, photos, or both. Photos are resized, converted to JPEG, and stripped of metadata on the client, uploaded to a public `comment-photos` bucket under the user's own folder, and attached in one atomic Postgres function call. The admin can remove a single photo or a whole comment, and a daily sweep deletes stored files nothing points to.
**Done when:** a user can post, edit (add, remove, replace, reorder, alt text), and delete comments with up to 3 photos on web and mobile, anyone can view them in a thumbnail row with a full size viewer, every limit and ownership rule is enforced by the database and storage policies, the admin can remove one photo from `/admin/comments`, and unreferenced files are cleaned up.
- [x] Design it (spec): [0032](../specs/0032-recipe-comment-photos/index.md)
- [ ] Build it: `/develop recipe comment photos`
  - [x] `comment_photos` migration (nullable body, storage bucket and policies, `post_comment`/`edit_comment`/`admin_delete_comment_photo` functions) plus the shared `commentPhotos.ts` module and `comments.ts` updates, satisfies AC-2, AC-4, AC-7, AC-8, AC-13
  - [x] Web thread: picker, canvas processing (HEIC via `heic2any`), upload, post, edit, delete, thumbnails, and the full size viewer, satisfies AC-1, AC-3 to AC-6, AC-9, AC-10
  - [x] Mobile: `expo-image-picker` plus `expo-image-manipulator` (new dev client build) with the same flows, satisfies AC-1, AC-3 to AC-6, AC-9, AC-10, AC-15
  - [ ] Admin photo moderation, orphan sweep Edge Function and cron, `delete-account` folder cleanup, SEO guard, i18n strings, and parity check, satisfies AC-6, AC-11, AC-12, AC-14, AC-15
- [x] Verify it: `/check verify recipe comment photos`
- [x] Test it: `/test recipe comment photos`
Spec [0032](../specs/0032-recipe-comment-photos/index.md) · code in `supabase/migrations`, `packages/shared`, `apps/web`, `apps/mobile`

## Slice 29: Recipe drink style, tips, and allergens

### 52. Recipe drink style, tips, and allergens · in-progress
Four new sections below Instructions on the recipe page, web and mobile: Drink Style, Bartender tip, Presentation tip, and Allergen Information. Style and tips come from a reviewed Haiku backfill in EN and ES and are editable in the admin form; allergens are derived from reviewed per ingredient tags, with an ingredient allergen editor in admin.
**Done when:** a recipe page shows the four sections in order in both locales, the allergen list names each allergen with its source ingredients plus a "check product labels" disclaimer and an honest incomplete state, and admins can edit tips and ingredient allergens.
- [x] Design it (spec): `/architect recipe drink style, tips, and allergens`
- [x] Build it: `/develop recipe drink style, tips, and allergens`
  - [x] One thread end to end: migration (columns, checks, `fetch_recipe_detail`, apply and admin RPCs), shared types and `summarizeRecipeAllergens`, web and mobile sections proven on a hand seeded recipe, satisfies AC-1 to AC-6, AC-12
  - [x] Ingredient allergen pipeline: propose, review, apply, satisfies AC-6, AC-9
  - [x] Recipe notes pipeline in EN and ES: propose, review, apply, satisfies AC-1 to AC-5, AC-7, AC-8
  - [x] Admin: recipe form note fields with the chained save, and the `/admin/ingredients` allergen editor, satisfies AC-10, AC-11
- [ ] Verify it: `/check verify recipe drink style, tips, and allergens`
- [ ] Test it: `/test recipe drink style, tips, and allergens`
Spec [0043](../specs/0043-recipe-style-tips-allergens/index.md) · code in `supabase/migrations`, `packages/shared`, `apps/web`, `apps/mobile`

## Slice 30: Google and Apple sign in

### 53. Google and Apple sign in · in-progress · from spec 0008
"Continue with Google" and "Continue with Apple" on the guest account screen, on web, iOS, and Android. A guest's provider is linked onto their anonymous account so their data stays. If the provider account already exists, the app switches to it, warning first when this device has guest data. Apple tokens are revoked when an iOS user deletes their account.
**Done when:** a guest with pantry data taps Google or Apple on any platform and keeps the same account and data, an existing provider account signs in (with the warning when guest data would be replaced), provider only accounts hide password and email actions, and deleting an Apple account on iOS revokes the Apple token.
- [x] Design it (spec): `/architect google and apple sign in`
- [ ] Build it: `/develop google and apple sign in`
  - [x] Web Google end to end: conflict code spike, shared link and sign in helpers, analytics events, account page buttons with flags, callback state machine with the guest data warning, satisfies AC-1 to AC-3, AC-5 to AC-9, AC-12 to AC-14
  - [ ] Web Apple: Services ID, key, Supabase Apple provider, Apple button, satisfies AC-4, AC-5
  - [ ] Mobile native: Google sign in on iOS and Android, Apple on iOS with the nonce flow, dev client rebuild, satisfies AC-1, AC-2, AC-4 to AC-9, AC-12, AC-13
  - [ ] Android Apple through the browser flow, satisfies AC-2, AC-4, AC-8
  - [ ] Apple revoke at delete on iOS, privacy page copy, regression pass, satisfies AC-10, AC-11, AC-14, AC-15
- [ ] Verify it: `/check verify google and apple sign in`
- [ ] Test it: `/test google and apple sign in`
Spec [0044](../specs/0044-google-apple-sign-in/index.md) · code in `packages/shared/src/auth.ts`, `apps/web/src/auth/`

## Slice 31: Brazilian Portuguese and language agnostic locales

### 54. Brazilian Portuguese and language agnostic locales · in-progress
Adds Brazilian Portuguese (`pt`) as a third language on web, mobile, and the recipe catalog, and first removes every Spanish only hardcode (SQL checks, the `spanish` search column, twelve functions, the notes pipeline, hardcoded switcher arrays) so the next language needs no SQL function edits. Hidden behind `LAUNCHED_LOCALES` until the backfill and native review are done. Starts after feature 41.
**Done when:** `/pt` pages and the mobile app read in Brazilian Portuguese (untranslated content falls back to English), Portuguese search works, Spanish is unchanged, the database lists languages only in `supported_locales`, and Portuguese is launched in the switcher, detection, sitemap, and hreflang.
- [x] Design it (spec): `/architect third language`
- [x] Build it: `/develop brazilian portuguese and language agnostic locales`
  - [x] Thin thread, unlaunched: `pt` in shared config, `supported_locales` migration with FKs, the `name_search` trigger and helpers, `fetch_recipe_detail`, the parity test, one recipe translated, satisfies AC-2, AC-4 to AC-6, AC-13, AC-15
  - [x] Every read function through the helpers, the `recommend_recipes` merge, and the verify.md SQL checks, satisfies AC-3 to AC-5
  - [x] Launch gating and discovery: switcher, detection, proxy, sitemap and hreflang, noindex, satisfies AC-7, AC-8, AC-14, AC-16
  - [x] Content: per locale catalog translation and backfill, the notes pipeline (default run on `CATALOG_TRANSLATION_LOCALES`, plus the `--locale` notes backfill that never touches English or other locales), admin per locale notes, and drink ideas in `pt`, satisfies AC-2, AC-6, AC-9 to AC-12, AC-17, AC-18
  - [x] Portuguese UI strings with native review, then launch, satisfies AC-1, AC-7, AC-14 (launched 2026-11-04: `pt` added to `LAUNCHED_LOCALES` and `CATALOG_TRANSLATION_LOCALES`; still owes a mobile build and a production sitemap and hreflang check)
- [ ] Verify it: `/check verify brazilian portuguese and language agnostic locales`
- [ ] Test it: `/test brazilian portuguese and language agnostic locales`
Spec [0045](../specs/0045-language-agnostic-locales-portuguese/index.md) · code in `supabase/migrations`, `packages/shared`, `packages/import-job`, `supabase/functions/generate-drink-idea`, `apps/web`, `apps/mobile`

## Hardening: app review fixes (Oct 2026)

Findings from the Cocktailist App Review (2026-10-08, production at cocktailist-five.vercel.app plus a code review at `bf23df8`), checked against the repo on 2026-10-09. The review's `review-fixes.patch` was never applied, so every item below is still open in code. Recommended to work this phase before finishing the remaining in-progress slices, in this order. The AC-5 search ranking fix sits on feature 5.

### 35. Admin privilege escalation fix · GA
Any visitor, including an anonymous session, can insert their own `user_preferences` row with `is_admin: true`, because only UPDATE is limited by column. That account then passes every admin policy (comment deletion, `admin_upsert_recipe`, `admin_delete_recipe`).
**Done when:** no client role can set or change `is_admin` on insert or update (column limited INSERT grant plus a guard trigger, or a separate admins table with no client grants), and the live `is_admin = true` rows are audited (1 row on 2026-10-09, a signed in account, likely yours).
- [x] Build it: `/develop admin privilege escalation fix`
- code in `supabase/migrations/20261010120000_lock_down_is_admin.sql`

### 36. Privacy page crash and real contact
`/privacy` and `/en/privacy` return 500 (reproduced locally 2026-10-09). Likely cause: `t.rich("contactBody", { email: () => ... })` against a message that uses `{email}` as a plain argument. The page also lists `privacy@bartendingapp.example.com`, which can't receive mail.
**Done when:** the privacy page renders in both locales, and it lists a contact address that really works (you supply it).
- [x] Build it: `/develop privacy page crash fix` (crash fixed 2026-10-10: `contactBody` now uses an `<email></email>` rich tag; still owed: a real contact address to replace `privacy@bartendingapp.example.com`)
- [ ] Real contact address: `/develop privacy contact address` (you supply the address; keep it in one shared constant in `packages/shared` used by the web page and any mobile privacy screen, shown as a `mailto:` link in every locale). Still open on `main` at `282c896` per the Nov 28 review (F-01); App Store and Play review check this.
- code in `apps/web/messages/en.json`, `apps/web/messages/es.json`, `apps/web/src/app/[locale]/privacy/page.tsx`

### 37. Production site URL, canonicals, and crawl rules
Canonicals, `og:url`, `sitemap.xml`, and `robots.txt` all point to `http://localhost:3000` because `NEXT_PUBLIC_SITE_URL` isn't set in Vercel (and is missing from `.env.example`). Recipe canonicals, `og:url`, and JSON-LD drop the locale prefix, so the Spanish canonical points to English. `robots.ts` rules lack the locale prefix, so `/en/pantry` stays crawlable. The sitemap has no Learn articles.
**Done when:** production metadata, sitemap, and robots use the real domain; each locale's recipe page is canonical to itself; robots rules match `/*/pantry`, `/*/account`, `/*/auth`, `/*/shopping-list`, `/*/favorites`, `/*/admin`, `/*/service`; Learn articles are in the sitemap.
- [x] Build it: `/develop production site URL and crawl rules` (built 2026-10-10; still owed, a manual step: set `NEXT_PUBLIC_SITE_URL` to the real domain in Vercel Production. Until then production falls back to Vercel's production domain, previews to their own deployment URL)
- code in `packages/shared/src/seo.ts` (`resolveSiteUrl`, `localizedPath`), `packages/shared/src/learnArticles.ts`, `apps/web/src/lib/site-url.ts`, `apps/web/src/app/robots.ts`, `apps/web/src/app/sitemap.ts`, `apps/web/src/app/[locale]/` page metadata

### 38. Locale aware links
15 files import `next/link` instead of `Link` from `@/i18n/navigation` (site footer, logo, recipe card, carousel, Learn and Quizzes pages, favorites, consent banner, and others), so any recipe opened from `/es/...` lands on English.
**Done when:** no web file imports `next/link` directly, an ESLint `no-restricted-imports` rule blocks it, and navigating from any `/es` page stays on `/es`.
- [x] Build it: `/develop locale aware links` (built 2026-10-10: all 15 `next/link` imports, the 4 client `useRouter` calls, and the home and popular server redirects now go through `@/i18n/navigation`; ESLint blocks `next/link` and the locale unaware `next/navigation` helpers)
- code in `apps/web/eslint.config.mjs`, `apps/web/src/i18n/navigation.ts` (helpers), and every former `next/link` call site under `apps/web/src/`

### 39. Learn article accuracy pass
Four of five articles checked had errors. Most urgent is a food safety error: "Simple Syrup… Explained" says syrup keeps indefinitely and never mentions refrigeration. Also: jigger (bitters with the 1 oz side, pouring in sequence), proof (US label rules, the water explanation, Negroni advice), oak barrels ("concentrated grain alcohol", char times), the grenadine ratio, and the "suggests complexity" sentence. Article pages reuse the site wide meta description, and the "Other" category reads "Learn about other for home bartending."
**Done when:** every published article has been fact checked and corrected (simple syrup first), each article has its own meta description, and category descriptions read naturally.
- [x] Design it (spec): `/architect learn article accuracy pass`
- [ ] Build it: `/develop learn article accuracy pass`
  - [x] Slice 1: simple syrup fact check, sourced and approved, shipped as its own migration (after locating every known finding in live bodies), satisfies AC-1, AC-2, AC-3 (applied, live md5 matches the expected hash, checked 2026-11-09)
  - [x] Slice 2: required `summary` column with backfill, shared types and fetch layer, article metadata, summary subtitles on web and mobile, generator summary and accuracy prompt, satisfies AC-5, AC-6, AC-7, AC-9, AC-10 (migration applied 2026-11-09, 35 of 35 rows)
  - [x] Catalog titles and descriptions for the Learn landing and category pages (en and es), satisfies AC-8 (built 2026-11-09 in en, es, and pt; copy approved by the owner 2026-11-09)
  - [ ] Slice 3: fact check the remaining published articles, one corrections migration, md5 and snapshot checks, satisfies AC-2, AC-3, AC-4, AC-11
- [ ] Verify it: `/check verify learn article accuracy pass`
- [ ] Test it: `/test learn article accuracy pass`
Spec [0033](../specs/0033-learn-article-accuracy-pass.md) · code in `supabase/migrations`, `packages/shared`, `apps/web`, `apps/mobile`, `docs/reviews`

### 40. AI quota abuse via anonymous sessions · GA
The AI drink idea quota is per user, and anyone can mint fresh anonymous sessions for a fresh quota, running up Anthropic costs.
**Done when:** creating new anonymous sessions no longer gets around the AI quota (e.g. CAPTCHA on anonymous sign in, or a per IP limit in the Edge Function), with the choice recorded in a spec.
- [x] Design it (spec): `/architect AI quota abuse via anonymous sessions`
- [ ] Build it: `/develop AI quota abuse via anonymous sessions`
  - [x] Trusted IP header probe on the live project (gate: no trustworthy header means back to `/architect`), satisfies AC-8. Probed 2026-10-11: `cf-connecting-ip` is the only trusted source (a forged one is rejected by Cloudflare), the `x-forwarded-for` fallback was dropped; recorded as the IP source note in spec 0034; second network check still open; delete the `debug-ip-headers` function in the dashboard
  - [x] Counter tables plus reserve and release Postgres functions, hand run SQL checks recorded here, satisfies AC-1, AC-2, AC-3, AC-4, AC-4b, AC-11. Applied 2026-10-11 to `BartendingAppWeb` via `supabase/migrations/20261011120000_ai_quota_abuse_limits.sql` and `20261011120100_register_ai_quota_cleanup_cron.sql`; types regenerated; security advisor clean for the new objects (only the expected `rls_enabled_no_policy` info). Hand run checks (`supabase/tests/ai_quota_limits_check.sql`, 2026-10-11): 20 of 20 PASS covering tier limits, IP limit, guest cutoff at 1600, full cap at 2000, all or nothing, precedence, release and its zero floor, bad input, permissions, and the cleanup job. Concurrency still to check with parallel calls against the deployed function
  - [x] IP bucket helpers with vitest, and the Edge Function wired to the new limits, release on failure, 429 reasons, and Sentry signals (`IP_HASH_SECRET` set first), satisfies AC-1 to AC-5, AC-7, AC-8, AC-9. `supabase/functions/_shared/ip-bucket.ts` (17 vitest cases) and `generate-drink-idea` deployed as version 5 on 2026-10-11 with `IP_HASH_SECRET` and `ANTHROPIC_API_KEY` set; also fixed a runtime crash where the SDK zod helper needed the zod v4 API (`npm:zod@3.25.76/v4`). Live checks 2026-10-11: guest gets 5 then 429 `user_limit` with `signInHelps: true`; a forged `X-Forwarded-For` and `True-Client-IP` stayed in the caller's one IP bucket; two parallel calls for a last slot gave exactly one 200 and one 429; every failed generation released its user, IP, and total slots back to 0. Not exercised live: the 503 without the secret and the Sentry threshold warnings
  - [x] Shared wrapper plus reason specific messages on web and mobile, satisfies AC-5, AC-6. Code in `packages/shared/src/generateDrinkIdea.ts`, `packages/shared/src/drinkIdeaLimitMessage.ts`, web `drink-ideas-page-client.tsx`, mobile `drink-ideas.tsx`; English copy on both screens until feature 41 translates them
  - [ ] Retention cron, privacy page copy, dashboard settings (anonymous sign in 10/hour, Anthropic spend limit), then drop the old reservation function, satisfies AC-4, AC-10, AC-12, AC-13
- [ ] Verify it: `/check verify AI quota abuse via anonymous sessions`
- [ ] Test it: `/test AI quota abuse via anonymous sessions`
- [ ] Review it (fresh model): `/check review AI quota abuse via anonymous sessions`
- [ ] Document it: `/document AI quota abuse via anonymous sessions`
Spec [0034](../specs/0034-ai-quota-abuse-hardening/index.md) · code in `supabase/functions`, `supabase/migrations`, `packages/shared`, `apps/web`, `apps/mobile`

### 41. Finish Spanish UI translation
Closes feature 23's unmet Done when. The web message catalog has 83 keys in only `common`, `nav`, `language`, `account`, `privacy`, and only 6 files call `useTranslations`/`getTranslations`. The hero, buttons, section headings, filter chips, footer, page titles, recipe page, batch panel, pantry, shopping list, and all of `/es/learn` stay English.
**Done when:** every user facing web string comes from the message catalog with a Spanish translation, and `/es` pages (including recipe and Learn pages) read in Spanish apart from content not yet translated.
- [x] Build it: `/develop finish Spanish UI translation` (built 2026-10-11: every web screen, including admin, now reads its copy from `messages/en.json` and `messages/es.json` (497 keys each, 24 namespaces); page metadata is translated; `src/i18n/messages.d.ts` types every key so a missing key fails typecheck; the drink idea limit message now follows the page locale. Catalog content (recipe and ingredient names, Learn article bodies, quiz titles, region names) is unchanged and stays English until translated)
- code in `apps/web/messages/`, `apps/web/src/i18n/messages.d.ts`, and every screen under `apps/web/src/`; `splitMissingIngredients` in `packages/shared/src/drinkIdeas.ts`

### 42. Batch calculator correctness
Dilution is computed on alcohol only, so batches come out under diluted (spec 0022 AC-6 itself needs changing). Common TheCocktailDB units don't parse (`shot`, `jigger`, `part`, `dl`, `Tblsp`, `1 ½ oz`), so lines show "not scaled" and recipes like Afterglow lose the batch panel. Tiny liter amounts show `0 l`. The batch units (oz / ml / liter) don't match the toggle (oz / ml / cl).
**Done when:** dilution is based on a decided volume, the common units parse (with a decided value for shot and jigger), parts scale relative to a chosen total, tiny amounts never show as zero, unit choices are consistent, and the import job is rerun so existing recipes pick up the new rules.
- [x] Design it (spec): [0035](../specs/0035-batch-calculator-correctness/index.md)
- [x] Build it: `/develop batch calculator correctness` (built in `4ca0599`, on `main`; live checked 2026-11-03: `pnpm reparse-measures --dry-run` reads 1946 rows, 1335 parsed including 76 `shot` and 76 `part`, 0 rows to change; Afterglow stores `part` lines)
  - [x] Shot thread end to end: widened unit check plus pair check migration, unit type split and `toRecognizedUnit` guard at every cast site, shot and jigger parsing, `reparse-measures` script (AC-1, AC-2, AC-9, AC-12)
  - [x] Remaining parser forms and range guards: dl, l, tblsp, pint, qt, gal, `1 ½`, unit then extra words (AC-1, AC-2, AC-11)
  - [x] Batch math and panel, web and mobile: parts with part size input, dilution on all included lines, oz/ml/cl/l with the `<` floor, batch unit follows the toggle, new copy in the message catalog (AC-3 to AC-7, AC-13)
  - [x] Admin save parses measures, and Quick Build parts view (AC-8, AC-10)
  - [x] Live rollout: migrations, deploy web and mobile, reparse dry run then real run, confirm 0 changes on rerun (AC-9)
- [ ] Verify it: `/check verify batch calculator correctness`
- [ ] Test it: `/test batch calculator correctness`
Spec [0035](../specs/0035-batch-calculator-correctness/index.md) · code in `packages/shared`, `packages/import-job`, `supabase/migrations`, `apps/web`, `apps/mobile`

### 43. Shopping list follow ups · done
Review findings on feature 33: `fetch_shopping_list_items` has no `order by`, so items can shuffle; the add search doesn't mark ingredients already in the pantry; the first visit query runs before `ensureAnonymousSession` finishes and only recovers through retries (pantry has the same race); there are no tests for `shoppingList.ts` or its migration.
**Done when:** items load in a stable order, the add search marks pantry items, the first query waits for a session (shopping list and pantry), and `shoppingList.ts` has tests.
- [x] Build it: `/develop shopping list follow ups` (built 2026-10-11 on `feat/shopping-list-follow-ups`: stable oldest first order in `fetch_shopping_list_items`, "In your pantry" marker in the add search on web and mobile, pantry and shopping list queries wait for a session, 12 vitest cases for `shoppingList.ts`. `supabase/migrations/20261011150000_shopping_list_stable_order.sql` is live on `BartendingAppWeb`, checked 2026-10-11)
- code in `supabase/migrations/20261011150000_shopping_list_stable_order.sql`, `packages/shared/src/shoppingList.test.ts`, `apps/web/src/shopping-list/`, `apps/web/src/pantry/use-pantry.ts`, `apps/mobile/src/app/shopping-list.tsx`, `apps/mobile/src/shopping-list/`, `apps/mobile/src/pantry/use-pantry.ts`

### 44. Recipe catalog cleanup · in-progress
Inherited TheCocktailDB data problems: duplicates and misspellings ("Cuba Libra" and "Cuba Libre", "Holloween Punch" and "Halloween Punch"), crude names that are indexed and searchable, instructions that mention unlisted ingredients (Americano's soda water), odd casing ("red Sweet Vermouth", "Highball Glass"), and ice (and probably water) offered as "Add to pantry".
**Done when:** a decided policy for duplicates and crude names (keep, rename, or hide) is applied, a cleanup pass flags instructions naming unlisted ingredients, glass names are consistently cased, and ice and water are excluded from pantry and shopping list actions.
- [x] Design it (spec): `/architect recipe catalog cleanup`
- [ ] Build it: `/develop recipe catalog cleanup` (code built 2026-10-12 on `feat/recipe-catalog-cleanup`; migration `20261012120000_catalog_cleanup.sql` live on `BartendingAppWeb`, checked 2026-10-12; fix pass drafted in `catalogOverrides.json`; `supabase/tests/catalog_cleanup_check.sql` all 12 PASS on 2026-10-12. Live rollout 2026-12-27 on `feat/recipe-catalog-cleanup-rollout`: first hashed import (lock backfill had 0 candidates) removed 2 staple pantry rows; a second import left recipes, lines, ingredient names, staple flags, and source hashes unchanged (AC-4). `report:unlisted` now pages past the 1,000 row cap; 64 findings recorded as `reviewed` plus 4 synonyms. Open: Dry Rob Roy, Manhattan, Pink Gin, and Tom Collins still flag (left as is by the owner, all admin locked); the admin made "Deep Throat Cocktail" is still live (AC-3, delete in admin))
  - [ ] Migration plus overrides file, import validation and dry run, and the web redirect proven end to end on Cuba Libra, satisfies AC-1, AC-2, AC-4, AC-12
  - [ ] All 10 hides, the soft delete checklist, favorites and pins moved, and the mobile redirect, satisfies AC-1, AC-2, AC-3, AC-5
  - [x] Shared glass and ingredient casing applied in the catalog import, the custom recipes import, and admin saves, satisfies AC-4, AC-6, AC-7
  - [ ] Ice and Water as staples: flag, matching, hidden buttons, `includeStaples` search option, satisfies AC-10, AC-11, AC-13
  - [ ] Unlisted ingredient report, fix pass, and live rollout ending with a rerun that changes nothing, satisfies AC-4, AC-8, AC-9
- [ ] Verify it: `/check verify recipe catalog cleanup`
- [ ] Test it: `/test recipe catalog cleanup`
Spec [0036](../specs/0036-recipe-catalog-cleanup/index.md) · code in `supabase/migrations`, `packages/import-job`, `packages/shared`, `apps/web`, `apps/mobile`

### 45. Brand, metadata, and launch readiness · in-progress
Most pages share the title "Bartending App" and one description while the header says "Cocktailist". There's no age gate or responsible drinking notice (alcohol apps usually need a 17+ rating) and no web app manifest.
**Done when:** one product name is used everywhere, each page has its own title and description, an age confirmation (or a decided alternative) meets app store expectations, and a web manifest with icon and name is served.
- [x] Design it (spec): `/architect brand, metadata, and launch readiness`
- [x] Build it: `/develop brand, metadata, and launch readiness` (built 2026-10-12 on `feat/brand-metadata-launch-readiness`; web gate proven in Chromium on dev and a production build, 29 checks; every route titled in en and es; manifest installable in Chrome. Mobile typechecks and Expo resolves the new config, but the gate, splash, and `cocktailist://` reset link have not run on a device yet. The learn article description waits on spec 0033's `summary` column)
  - [x] Thin thread: shared brand and age gate modules, title template, the Cocktailist swap, `#app-content` wrapper and gate store, and a minimal gate on web and mobile, satisfies AC-1, AC-2, AC-9, AC-10, AC-11, AC-13
  - [x] Gate hardening: exempt routes, storage fallback, consent banner and mobile PostHog held until confirmed, accessibility, responsible drinking notices, en/es copy, satisfies AC-11, AC-12, AC-14, AC-15, AC-16, AC-17
  - [x] Icon pipeline and mobile identity: `pnpm icons` from one SVG, every web and Expo asset, bundle ID, scheme, splash, template asset cleanup, satisfies AC-7, AC-8
  - [x] Manifest, share card, and metadata coverage: `manifest.ts`, `opengraph-image.tsx`, `buildOpenGraph`, a title on every route and a description on every indexable one, satisfies AC-1, AC-2, AC-3, AC-4, AC-5, AC-6
- [ ] Verify it: `/check verify brand, metadata, and launch readiness`
- [ ] Test it: `/test brand, metadata, and launch readiness`
Spec [0037](../specs/0037-brand-metadata-launch-readiness/index.md) · code in `packages/shared`, `apps/web`, `apps/mobile`, `assets/brand`, `scripts/generate-icons.mjs`, `scripts/brand.test.ts` · manual launch steps in the spec's _Launch checklist_

### 46. Empty states, UX polish, and accessibility · in-progress
New visitors hit thin pages: Popular says regions "haven't been tagged yet", Drink ideas shows only a heading, home pantry and recommendation sections are empty, and `/en/service` renders nothing. Rating stars show filled beside "No ratings yet". Back buttons need a fallback when there's no history. Recipe images have empty alt text, and the favorite button needs an `aria-label` and `aria-pressed`. Search defaults to A to Z ("A. J.", "A1", "ABC"); deciding on a popular first default is the open call.
**Done when:** every empty page offers a next step (e.g. "Add a few ingredients to get ideas"), Service shows content or a clear state, ratings display reads correctly, Back always goes somewhere sensible, images and the favorite button are labeled for screen readers, and the search default order is decided and applied.
- [x] Design it (spec): `/architect empty states, UX polish, and accessibility`
- [x] Build it: `/develop empty states, UX polish, and accessibility`
  - [x] Thin thread on fame data: popularity migration (codify columns, `search_recipes` fame order, `classic_recipes`, locked down `apply_region_proposals`), fame for every recipe in the tagging scripts, tagging run and top 50 spot check, classics row on web and mobile, Popular empty states, satisfies AC-1, AC-2, AC-3, AC-4, AC-15
  - [x] Empty and loading states: Drink ideas skips matching on an empty pantry, Service spinner and error with Retry, zero ratings without stars and a single rating label, satisfies AC-5, AC-6, AC-7, AC-15
  - [x] Back fallback on web (depth counter of real history pushes, per page parent routes) and the mobile Bartender build fallback, satisfies AC-8
  - [x] Labels, card structure, and keyboard: hero alt, favorite beside the card link with a fixed name, mobile row labels, skip link, nav focus styles, jsx-a11y lint, satisfies AC-9, AC-10, AC-11, AC-12, AC-13, AC-14, AC-15
- [ ] Verify it: `/check verify empty states, UX polish, and accessibility`
- [x] Test it: `/test empty states, UX polish, and accessibility`
Spec [0038](../specs/0038-empty-states-ux-accessibility/index.md) · code in `supabase/migrations`, `packages/shared`, `apps/web`, `apps/mobile`

### 47. Recipe page performance · in-progress
Each recipe request fetches the recipe three times (`generateMetadata`, other locale alternates, the page). Hero images were requested at `w=3840`; commit `9bb462d` corrected the `sizes` hint, which still needs confirming in production.
**Done when:** a recipe request fetches the recipe once per locale (`fetchRecipeDetail` wrapped in React `cache()`, only the other locale's slug fetched for alternates), and production hero images are requested at a phone sized width on phones.
- [ ] Build it: `/develop recipe page performance` (built 2026-10-12 on `feat/recipe-page-performance`; in dev a recipe request now makes one `fetch_recipe_detail` call plus one light `fetch_recipes_by_ids` name lookup for the other locale, down from three detail calls, in en and es. Hero `sizes` checked locally (a 3x phone picks 1200w); still owes a check on the production site)
  - [x] `getRecipeDetail` wrapped in React `cache()`, shared by `generateMetadata` and the page; alternates use the light name lookup
  - [ ] Production hero images requested at a phone sized width on phones
- code in `apps/web/src/app/[locale]/recipes/[slug]/page.tsx`, `apps/web/src/recipes/recipe-detail-header.tsx`

### 48. Repo hygiene · in-progress
Debug captures are committed at the repo root (`.home.html`, `.search.html`, `.negroni.html`, `.noimg.html`, `.noimg2.html`, `.popular.html`, `.404.html`, `.sitemap.xml`). Skills are duplicated in `.agents/skills/` and `.claude/skills/` and will drift. CI is still missing (tracked under feature 2).
**Done when:** the captures are deleted and ignored, skills live in one place, and feature 2's CI workflow exists.
Nov 28 review (F-02): all three gaps are still on `main` at `282c896`, and `feat/repo-hygiene` is now hundreds of commits behind. Recommended: don't merge that branch; redo the build on a fresh branch from `main`, with `ci.yml` running `pnpm install --frozen-lockfile`, `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, and `pnpm test` on every push and pull request, then update `AGENTS.md` (it still says CI is "not yet installed") and delete the stale branch.
- [x] Design it (spec): `/architect repo hygiene`
- [ ] Build it: `/develop repo hygiene`
  - [ ] Base branch and CI: `main` created at `7200f44` and made the GitHub default (manual), clean checkout dry run, `.nvmrc` 24, and a green `ci.yml` that goes red on failure, satisfies AC-6, AC-7, AC-8, AC-9 — rebuilt fresh from `main` (`382fd64`) on 2026-12-20: `main` exists and `master` is gone; clean checkout dry run green (lint, typecheck, 2466 tests) after two fixes (`next typegen` before `tsc`, the unreviewed `admin.recipeAddedOn` placeholder); `.nvmrc` 24, `engines >=22`, `ci.yml` committed. Still open: push and see the first run green and a throwaway branch go red (AC-7, AC-8), and confirm `main` is the GitHub default (AC-6, no `gh` here)
  - [x] Captures removed and `.debug/` plus root dot html and xml ignored, satisfies AC-1, AC-2
  - [x] Skills consolidated in `.claude/skills/`, `.agents/` ignored, and the four `AGENTS.md` link sets repointed via `/sync`, satisfies AC-3, AC-4, AC-5 — links repointed in the build (all resolve), plus the two locked but missing skills (`playwright-best-practices`, `eas-workflows`) installed; `/sync` still recommended for the rest of those files
- [ ] Verify it: `/check verify repo hygiene`
- [ ] Test it: `/test repo hygiene`
Spec [0039](../specs/0039-repo-hygiene/index.md) · code in `.github/workflows/`, `.gitignore`, `.nvmrc`, `package.json`, `.claude/skills/`

### 49. EAS build and submit setup · in-progress · from spec 0037
The mobile app has no `eas.json`, so no store build can be made. Needs development, preview, and production profiles, version auto increment, and an EAS project linked to the `cocktailist` slug from feature 45.
**Done when:** `eas build --profile production` produces signed iOS and Android builds, and `eas submit` can upload them.
- [x] Design it (spec): `/architect EAS build and submit setup`
- [ ] Build it: `/develop EAS build and submit setup` (repo side built 2026-10-12 on `feat/eas-build-submit-setup`: `eas.json` with all four profiles and channels, `expo-updates` with the fingerprint runtime, `expo-dev-client`, the `check-public-env.mjs` build hook, gitignore backstops, the `app_channel` super property, and the build and update scripts; typecheck and 508 tests green. Waiting on the Expo account steps: org, `eas init`, `eas env:create`, `eas update:configure`, and the first builds on a phone)
  - [ ] Android tracer with no store accounts: Expo org and `eas init`, `eas.json` preview and production profiles, EAS environment variables plus `eas env:pull`, the build hook env check, gitignore backstops, and a working preview APK plus incrementing production `versionCode`, satisfies AC-1, AC-3a, AC-4, AC-5, AC-6, AC-10, AC-12
  - [ ] Over the air updates: `expo-updates` with fingerprint runtime and per profile channels, a preview update landing on device, and the `app_channel` PostHog super property, satisfies AC-7, AC-8, AC-9
  - [ ] Development client: `expo-dev-client`, `development` and `development-simulator` profiles, `start` on `--dev-client`, satisfies AC-2
  - [ ] iOS and store submit: both store accounts and app records, first iOS builds, manual first Play upload, service account and App Store Connect API key in EAS, `build:prod` auto submitting to TestFlight and Play internal, store forms answered, satisfies AC-2, AC-3b, AC-4, AC-11, AC-14
  - [x] `build:*` and `update:*` scripts in `apps/mobile/package.json` (plus `build:preview:android`, since `eas` rejects a second `--platform`), satisfies AC-6, AC-13
- [ ] Verify it: `/check verify EAS build and submit setup`
- [ ] Test it: `/test EAS build and submit setup`
Spec [0040](../specs/0040-eas-build-submit-setup/index.md) · code in `apps/mobile/eas.json`, `apps/mobile/app.json`, `apps/mobile/package.json`, `apps/mobile/scripts/`, `apps/mobile/src/analytics/`, `.gitignore`

### 50. Self hosted recipe images · done
Recipe images are hotlinked from TheCocktailDB (and Imgur via pasted admin URLs), so their outage or a hotlink block means no images, and every import silently undoes admin image fixes. Images move into a public `recipe-images` Supabase bucket as hero and card WebP files: admin uploads first, with the TheCocktailDB copy step behind `--copy-images` until they confirm copying is allowed.
**Done when:** the admin can upload, replace, and remove a recipe image that no import overwrites, cards on web and mobile load the 400px file, legacy Imgur links are migrated and removed from `next.config.ts`, orphaned files are swept daily, and TheCocktailDB recipes show a credit.
- [x] Design it (spec): `/architect self hosted recipe images`
- [x] Build it: `/develop self hosted recipe images`
  - [x] One admin upload end to end: migration (image columns, bucket and policies, `admin_set_recipe_image`, import guards), shared `recipeImages.ts`, the admin form file picker, and the remote pattern, satisfies AC-1 to AC-6, AC-11, AC-15
  - [x] Card sizes everywhere on web and mobile via `recipeImageUrl`, satisfies AC-10, AC-11
  - [x] Import job image state and the `--copy-images` copy with sharp, satisfies AC-7, AC-8, AC-9
  - [x] Orphan sweep Edge Function and cron, plus the `migrate:images` legacy migration and Imgur removal, satisfies AC-12, AC-13
  - [x] TheCocktailDB credit on recipe detail, satisfies AC-14
- [ ] Verify it: `/check verify self hosted recipe images` (skipped)
- [ ] Test it: `/test self hosted recipe images` (skipped)
Spec [0041](../specs/0041-self-hosted-recipe-images/index.md) · code in `supabase/migrations`, `supabase/functions`, `packages/shared`, `packages/import-job`, `apps/web`, `apps/mobile`

## Hardening: deferred follow ups (Nov 2026)

Small correctness and launch items promoted from the Deferred list on 2026-11-09.

### 55. Staples in AI drink ideas · done
The drink ideas prompt does not know Ice and Water are always on hand, so it can skip ideas the pantry can really make (from spec 0036, feature 44).
**Done when:** the AI drink ideas prompt treats Ice and Water as always available, and a pantry without them still gets ideas that use them.
- [x] Build it: `/develop staples in AI drink ideas` · code in `supabase/functions/generate-drink-idea/`

### 56. Learn route caching · in-progress
Spec 0025 promised `revalidate = 60` on the Learn routes, but the code has none. Pick timed revalidation or dynamic render and make the code match (from spec 0033, feature 28).
**Done when:** every Learn route has one deliberate caching mode, it is written down in a spec, and an edited article shows up within the promised window.
- [x] Design it (spec): `/architect learn route caching`
- [ ] Build it: `/develop learn route caching`
  - [x] Article route end to end: locale from params (no `getLocale()`), `setRequestLocale`, `cache()`'d `resolveArticle`, `revalidate = 60`, empty `generateStaticParams`, satisfies AC-1, AC-3, AC-6, AC-7
  - [x] Category and landing routes prebuilt per locale with `revalidate = 60`, plus the spec 0025 pointer, satisfies AC-1, AC-2, AC-7, AC-9, AC-10
  - [ ] Deployed gate on a Vercel preview: redirect and 404 checks, measured edit and unpublish delay, satisfies AC-4, AC-5, AC-8
- [ ] Verify it: `/check verify learn route caching`
- [ ] Test it: `/test learn route caching`
Spec [0053](../specs/0053-learn-route-caching.md) · code in `apps/web/src/app/[locale]/learn`

### 57. Batch calculator v2 · in-progress
Three batch gaps from spec 0035: counted lines scale silently (`2 dashes` × 25 shows `50 dashes`), range measures like `2-3 oz` do not batch, and every method gets the same default dilution (feature 42).
**Done when:** counted lines scale in a way a bartender can use, range measures batch using `amount_max_value`, and stirred, shaken, and built drinks each get their own default dilution.
- [x] Design it (spec): `/architect batch calculator v2`
- [ ] Build it: `/develop batch calculator v2`
  - [x] Counted lines end to end: unit constraint and max check migration, `dash`/`splash`/`drop`/`each` parsing, count plus volume batching, the shooter share rule, batch visibility, web and mobile panels, reparse, satisfies AC-1, AC-3, AC-4, AC-7
  - [x] Ranges: parser range forms, `amount_max_value` on every write path and in `fetch_recipe_detail`, two ended batch math and `formatBatchRange`, toggle and Quick Build, satisfies AC-2, AC-3, AC-5, AC-6
  - [x] Method data: `recipes.method` check and `method_source`, enum classifier that skips admin picks, the admin picker with `p_set_method`, satisfies AC-8, AC-11
  - [x] Method dilution defaults and hint, Quick Build method label, copy in all nine locales, satisfies AC-10, AC-12, AC-13
  - [ ] Live rollout: migrations, deploy, reparse (review the `each` dry run list first), classifier run and rerun, satisfies AC-3, AC-9
- [ ] Verify it: `/check verify batch calculator v2`
- [ ] Test it: `/test batch calculator v2`
Spec [0054](../specs/0054-batch-calculator-v2/index.md) · code in `packages/shared`, `packages/import-job`, `supabase/migrations`, `apps/web`, `apps/mobile`

### 58. Locale aware number formatting · in-progress
`es`, `pt`, and `fr` use a decimal comma (French also uses a space as the thousands separator), but measures format the same in every locale (from specs 0045 and 0046, features 54 and 69).
**Done when:** measures, conversions, and batch amounts show the right decimal separator for each locale on web and mobile, from one shared formatter.
- [x] Design it (spec): `/architect locale aware number formatting`
- [ ] Build it: `/develop locale aware number formatting`
  - [x] Thin thread: `numberFormat.ts` (`formatNumber`, `localizeDecimalText`, `parseDecimalInput`), required locale on the conversion formatters, both ingredient lists including verbatim measure text, satisfies AC-1, AC-4, AC-9, AC-10, AC-11
  - [x] Batch and Quick Build: required locale on batch formatters, counts, `formatParts`, and `computeBatch`; unscaled lines and Quick Build fallbacks normalized, satisfies AC-2, AC-3, AC-4, AC-9, AC-11
  - [x] Inputs: comma or dot in part size, dilution, and bar amount; locale prefill; bar form inline error in nine locales; formatted numbers in `partSizeError`, satisfies AC-6, AC-7, AC-8, AC-12
  - [ ] Drink idea amounts, the `String(`/`toFixed(` sweep, and an iOS comma region keypad check, satisfies AC-5, AC-6, AC-11
- [ ] Verify it: `/check verify locale aware number formatting`
- [ ] Test it: `/test locale aware number formatting`
Spec [0055](../specs/0055-locale-aware-number-formatting.md) · code in `packages/shared`, `apps/web`, `apps/mobile`

### 59. Catalog freshness rules · in-progress
Keep the catalog right as it changes: decide whether the import job or an admin edit wins on a catalog recipe (spec 0035), give new imports and admin adds a fame score so they do not sort last (spec 0038), and add a hidden duplicate's name as a `recipe_aliases` entry on the kept recipe (spec 0036).
**Done when:** an import never silently undoes an admin edit, new recipes get a fame score (or a clear flag) on arrival, and searching a merged duplicate's old name finds the kept recipe.
- [x] Design it (spec): `/architect catalog freshness rules`
- [ ] Build it: `/develop catalog freshness rules`
  - [x] The lock end to end: `admin_locked_at`, lock on a real admin change or delete, both imports skip locked content and keep deletes, merge targets can't be deleted, Locked badge, satisfies AC-1, AC-2, AC-3, AC-7, AC-13, AC-14
  - [x] Backfill and guard: `--dry-run --diff-locks`, `import:apply-locks`, and the real import refusing to run until `--backfill-done`, satisfies AC-8, AC-15
  - [x] Upstream changes and Reset: source hashes, changed upstream and kept missing reports, acknowledge on save, Deleted filter, Reset to TheCocktailDB version, satisfies AC-4, AC-5, AC-6, AC-7, AC-13
  - [ ] Merge aliases and fame on arrival: `merge` aliases in `search_recipes`, import tail fame scoring through `apply_fame_on_arrival`, the admin fame field, shared rank recompute, satisfies AC-9, AC-10, AC-11, AC-12
  - [ ] Live rollout: migrations, reviewed backfill, first hashed import, satisfies AC-2, AC-5, AC-8, AC-9, AC-11, AC-15
- [ ] Verify it: `/check verify catalog freshness rules`
- [ ] Test it: `/test catalog freshness rules`
Spec [0056](../specs/0056-catalog-freshness-rules/index.md) · code in `packages/import-job`, `packages/shared`, `supabase/migrations`, `apps/web`

### 60. Store listing copy and app icon · in-progress
Store title, subtitle, keywords, and description in English, Spanish, Brazilian Portuguese, French, Japanese, and Simplified Chinese, plus a designed app icon and an iOS Icon Composer `.icon` dropped in as `assets/brand/mark.svg` (from specs 0037, 0045, 0046, and 0050, features 45, 54, 69, and 72).
**Done when:** listing copy exists for all six locales within each store's length limits, and the designed icon replaces the placeholder in both store builds.
- [x] Design it (spec): `/architect store listing copy and app icon`
- [ ] Build it: `/develop store listing copy and app icon`
  - [x] Copy thread in English: typed `StoreListing`, limits and rules test, `store:metadata` and `store:push` with the URL guard, `metadataPath`, privacy `#contact` anchor, satisfies AC-1, AC-2, AC-3, AC-4, AC-5, AC-10
  - [x] Icon thread: layered `mark.svg` and `mark-small.svg`, gradient tile, generated `app.icon` bundle, `ios.icon` and `ios.image`, regenerated outputs and tests, satisfies AC-7, AC-8, AC-9
  - [x] Five more locales: native `es`, `pt`, `fr`, `ja`, `zh` rewrites, second model review of `ja` and `zh`, satisfies AC-1, AC-2, AC-3, AC-4, AC-6
  - [ ] Live rollout: EAS iOS and Android device builds, `store:push`, Play paste, native skim, satisfies AC-5, AC-8, AC-9
- [ ] Verify it: `/check verify store listing copy and app icon`
- [ ] Test it: `/test store listing copy and app icon`
Spec [0057](../specs/0057-store-listing-app-icon/index.md) · code in `apps/mobile`, `assets/brand`, `scripts`, `apps/web`

### 61. Automated accessibility checks · in-progress
Playwright plus `@axe-core/playwright` on key web pages, run in CI, plus a look at whether a maintained React Native accessibility lint fits Expo's config (from spec 0038, features 2 and 46). Needs feature 48's CI first.
**Done when:** CI fails on serious axe violations on the key web pages, and mobile either runs an accessibility lint or the spec records why not.
- [x] Design it (spec): `/architect automated accessibility checks`
- [ ] Build it: `/develop automated accessibility checks`
  - [ ] Thin thread: gate on feature 48's `ci.yml`, Playwright plus axe with one shared anonymous session scanning the `en` home page locally, then the parallel `a11y` CI job green, proven red, and guarded against missing variables, satisfies AC-1, AC-4, AC-5, AC-8, AC-9, AC-10, AC-12, AC-13, AC-14
  - [ ] Variants and overlays: desktop and phone in light and dark, plus the age gate and consent banner scan, with their fixes, satisfies AC-2, AC-3
  - [ ] Every fixture page and locale with its fixes (including the empty pantry, favorites, and shopping list), the render guard, and the exceptions guard, turning on with an empty exceptions list, satisfies AC-1, AC-6, AC-7, AC-11
  - [ ] Mobile no lint note and `/sync` handoff, satisfies AC-15
- [ ] Verify it: `/check verify automated accessibility checks`
- [ ] Test it: `/test automated accessibility checks`
Spec [0058](../specs/0058-automated-accessibility-checks/index.md) · code in `apps/web/e2e`, `apps/web/playwright.config.ts`, `.github/workflows/ci.yml`, `packages/shared/src/tokens.ts`, `apps/web/src/favorites`

### 81. Drink idea names and garnish · in-progress
The shared drink idea prompt lets an idea's name claim a mixer the recipe lacks (soda, tonic) or borrow a cocktail name (Margarita, Mojito), and lets the steps add a garnish the pantry does not hold, in every language. Found by the Opus review of live Chinese ideas (spec 0052, feature 74), which judged it not language specific.
**Done when:** across languages, an idea's name only names ingredients the recipe uses or an established cocktail it truly is, and no step adds an ingredient or garnish outside the pantry unless it is clearly marked optional.
- [x] Design it (spec): `/architect drink idea names and garnish`
- [ ] Build it: `/develop drink idea names and garnish`
  - [x] Thin thread: pure checks module with tests, garnish field through the function, shared type and parser, and the web card line in English, satisfies AC-1, AC-2, AC-8, AC-10
  - [x] Name check through the retry loop with the retry hint and failure reasons in Sentry, plus the full shared prompt and the Chinese instruction cleanup, satisfies AC-3 to AC-7
  - [x] Mobile card line and both garnish strings in all nine locales on both apps, satisfies AC-2
  - [ ] Live proof: 27 ideas (3 pantries × 9 locales) reviewed in each language, satisfies AC-9
- [ ] Verify it: `/check verify drink idea names and garnish`
- [ ] Test it: `/test drink idea names and garnish`
Spec [0059](../specs/0059-drink-idea-names-garnish/index.md) · code in `supabase/functions/generate-drink-idea/`, `packages/shared/src/generateDrinkIdea.ts`, `apps/web/src/drink-ideas/`, `apps/mobile/src/drink-ideas/`

### 82. Store screenshots and preview video · in-progress
Store screenshots for every required device size, in the six listing locales, plus an optional App Store preview video. Both stores need screenshots before the first submission (from spec 0057, feature 60). The spec covers six captioned shots per locale plus the Play feature graphic; the preview video is deferred.
**Done when:** each listing locale has the screenshots both stores require at every required device size, captured from the real app in that language.
- [x] Design it (spec): `/architect store screenshots and preview video`
- [ ] Build it: `/develop store screenshots and preview video`
  - [ ] Thin thread, one English shot on both platforms: `screenshots` listing block and limits test, analytics off flag, `screenshots` EAS profile, first testIDs, demo seed and accounts, local Android Maestro run, EAS workflow with both artifacts, one rendered frame per canvas, satisfies AC-1, AC-3, AC-4, AC-5, AC-7, AC-8
  - [ ] All six shots in English: remaining testIDs and deep links, AI shot with the shared retry budget, batch, search, and learn, featured recipe pinned, renderer validation, frame layout, and determinism test, satisfies AC-5, AC-6, AC-9, AC-10, AC-11, AC-12
  - [ ] Six locales (after feature 83): native captions and feature graphic lines with the `ja` and `zh` second model pass, per locale queries and titles, the feature graphic, CJK fonts and glyph check, satisfies AC-1, AC-2, AC-5, AC-8, AC-10, AC-11
  - [ ] Live set: full EAS run, render, review checklist with AI idea skims, manual upload to both consoles, satisfies AC-12, AC-13
- [ ] Verify it: `/check verify store screenshots and preview video`
- [ ] Test it: `/test store screenshots and preview video`
Spec [0060](../specs/0060-store-screenshots/index.md) · code in `apps/mobile/.maestro`, `apps/mobile/store`, `apps/mobile/scripts`, `apps/mobile/.eas/workflows`, `apps/mobile/src`

### 83. Mobile hardcoded strings sweep · planned
The mobile drink ideas, pantry, search, recipe detail, batch panel, and learn screens (and likely others) still render English literals ("You can make now", "Find a recipe", "Batch this recipe", "Learn", empty and loading states). Wrap them in `t()` across all nine app locales. Gates feature 82's localized captures (from spec 0060).
**Done when:** no user visible English literal remains on mobile screens, at minimum every string visible in spec 0060's six shots, and each reads correctly in all nine locales, and a test fails when a JSX text node isn't wrapped in `t()` (mirroring the web i18n review test, from the Nov 28 review, I-06).
- [ ] Design it (spec): `/architect mobile hardcoded strings sweep` (skippable if you already know the build: `/develop` directly)

## Hardening: code review fixes (Nov 28, 2026)

Findings from the Cocktailist Fix List (code review of `main` at `282c896`, 2026-11-28; nothing was run in a browser). Items that extend an existing feature are noted there instead: F-01 on 36, F-02 on 48, F-07 on 20, I-03 on 77, I-04 on 64, I-05 on 21, I-06 on 83. Recommended order: 84, 85, 86 first (safety and trust), then the rest. The review's biggest point is verification, not code: 55 features have an unticked `Verify it` box, which is why 91 and 92 are here.

### 84. Wine, beer, and sake ingredient category · in-progress · GA
The ingredient classifier prompt never names wine, sparkling wine, beer, cider, sake, sherry, or port, so they most likely land in `other`. Three features then treat them as alcohol free: mocktails only mode (a mislabeled `non_alcoholic` recipe with champagne passes `mocktail_safe_recipes`), substitutes (an alcohol free recipe can be offered wine as a swap), and the batch calculator's "alcohol only" scope (F-03). Start with a read only SQL check of `other` rows whose names match wine, champagne, beer, cider, sake, sherry, port, vermouth, or bitters, and the mocktail safe recipes that use them. Decide the category name (for example `wine_beer`), then keep one alcoholic category list in `packages/shared` and one SQL helper (for example `public.is_alcoholic_category(text)`) in place of the five hard coded copies, and reclassify the rows.
**Done when:** the read only check returns no rows; `substitutes.test.ts` shows a wine or beer swap is never offered in an alcohol free recipe; `batch.test.ts` shows champagne counts as alcohol; and `supabase/tests/mocktails_only_check.sql` has a mislabeled champagne recipe case.
- [x] Design it (spec): [0066](../specs/0066-wine-beer-sake-category/index.md)
- [x] Build it: `/develop wine beer and sake category`
  - [x] Shared rule: `ingredientCategory.ts` with its truth table, `batch.ts` and `substitutes.ts` wired to it (separate shooter share set), champagne, beer count, and wine swap tests, satisfies AC-2, AC-3, AC-5, AC-6
  - [x] Ship the code first: web deploy and an EAS Update on the current runtime, confirmed live, satisfies AC-11
  - [x] Database thread: constraint, `is_alcoholic_category`, both mocktail views, `fetch_bar_service_data`, tracer Champagne row, `alcoholic_category_check.sql`, mocktail check files on the helper, satisfies AC-1 through AC-5
  - [x] Classifier and reclassification: new prompt, `ingredientCategories` overrides, null count, reviewed fix migration keyed by id, classifier run on the nulls, satisfies AC-7 through AC-10
- [ ] Verify it: `/check verify wine beer and sake category`
- [ ] Test it: `/test wine beer and sake category`
- [ ] Review it (fresh model): `/check review wine beer and sake category`
- [ ] Document it: `/document wine beer and sake category`
Spec [0066](../specs/0066-wine-beer-sake-category/index.md) · code in `packages/shared/src`, `packages/shared/scripts`, `packages/import-job/src`, `supabase/migrations`, `supabase/tests`

### 85. Private comment photo storage · in-progress · GA
Row level security hides `pending` and `flagged` photo rows, but the `comment-photos` bucket is public, so anyone with the URL can open the file whatever its moderation state, until the row is deleted and the daily sweep runs (F-04). Decide between a private pending bucket that the screening function copies to the public bucket on approval, or a fully private bucket served through short lived signed URLs from a security definer function. Either way, remove the stored file when an admin removes a photo.
**Done when:** an unauthenticated `curl` of a pending or flagged photo's object URL returns 400 or 404, and approved photos still render on web and mobile.
- [x] Design it (spec): [0067](../specs/0067-private-comment-photo-storage.md)
- [ ] Build it: `/develop private comment photo storage`
  - [ ] Thin thread: signing function and single select policy migration (bucket still public), seeded fixtures and the live `createSignedUrls` batch check, shared signing on the recipe page fetch, web thumbnails on signed URLs, and the SQL check file, satisfies AC-2, AC-3, AC-4, AC-4a, AC-5
  - [ ] Every surface on web and mobile: all comment producers signed, 50 minute stale time, edit drafts, viewer, admin lists, page re-sign and the "Photo unavailable" tile in every locale, satisfies AC-2, AC-4, AC-4a, AC-5, AC-6
  - [ ] Cleanup and cutover: remove `getCommentPhotoUrl` with a guard test, admin removal tests, pre flip signed fetch checks, then the bucket flip migration (run in the SQL editor), the `curl` checks, and the fixture teardown, satisfies AC-1, AC-3, AC-7, AC-8, AC-9
- [ ] Verify it: `/check verify private comment photo storage`
- [ ] Test it: `/test private comment photo storage`
- [ ] Review it (fresh model): `/check review private comment photo storage`
- [ ] Document it: `/document private comment photo storage`
Spec [0067](../specs/0067-private-comment-photo-storage.md) · code in `supabase/migrations`, `supabase/tests`, `packages/shared/src`, `apps/web/src/comments`, `apps/web/src/admin`, `apps/web/next.config.ts`, `apps/mobile/src/comments`

### 86. Display name screening · in-progress
Display names show publicly on comments and as the "submitted by" credit on approved community recipes, but are only length checked, and a rename after approval changes the credit (F-05). Screen a name whenever it changes (reusing the Haiku pattern from `screen-recipe-submission`), show a neutral fallback ("Community member") while pending or flagged, add names to the admin review queue, and limit renames (for example one per day).
**Done when:** an offensive name shows the fallback publicly and lands in the admin queue, and a normal rename appears after screening.
- [x] Design it (spec): `/architect display name screening`
- [ ] Build it: `/develop display name screening`
  - [x] Screening thread: moderation side table, `set_display_name`, `get_display_names` replacing the broken view, the `screen-display-name` Edge Function with trigger and cron, and the shared client, satisfies AC-1, AC-2, AC-7, AC-8, AC-9, AC-10, AC-14
  - [x] Owner and admin surfaces: web account page status lines, the Names group in Needs review with Approve and Reset, satisfies AC-3, AC-4, AC-10, AC-11, AC-12 (owes /architect: the "Existing name" label on a flagged backfill row, before the backfill)
  - [ ] Rename limits and mobile: the 24 hour rename rule, the flag and candidate windows, and the mobile account screen and submit form, satisfies AC-5, AC-6, AC-11
  - [ ] Copy and backfill: "Community member" in all 9 locales, then screen the existing names once, satisfies AC-12, AC-13
- [ ] Verify it: `/check verify display name screening`
- [ ] Test it: `/test display name screening`
Spec [0068](../specs/0068-display-name-screening/index.md) · code in `supabase/migrations`, `supabase/functions/screen-display-name`, `supabase/tests`, `packages/shared/src`, `apps/web/src/auth`, `apps/web/src/admin`, `apps/web/messages`

### 87. Web security headers · in-progress
`apps/web/next.config.ts` only sets font caching headers. There is no clickjacking protection, HSTS, referrer policy, `nosniff`, permissions policy, or Content Security Policy, on a site with sign in and account deletion (F-06). Start the CSP in report only mode, allowing Supabase, PostHog, Vercel, and the inline age gate and theme scripts by hash or nonce; enforce it once reports are clean.
**Done when:** `curl -I` of any page shows the headers, and the site still works with the CSP in report only mode, then enforced after 7 clean days.
- [x] Design it (spec): `/architect web security headers`
- [ ] Build it: `/develop web security headers`
  - [ ] Thread: confirm which responses get `next.config.ts` headers, then the header builder (six fixed headers plus the production report only CSP), its `next.config.ts` wiring, and the guarded `/api/csp-report` route, satisfies AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-7, AC-11
  - [x] Environments: PostHog origin derivation, the preview Vercel Toolbar set, and the dev extras, satisfies AC-8, AC-9, AC-10
  - [ ] Prove report only is clean: walk the key flows on a preview and on production, fix own page violations, start the 7 day window, satisfies AC-12
  - [ ] Enforce: after 7 clean days, the one line `CSP_MODE` PR and a walk of the flows again, satisfies AC-13
- [ ] Verify it: `/check verify web security headers`
- [ ] Test it: `/test web security headers`
Spec [0085](../specs/0085-web-security-headers/index.md) · code in `apps/web/next.config.ts`, `apps/web/src/security`, `apps/web/src/app/api/csp-report`

### 88. Submission edits and the daily cap · done
Every save in `save_recipe_submission`, including a typo fix on a pending submission, counts toward `recipe_submission_usage`, so ten edits in a day block new submissions (F-08, feature 68). Decide whether that is intended, since each edit triggers a new screening call; if not, count only new submissions and add a separate per submission edit limit.
**Done when:** a test in the submissions checks shows an edit no longer blocks a new submission under the cap (or the spec records why it should).
- [x] Design it (spec): `/architect submission edits and daily cap`
- [x] Build it: `/develop submission edits and daily cap`
  - [x] Rule and checks: the edit cap migration (row `edit_day`/`edit_count`, usage `edit_count`, `save_recipe_submission` split, no op saves) with its rollback, then the updated submissions checks run live, satisfies AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-7, AC-9
  - [x] Copy: `edit_cap` and `edit_daily_cap` in the shared error mapping, plus the new and reworded strings in all 9 web and 9 mobile locales, satisfies AC-8
- [x] Verify it: `/check verify submission edits and daily cap`
- [ ] Test it: `/test submission edits and daily cap`
Spec [0086](../specs/0086-submission-edits-daily-cap/index.md) · code in `supabase/migrations`, `supabase/tests`, `packages/shared/src/submissions`, `apps/web/messages`, `apps/mobile/src/i18n/locales`

### 89. Mobile tab icons and glass placeholder
Search, pantry, shopping list, drink ideas, popular, learn, and service tabs reuse `home.png` or `explore.png` (7 TODOs in `apps/mobile/src/components/app-tabs.tsx`), and `recipe-image.tsx` has no real glass placeholder. Store screenshots (feature 82) would show this (F-09).
**Done when:** every tab has a distinct icon, ideally from the web nav's icon set, a real glass placeholder ships, and no `missing asset` TODOs remain.
- [ ] Design it (spec): `/architect mobile tab icons` (skippable if you already know the icon set: `/develop` directly)

### 90. One shared Claude model constant · done
`packages/shared/src/ingredientClassification.ts` pins `claude-haiku-4-5-20251001` while the Edge Functions use `claude-haiku-5-5`, so classification behaves differently from the rest of the pipeline (F-10). Move the model ID into one shared constant used by every script and function, then rerun classification for the rows feature 84 changes.
**Done when:** `grep -rn "claude-haiku"` shows a single source of truth.
- [x] Build it: `/develop shared claude model constant`
  - [x] One constant: `CLAUDE_HAIKU_MODEL` in `packages/shared/src/claudeModel.ts`, a Deno hand copy in `supabase/functions/_shared/claude-model.ts` locked by `claude-model.test.ts`; every 4.5 caller moved to 5.5 with thinking off (the engineer's call, keeps 4.5 token use and latency)
  - [x] Ship and rerun: `generate-drink-idea` v32 deployed on 5.5 (built from the live syrup branch code plus the swap; live guest proof 2026-12-20 returned an idea first try); the other functions only swapped a literal for the same value, no deploy needed. `classify-ingredients` rerun 2026-12-20: 292 rows classified on 5.5, 0 skipped, 0 still null. Two misses fixed with `ingredientCategories` overrides and a rerun: `hard lemonade` → `wine_beer`, `apple cider` → `other` (both its recipes list it beside whiskey or sparkling cider, so it reads as the juice)
Code in `packages/shared/src/claudeModel.ts`, `supabase/functions/_shared/claude-model.ts`

### 91. End to end smoke tests · in-progress
No browser or component tests exist on `main` (no Playwright config, no `*.test.tsx`). Add Playwright tests for the core paths in `en` and one other locale: home loads, search finds "Negroni", the recipe page renders with the batch panel, pantry add and remove, shopping list add and buy, the privacy page, and the age gate, run in CI against `next build && next start` (I-01). Shares its Playwright setup with feature 61 and needs feature 48's CI first. Spec 0101 adds mobile: the same paths as Maestro flows on an Android `e2e` build in EAS Workflows (needs feature 49's Expo account steps).
**Done when:** the suite runs in CI and fails if any core page throws.
- [x] Design it (spec): `/architect end to end smoke tests`
- [ ] Build it: `/develop end to end smoke tests`
  - [ ] Web thin thread: gate on feature 48's `ci.yml` (building 0058's shared Playwright base if it isn't there yet), the `smoke` project with the error, status, and path guard, overlay and message helpers, the en home test, then the parallel `e2e` CI job green and proven red, satisfies AC-1, AC-7, AC-9, AC-10, AC-11, AC-18 — local part built 2026-12-20 (shared Playwright base with `setup` and `smoke` projects, `auth.setup.ts`, `COOKIE_CONSENT_KEY` export, ignores, `test:e2e` scripts, `e2eTool: playwright`; guard proven red on a thrown error, a 404, and a redirect); the `e2e` CI job (AC-10, AC-11) still waits on feature 48's `ci.yml`, which does not exist yet; 0058's a11y projects and `test:a11y` are not built, so AC-1's split holds by `*.smoke.ts` only
  - [x] Web paths: batch panel `aria-labelledby`, read paths in en and es, pantry and shopping list as fresh guests with reload checks, both age gate answers, satisfies AC-2, AC-3, AC-4, AC-5, AC-6, AC-8
  - [ ] Mobile thin thread (after feature 49's Expo steps): `e2e` EAS profile, first testIDs, the age gate yes flow locally and in `e2e-smoke.yml` (fingerprint, repack or build, Maestro, artifact), proven red, satisfies AC-12, AC-14, AC-15, AC-16, AC-17
  - [ ] Mobile paths and hand off: read paths in en and es, pantry and shopping list with cold restarts, age gate no, then `/sync`, satisfies AC-13, AC-14, AC-18
- [ ] Verify it: `/check verify end to end smoke tests`
- [ ] Test it: `/test end to end smoke tests`
Spec [0101](../specs/0101-end-to-end-smoke-tests/index.md) · code in `apps/web/e2e`, `apps/web/playwright.config.ts`, `.github/workflows/ci.yml`, `apps/mobile/.maestro/smoke`, `apps/mobile/.eas/workflows`, `apps/mobile/eas.json`, `apps/mobile/src`

### 92. Launch verify backlog
Only 7 features have a ticked `Verify it` box. Work through the GA and launch critical ones first (I-02), ticking each feature's own box with its run date.
**Done when:** every launch critical feature below has a dated PASS line.
- [ ] `/check verify admin privilege escalation fix` (35, GA)
- [ ] `/check verify ai quota abuse via anonymous sessions` (40, GA)
- [ ] `/check verify user submitted recipes` (68, GA)
- [ ] `/check verify recipe search and detail` (5)
- [ ] `/check verify guest pantry` (6)
- [ ] `/check verify sign in and cross device sync` (9)
- [ ] `/check verify privacy policy and cookie consent` (13)
- [ ] `/check verify brand, metadata, and launch readiness` (45)
- [ ] `/check verify empty states, ux polish, and accessibility` (46)

### 82. Store screenshots and preview video · needs a decision
Store screenshots for every required device size, in the six listing locales, plus an optional App Store preview video. Both stores need screenshots before the first submission (from spec 0057, feature 60).
**Done when:** each listing locale has the screenshots both stores require at every required device size, captured from the real app in that language.
- [ ] Design it (spec): `/architect store screenshots and preview video`

## Slice 32: Search sort control

### 62. Search sort control · in-progress
A "Popular / A to Z" toggle on search for people who miss alphabetical browsing (from spec 0038, feature 46).
**Done when:** search on web and mobile can switch between popular and alphabetical order, and the choice sticks for the session.
- [x] Design it (spec): `/architect search sort control`
- [ ] Build it: `/develop search sort control`
  - [x] Thin thread on web: `sort_order` on `search_recipes` (locale collated A to Z within match groups, applied by hand in the SQL editor, rollback file, SQL check), shared `SearchSort` and `searchRecipes` sort, web segmented control, URL param, server render, strings in nine locales, satisfies AC-1, AC-3, AC-4, AC-5, AC-6, AC-7, AC-8, AC-11, AC-12, AC-14
  - [x] Mobile control: segmented control, in memory sort context in the root layout, query key, new `search` strings namespace in nine locales, satisfies AC-2, AC-10, AC-11, AC-12
  - [x] Session memory and analytics: web `sessionStorage` restore, `search_sort_changed` event and `sort` on `search_performed` on both apps, satisfies AC-9, AC-13
  - [ ] Live fame scores: run `tag-regions`, spot check, `apply-regions` (engineer run, blocks verify, also closes spec 0038's open tagging task), satisfies AC-15
- [ ] Verify it: `/check verify search sort control`
- [ ] Test it: `/test search sort control`
Spec [0061](../specs/0061-search-sort-control/index.md) · code in `supabase/migrations`, `packages/shared/src`, `apps/web/src/recipes`, `apps/web/src/components`, `apps/mobile/src/recipes`, `apps/mobile/src/components`

## Slice 33: Comment safety

### 63. Comment safety · in-progress
A report button on comments and photos that feeds the admin comments page, a block action with a Blocked people list, plus Claude Haiku screening that keeps every new photo hidden until it passes and holds a flagged photo until an admin reviews it (from spec 0032, features 31 and 34).
**Done when:** any signed in user can report a comment or photo once and block another user, reports and flagged photos show up in a Needs review tab on the admin comments page, three reports from established accounts hide an item, and no photo is visible to others before it passes screening or an admin clears it.
- [x] Design it (spec): [0062](../specs/0062-comment-safety/index.md)
- [x] Build it: `/develop comment safety`
  - [x] Screening thread: moderation status columns and RLS visibility helpers, the screening trigger, cron and 1 hour backstop, the `screen-comment-photo` Edge Function on Haiku 5.5, and the author's status badges on web, satisfies AC-1 through AC-5, AC-10, AC-13, AC-16
  - [x] Reports: `content_reports`, `report_content`, delete triggers, and the report dialog with hide for the reporter on web, satisfies AC-6 through AC-9, AC-13, AC-16
  - [x] Admin review: the Needs review tab, nav badge, and Clear and Remove on `/admin/comments`, satisfies AC-11, AC-12
  - [x] Blocks: `user_blocks`, the Block action, and the Blocked people list on web, satisfies AC-14 through AC-16
  - [x] Mobile parity, strings in all 9 locales, and the privacy page paragraph, satisfies AC-17, AC-18
- [ ] Verify it: `/check verify comment safety`
- [ ] Test it: `/test comment safety`
Spec [0062](../specs/0062-comment-safety/index.md) · code in `supabase/migrations`, `supabase/functions/screen-comment-photo`, `packages/shared/src`, `apps/web/src/comments`, `apps/web/src/admin`, `apps/mobile/src/comments`

## Slice 34: Translate Learn and quizzes

### 64. Translate Learn and quizzes · needs a decision
Learn articles and quizzes are English only in every locale (from spec 0045, features 28, 29, 54). The spec should also decide whether article bodies move from SQL migrations to markdown files in the repo plus a sync script (from spec 0033).
**Done when:** Learn articles, summaries, and quizzes read in `es` and `pt` where a translation exists, fall back to English where it does not, and editing an article no longer means hand writing SQL in three languages.
Nov 28 review (I-04): all nine locales now have a translated UI except Learn and quizzes. Recommended: translate only after feature 39's fact check pass, so errors aren't copied into eight languages.
Nov 29 (from spec 0069): Learn content lives in the database, edited from `/admin/articles` (feature 115). Plan translations as database rows edited there, not repo markdown files plus a sync script.
- [ ] Design it (spec): `/architect translate learn and quizzes`

## Slice 35: Ingredient substitution suggestions

### 65. Ingredient substitution suggestions · in-progress
When an ingredient is 86'd in Bartender Mode, suggest a swap so the drink can still be made (from spec 0023, feature 26).
**Done when:** a recipe with an 86'd ingredient shows at least one sensible substitute where one exists, and says so plainly where none does.
- [x] Design it (spec): [0065](../specs/0065-ingredient-substitution-suggestions/index.md)
- [ ] Build it: `/develop ingredient substitution suggestions`
  - [x] Data and shared logic: swap tables, `substitutes_reviewed_at`, `fetch_bar_service_data` returning swaps with translations and `alcohol_free`, a few hand seeded rows, `pickSubstitutes` and `formatSubstituteAmount`, satisfies AC-2 through AC-9, AC-15
  - [x] Web thin thread: Quick Build loads the current bar's service data and shows the 86'd banner with swaps, buster `bartender-mode-v2`, satisfies AC-1 through AC-8, AC-10
  - [x] Mobile parity, the menu "swap available" hint, strings in 9 locales, and `substitutes_shown`, satisfies AC-1 through AC-12
  - [ ] Catalog seeding: Haiku propose and apply scripts, your review and apply across the catalog, and note translations in `translate-catalog`, satisfies AC-13, AC-14
- [ ] Verify it: `/check verify ingredient substitution suggestions`
- [ ] Test it: `/test ingredient substitution suggestions`
Spec [0065](../specs/0065-ingredient-substitution-suggestions/index.md) · code in `supabase/migrations`, `packages/shared/src`, `packages/shared/scripts`, `apps/web/src/service`, `apps/mobile/src/app/bartender-build`, `apps/mobile/src/app/service.tsx`

## Slice 36: Shared shift log

### 66. Shared shift log · needs a decision
A build history for a bar, saved on the server and visible to all staff, beyond today's per bartender recently viewed list kept on the device (from spec 0023, feature 26).
**Done when:** every staff member of a bar sees the same list of drinks made this shift, and people outside the bar cannot read it.
- [ ] Design it (spec): `/architect shared shift log`

## Slice 37: Mocktails only mode

### 67. Mocktails only mode · in-progress
Let under age visitors in with alcoholic recipes hidden everywhere, instead of turning them away at the age gate (from spec 0037, feature 45).
**Done when:** a visitor who fails the age gate can choose mocktails only and never sees an alcoholic recipe in search, detail, ideas, Learn, or recommendations.
- [x] Design it (spec): `/architect mocktails only mode`
- [x] Build it: `/develop mocktails only mode`
  - [x] Thin thread on web: the `mocktails` gate state, the blocked screen button, migration 1 (both views, the Fancy White Russian fix, `search_recipes`, `fetch_recipe_detail`), filtered search, the recipe notice, the badge, satisfies AC-1 to AC-4, AC-6, AC-14 to AC-17, AC-19
  - [x] Every other list on web: migration 2 (ten more functions), drink ideas, recommendations, popular, homepage, favorites, pantry, ingredient search, shopping list, and the AI ideas flag, satisfies AC-5, AC-7, AC-8, AC-17
  - [x] Hidden areas on web: Learn spirits, wine, and beer; quizzes; service; account and admin; comment and rating controls; nav, satisfies AC-9 to AC-13
  - [x] Mobile parity, satisfies AC-1 to AC-16, AC-19
  - [x] Seven more locales and `verify.md`, satisfies AC-18
- [ ] Verify it: `/check verify mocktails only mode`
- [ ] Test it: `/test mocktails only mode`
Spec [0063](../specs/0063-mocktails-only-mode/index.md) · code in `supabase/migrations`, `packages/shared`, `supabase/functions/generate-drink-idea`, `apps/web`, `apps/mobile`

## Slice 38: User submitted recipes

### 68. User submitted recipes · in-progress · GA
Signed in users submit their own recipes, and an admin reviews them before they reach the public catalog.
**Done when:** a signed in user can submit a recipe, it stays private until an admin approves it, and approved recipes appear in search with the author credited.
- [x] Design it (spec): `/architect user submitted recipes`
- [x] Build it: `/develop user submitted recipes`
  - [x] Thin thread on web: submissions table and author and admin functions, `recipes.submitted_by`, shared validation, the approve Edge Function, My recipes and the submit form, the admin queue and review, and the credit line with JSON-LD, satisfies AC-1 to AC-5, AC-10, AC-11, AC-16, AC-21, AC-23
  - [x] Author lifecycle and form helpers: edit and resubmit, withdraw, reject with reason, stale review guard, duplicate warning, ingredient autocomplete, search prompt, satisfies AC-6, AC-7, AC-13, AC-14, AC-21
  - [x] Photos, screening, and Draft English: the private bucket and copy on approval, the Haiku screening function with trigger, cron, and caps, the "Not screened" warning, and the English draft for non English submissions, satisfies AC-8, AC-9, AC-11, AC-12, AC-15
  - [x] Safety and lifecycle: block from submitting, the daily cleanup job, account deletion cleanup, the import guard test, and mocktails hiding, satisfies AC-17 to AC-20, AC-22
  - [x] Mobile parity, strings in all 9 locales, analytics, and `verify.md`, satisfies AC-1, AC-3, AC-6 to AC-8, AC-16, AC-20, AC-21, AC-24
- [ ] Verify it: `/check verify user submitted recipes`
- [ ] Test it: `/test user submitted recipes`
- [ ] Review it (fresh model): `/check review user submitted recipes`
- [ ] Document it: `/document user submitted recipes`
Spec [0064](../specs/0064-user-submitted-recipes/index.md) · code in `supabase/migrations`, `supabase/functions`, `packages/shared`, `apps/web`, `apps/mobile`

## Slice 39: More languages

Each language rides the language agnostic locale setup from feature 54: a `supported_locales` row, entries in `packages/shared/src/locale.ts`, message files, a catalog translation and recipe notes backfill, native review, then launch through `LAUNCHED_LOCALES`. Ordered from lowest to highest lift. The non Latin scripts share open questions (search without a Postgres stemmer, fonts, line breaking) that the first of them to reach `/architect` should settle for the rest.

### 69. French · in-progress
Adds French (`fr`, written as in France) on web, mobile, the recipe catalog, recipe notes, and drink ideas, on the Portuguese path, with an accent insensitive `public.french_unaccent` search config and no SQL function edits. Hidden behind `LAUNCHED_LOCALES` until a native French review signs off. Starts after feature 54 passes `/check verify`.
**Done when:** `/fr` pages and the mobile app read in French (untranslated content falls back to English), French search works, and French is launched in the switcher, detection, sitemap, and hreflang.
- [x] Design it (spec): `/architect french locale`
- [ ] Build it: `/develop french locale`
  - [x] Thin thread, unlaunched: the `unaccent` extension, the `french_unaccent` config and `fr` row, `locale.ts` entries, `normalizeFrenchTypography`, test fixes, the edge function's French, stub message files, one recipe translated, satisfies AC-3 to AC-7, AC-12, AC-14
  - [x] Content: terms review, then the full catalog backfill and the `--locale fr` notes proposal, satisfies AC-2, AC-9 to AC-11
  - [x] French UI strings, then a native review of strings, labels, drink ideas, and every note, then the notes apply, satisfies AC-1, AC-10, AC-12, AC-13
  - [ ] Launch: `fr` in `LAUNCHED_LOCALES` and `CATALOG_TRANSLATION_LOCALES` in one commit, a mobile build, the production sitemap and hreflang check, satisfies AC-8, AC-15, AC-16
- [ ] Verify it: `/check verify french locale`
- [ ] Test it: `/test french locale`
Spec [0046](../specs/0046-french-locale.md) · code in `supabase/migrations`, `packages/shared`, `packages/import-job`, `supabase/functions/generate-drink-idea`, `apps/web`, `apps/mobile`

### 70. Russian · done
Adds Russian (`ru`). Built in `russian` search config; first Cyrillic locale and first with three plural forms, so message plurals and number formatting (feature 58) need a check.
**Done when:** `/ru` pages and the mobile app read in Russian with correct plurals (untranslated content falls back to English), Russian search works, and Russian is launched in the switcher, detection, sitemap, and hreflang.
- [x] Design it (spec): `/architect russian locale`
- [ ] Build it: `/develop russian locale` (starts after feature 69 passes `/check verify`)
  - [x] Thin thread, unlaunched: the `ru` row, `locale.ts` entries, transliterated slugs, Lora headings and share image font, `normalizeRussianTypography`, the edge function's Russian, mobile registration with the Node plural test, one recipe translated, satisfies AC-3 to AC-7, AC-9 to AC-11, AC-17, AC-18 (built ahead of feature 69's verify by choice; the live Cyrillic slug and ё search checks wait for a Cyrillic recipe name in the backfill, see verify.md)
  - [x] Plural forms and placeholder list tests, satisfies AC-11, AC-12 (the six web `ru` plural messages got drafted Russian forms so the test passes; they await the step 5 review)
  - [x] Content: terms review, full catalog backfill, the `--locale ru` notes proposal, and the Russian UI strings, satisfies AC-1, AC-2, AC-12, AC-14 to AC-16 (two lime instruction fixes and the admin form check still open in verify.md)
  - [x] Native review of strings, labels, drink ideas, and every note, then the notes apply, satisfies AC-1, AC-12, AC-13, AC-15, AC-17 (one drink idea check against `generate-drink-idea` version 10 still open in verify.md)
  - [ ] Launch: `ru` in `LAUNCHED_LOCALES` and `CATALOG_TRANSLATION_LOCALES` in one commit, a mobile build, the production sitemap and hreflang check, satisfies AC-8, AC-19, AC-20 (launch commit made 2026-11-11; the web deploy, mobile build, and production checks remain)
- [ ] Verify it: `/check verify russian locale`
- [x] Test it: `/test russian locale`
Spec [0047](../specs/0047-russian-locale/index.md) · code in `supabase/migrations`, `packages/shared`, `packages/import-job`, `supabase/functions/generate-drink-idea`, `apps/web`, `apps/mobile`

### 71. Hindi · in-progress
Adds Hindi (`hi`). Built in `hindi` search config (confirmed on Postgres 17.6); Noto Sans and Noto Serif Devanagari on web; recipe slugs fall back to the English name through a new locale agnostic `base_name` on the recipe read functions; the `/hi` share image stays English. Built now, unlaunched; launch waits on the native review and notes apply, not on features 69 and 70.
**Done when:** `/hi` pages and the mobile app read in Hindi with correct Devanagari rendering (untranslated content falls back to English), Hindi search returns sensible results, and Hindi is launched in the switcher, detection, sitemap, and hreflang.
- [x] Design it (spec): `/architect hindi locale`
- [ ] Build it: `/develop hindi locale`
  - [x] Prerequisite, repo wide: register the web type scale with Tailwind (`/develop` from spec [0049](../specs/0049-type-scale-reaches-tailwind/index.md): `@theme inline` type entries, Prettier clean generator, the `@theme` test, the compiled CSS check, the visual pass), its own commit; unblocks 0048 AC-10
  - [x] Thin thread, unlaunched: the `hi` row, `locale.ts` entries, `normalizeHindiTypography`, Noto fonts and `:lang(hi)` tokens, `SHARE_IMAGE_LOCALE`, the edge function's Hindi, mobile registration and the phone checks, one recipe translated, satisfies AC-3, AC-4, AC-6, AC-7, AC-10, AC-11, AC-17 to AC-20, AC-23 (generate-drink-idea version 11; Japanese Fizz and Jamaica Kiss translated; review notes in verify.md)
  - [x] Slug source: `base_name` on the eight recipe read functions and the English name slug fallback, satisfies AC-5, AC-9 (migration applied 2026-11-11; the `/hi` no redirect click check waits on step 1's translated recipe)
  - [x] Content: terms review, full catalog backfill, the `--locale hi` notes proposal, and the Hindi UI strings, satisfies AC-1, AC-2, AC-12, AC-14 to AC-16 (lemonade and lemon-lime soda pinned; generate-drink-idea version 12; admin form check passed; 12 note lines for review still open in verify.md)
  - [ ] Native review of strings, labels, drink ideas, and every note, then the notes apply, satisfies AC-1, AC-12, AC-13, AC-15, AC-17, AC-20
  - [ ] Launch (after the native review sign off): `hi` in `LAUNCHED_LOCALES` and `CATALOG_TRANSLATION_LOCALES` in one commit, a mobile build, the production sitemap and hreflang check, and the store listings, satisfies AC-8, AC-21, AC-22
- [ ] Verify it: `/check verify hindi locale`
- [ ] Test it: `/test hindi locale`
Spec [0048](../specs/0048-hindi-locale/index.md) · prerequisite [0049](../specs/0049-type-scale-reaches-tailwind/index.md) · code in `supabase/migrations`, `packages/shared`, `packages/import-job`, `supabase/functions/generate-drink-idea`, `apps/web`, `apps/mobile`

### 72. Japanese · in-progress
Adds Japanese (`ja`) on the Hindi path with the `simple` search config, plus a locale agnostic CJK "contains" search tier (`search_fold`, `has_cjk`) in `search_recipes` and `search_ingredients` that fires only for queries with Han, kana, or Hangul characters, so Korean and Chinese reuse it. Noto Sans JP and Noto Serif JP on `/ja` only; English name slugs through `base_name`; the `/ja` share image stays English. Built unlaunched; launch waits only on Japanese's own sign offs.
**Done when:** `/ja` pages and the mobile app read in Japanese (untranslated content falls back to English), searching a Japanese drink or ingredient name finds it, and Japanese is launched in the switcher, detection, sitemap, and hreflang.
- [x] Design it (spec): `/architect japanese locale`
- [ ] Build it: `/develop japanese locale`
  - [ ] Thin thread, unlaunched: the `ja` row, `locale.ts` entries, `normalizeJapaneseTypography` and its edge function copy with the hand copies test, the `/ja` only Noto JP stylesheet (build time fetch plus postbuild check) and `:lang(ja)` CSS, `SHARE_IMAGE_LOCALE`, the named test updates, mobile registration and the English set phone checks, one recipe translated, satisfies AC-5, AC-7, AC-8, AC-10 to AC-12, AC-18 to AC-22
  - [x] CJK search tier: `search_fold`, `has_cjk`, and the contains tier in `search_recipes` and `search_ingredients`, with the six locale before and after snapshot and the widened structure query, satisfies AC-3 to AC-6 (migration `20261111150000_cjk_search.sql` applied 2026-11-11; after apply snapshot in 7 locales as `anon` and `authenticated` shows 0 differences, grants, folds, and structure query pass; live `ja` searches on the backfilled catalog pass 2026-11-12)
  - [x] Content: terms review, full catalog backfill, the `--locale ja` notes proposal, and the Japanese UI strings, satisfies AC-1, AC-2, AC-13, AC-15 to AC-17 (2026-11-11: web and mobile `ja.json` fully drafted in polite Japanese, `other` only plurals, awaiting native review; 2026-11-12: terms approved, catalog backfilled with lime and lemon clean, 473 notes proposed, admin notes save checked on Jamaica Kiss, live `ja` drink idea passes on generate-drink-idea version 16; review notes in verify.md)
  - [x] Native review of strings, labels, drink ideas, and every note, then the notes apply, satisfies AC-1, AC-13, AC-14, AC-16, AC-18, AC-21 (2026-11-12: notes applied before the review at your call, 473 of 473, other locales unchanged; review signed off by you the same day with no changes; the AC-21 phone checks are still owed under the thin thread)
  - [ ] Launch (after the native review sign off): `ja` in `LAUNCHED_LOCALES` and `CATALOG_TRANSLATION_LOCALES` in one commit with the launch tests, a mobile build, the production sitemap and hreflang check, and the store listings, satisfies AC-9, AC-23, AC-24 (launch commit b050747 2026-11-12; the mobile build, production check, and store listings are still owed)
- [ ] Verify it: `/check verify japanese locale`
- [ ] Test it: `/test japanese locale`
Spec [0050](../specs/0050-japanese-locale/index.md) · code in `supabase/migrations`, `packages/shared`, `packages/import-job`, `supabase/functions/generate-drink-idea`, `apps/web`, `apps/mobile`

### 73. Korean · in-progress
Adds Korean (`ko`) on the Japanese path in 해요체, with no SQL function change: a `('ko', 'simple')` row reuses spec 0050's CJK contains search. `normalizeKoreanTypography` for all Korean AI text, plus `normalizeKoreanName` on name fields so a middle dot never hides a drink name from search. Noto Sans KR and Noto Serif KR 600 on `/ko` only, from a second self hosted font entry; `word-break: keep-all` on web and `hangul-word` on iOS. English name slugs and an English share image. No human review: an Opus second pass against a checklist in verify.md gates launch.
**Done when:** `/ko` pages and the mobile app read in Korean (untranslated content falls back to English), Korean search finds drinks and ingredients, and Korean is launched in the switcher, detection, sitemap, and hreflang.
- [x] Design it (spec): `/architect korean locale`
- [ ] Build it: `/develop korean locale`
  - [ ] Thin thread, unlaunched: the `ko` row, `locale.ts` entries, both Korean normalizers with `localeNameTypography` and the edge function copies with the hand copies test, the `ko` font entry with the per entry face minimum and widened postbuild matcher, `:lang(ko)` CSS, the iOS `hangul-word` Text prop, the `ko` strings scan, mobile registration, one recipe translated, and the English set phone checks, satisfies AC-4 to AC-7, AC-9 to AC-12, AC-17 to AC-19, AC-21, AC-22 (thin thread commit de8b06f 2026-11-12; the stored `ko` preference check, the mobile dev and production build lists, and the English set phone checks are still owed)
  - [x] Content: the AI terms pass, full catalog backfill with the Hanja, dot, lime, and lemon checks, the live `ko` searches, the `--locale ko` notes proposal, and the Korean UI strings, satisfies AC-1 to AC-3, AC-13 to AC-16 (2026-11-13: terms pass applied, catalog backfilled with every check clean, live `ko` searches pass, 473 notes proposed, UI strings drafted in fad5564; the AC-16 admin save still needs a confirmed click through)
  - [ ] AI second pass (Opus, the verify.md checklist) over strings, catalog sample, drink ideas, and every note, then the notes apply, satisfies AC-1, AC-15, AC-17, AC-20, AC-21 (2026-11-13: review fixes in 56a7104, notes applied to 473 `ko` rows; notes facts pass done and reapplied on 2026-11-13, 176 lines fixed; still owed: 2 drink ideas after the redeploy and limit reset, and the 360 px and phone checks)
  - [ ] Launch (after the AI pass is recorded): `ko` in `LAUNCHED_LOCALES` and `CATALOG_TRANSLATION_LOCALES` in one commit with the launch tests, a mobile build, the production sitemap and hreflang check, and the store listings, satisfies AC-8, AC-23, AC-24 (launch commit fbe627d 2026-11-13; the mobile build, production check, and store listings are still owed)
- [ ] Verify it: `/check verify korean locale`
- [ ] Test it: `/test korean locale`
Spec [0051](../specs/0051-korean-locale/index.md) · code in `supabase/migrations`, `packages/shared`, `packages/import-job`, `supabase/functions/generate-drink-idea`, `apps/web`, `apps/mobile`

### 74. Simplified Chinese · in-progress
Adds Simplified Chinese (`zh`, hreflang `zh-Hans`) on the Korean path, with no SQL function change: a `('zh', 'simple')` row reuses spec 0050's CJK contains search, with no Traditional to Simplified folding. Detection never picks `zh` from a Traditional tag (`zh-TW`, `zh-HK`, `zh-MO`, `zh-Hant`), through a shared `localeForLanguageTag` helper. `normalizeChineseTypography` sets mainland punctuation and spacing, and `normalizeChineseName` removes middle dots from names; drinks with no established Chinese name keep their English name. A curated Traditional character list and a banned terms list back a strings scan and catalog SQL checks. Noto Sans SC and Noto Serif SC 600 on `/zh` only. No human review: an Opus second pass against a checklist in verify.md gates launch.
**Done when:** `/zh` pages and the mobile app read in Simplified Chinese (untranslated content falls back to English), Chinese search finds drinks and ingredients, and Simplified Chinese is launched in the switcher, detection, sitemap, and hreflang.
- [x] Design it (spec): `/architect simplified chinese locale`
- [ ] Build it: `/develop simplified chinese locale`
  - [ ] Thin thread, unlaunched: the `zh` row, `locale.ts` entries, the Traditional aware detection helper on web and mobile, `chineseScript.ts`, both Chinese normalizers with the kept English name step and the edge function copies with the hand copies test, the `zh` font entry and widened postbuild matcher, `:lang(zh-Hans)` CSS, the `zh` strings scans, mobile registration, one recipe translated, and the English set phone checks, satisfies AC-4 to AC-7, AC-9 to AC-12, AC-17 to AC-19, AC-21, AC-22
  - [x] Content: the AI terms pass, full catalog backfill with the Traditional, kana, Hangul, banned term, dot, name, lime, and lemon checks, the live `zh` searches, the `--locale zh` notes proposal, and the Chinese UI strings, satisfies AC-1 to AC-3, AC-13 to AC-16 (2026-11-13: terms pass, catalog backfilled with every scan at zero, live `zh` searches pass, notes proposed, UI strings in f279800, AC-16 admin save passes)
  - [ ] AI second pass (Opus, the verify.md checklist) over strings, every recipe and ingredient name, a catalog sample, drink ideas, and every note, then the notes apply, satisfies AC-1, AC-15, AC-17, AC-20, AC-21 (2026-11-13: every review input done and recorded, notes applied to 473 `zh` rows, 360 px web findings fixed in 805d382 or accepted; still owed: one live idea to confirm the version 24 no pronoun rule after the limit reset, and the phone checks)
  - [ ] Launch (after the AI pass is recorded): `zh` in `LAUNCHED_LOCALES` and `CATALOG_TRANSLATION_LOCALES` in one commit with the launch tests, a mobile build, the production sitemap, hreflang, and detection check, and the store listings, satisfies AC-8, AC-23, AC-24 (launch commit 9f18bee 2026-11-13, checked on a local production build; the mobile build, production check, and store listings are still owed)
- [ ] Verify it: `/check verify simplified chinese locale`
- [ ] Test it: `/test simplified chinese locale`
Build progress (2026-11-13): UI strings, catalog, and notes are reviewed and live, unlaunched. Two Opus recipe reviews (all 475 names, two 30 recipe samples) and a full catalog scan drove pipeline fixes (no quote truncation, units kept, a reply check before upsert) and a 71 name glossary; every catalog scan returns zero. 1,419 note lines reviewed (611 findings fixed) and applied to 473 `zh` rows; other locales unchanged by hash. SQL structure query and security advisor pass. Edge Function deployed (version 21); three drink idea batches reviewed; Chinese conventions met (AC-17, AC-20), the shared name and garnish issue accepted and tracked separately. No pronoun step rule deployed (version 24); one live idea to confirm it. 360 px and 1280 px web check (2026-11-13): fonts and font isolation pass; the button and chip findings fixed in 805d382 (Chinese only), the card overflow and between character breaks accepted. AC-16 admin save passes (only the `zh` row changed, restored after). Launched in code in 9f18bee; detection, sitemap, and hreflang pass on a local production build. Still owed before merge: the live idea check (daily limits reset 2026-11-15 00:00 UTC), the phone checks, a mobile build, the production check after deploy, and the store listings. Evidence: [verify.md](../specs/0052-simplified-chinese-locale/verify.md).
Spec [0052](../specs/0052-simplified-chinese-locale/index.md) · code in `supabase/migrations`, `packages/shared`, `packages/import-job`, `supabase/functions/generate-drink-idea`, `apps/web`, `apps/mobile`

### 75. Arabic · needs a decision
Adds Arabic (`ar`), the first right to left locale. Web needs `dir="rtl"` and logical CSS properties; mobile needs `I18nManager` RTL with its app restart, plus mirrored icons and layouts. Built in `arabic` search config.
**Done when:** `/ar` pages and the mobile app read in Arabic with mirrored layouts and no broken left to right assumptions on key screens (untranslated content falls back to English), Arabic search works, and Arabic is launched in the switcher, detection, sitemap, and hreflang.
- [ ] Design it (spec): `/architect arabic locale`

### 76. European Portuguese · needs a decision
A separate `pt-PT` locale beside today's Brazilian `pt`, which needs region aware detection and a decision on URL codes and fallback between the two (moved from Deferred, from spec 0045, feature 54).
**Done when:** Portugal visitors land on European Portuguese, Brazilian visitors still land on `pt`, each falls back to the other before English where a translation is missing, and both are listed distinctly in the switcher and hreflang.
- [ ] Design it (spec): `/architect european portuguese locale`

### 77. Accent insensitive search · needs a decision
Search ignores accents only for French translated recipe names (spec 0046). Ingredient search, the trigram tier, English base names, and Spanish and Portuguese stay accent sensitive, so "peche" may miss "pêche" and "limon" may miss "limón" (from spec 0046, feature 69). Spec 0050 added a CJK only contains tier on translated names with an immutable `search_fold` helper; a trigram tier on translated names here should reuse or extend `search_fold` rather than add a second normalizer.
**Done when:** recipe and ingredient search match with or without accents in every locale, with a before and after snapshot showing no other result changes, and trigram search stays fast.
Nov 28 review (I-03): with nine locales this now affects most non English users. Suggested direction: extend `search_fold` with `unaccent` for Latin scripts, use it in recipe and ingredient search including the trigram tier, and index the folded names.
- [ ] Design it (spec): `/architect accent insensitive search`

### 78. Korean initial consonant search · needs a decision
Korean users often search by initial consonants only (ㅁㄱㄹㅌ for 마가리타), and a query ending in a half typed consonant (진ㅌ) finds nothing new today. Needs a stored decomposed name (or an immutable helper with an index) and a SQL step gated by a script test, never a locale test, so the 0045 no locale in SQL rule holds (from spec 0051, feature 73).
**Done when:** on `/ko`, a query of only initial consonants finds recipes and ingredients whose names start with or contain those consonants, a trailing loose consonant no longer blocks a match, and a before and after snapshot shows no change for any query without a loose jamo.
- [ ] Design it (spec): `/architect korean initial consonant search`

### 79. Traditional to Simplified search folding · needs a decision
On `/zh`, a query typed in Traditional characters (瑪格麗特) finds only names that share those exact characters. Needs a character map in or beside `search_fold`, gated by script, never by locale, with care for pairs where several Traditional characters share one Simplified form (from spec 0052, feature 74).
**Done when:** a Traditional spelling of a drink or ingredient name finds the same rows as its Simplified spelling, and a before and after snapshot shows no change for any query without a Traditional character in every locale.
- [ ] Design it (spec): `/architect traditional to simplified search folding`

### 80. Traditional Chinese · needs a decision
A separate Traditional Chinese locale beside `zh`. It would be the first hyphenated code (`zh-hant`), would claim the language tags that `isTraditionalChineseTag` skips today (`zh-TW`, `zh-HK`, `zh-MO`, `zh-Hant`), and needs its own fonts under `:lang(zh-Hant)`, its own terms (Taiwan wording), and a decision on fallback between the two Chinese locales (from spec 0052, feature 74).
**Done when:** Traditional Chinese visitors land on Traditional pages, Simplified visitors still land on `/zh`, and both are listed distinctly in the switcher and hreflang.
- [ ] Design it (spec): `/architect traditional chinese locale`

## Slice 40: Features from the Nov 2026 review

New feature ideas from the Nov 28 review (N-01 to N-22). Each reuses something already built (pantry matching, the shopping list, the batch calculator, substitutes, flavor tags, ratings, the web manifest, per recipe glass data). Recommended to start each with `/architect`, after the hardening phase above. 93 to 98 are the review's strongest picks; 99 to 114 are grouped by who they serve.

### 93. Buy one bottle, unlock more drinks · in-progress
On the pantry page, rank missing ingredients by how many recipes each would complete ("Add Campari to make 7 more drinks"), with one tap add to the shopping list. Builds on `pantryMatching.ts`'s `missingIngredientIds`; respects mocktails only mode (N-01).
**Done when:** the pantry page lists the missing ingredients that each complete at least one recipe, ranked by count, and adding one puts it on the shopping list.
- [x] Design it (spec): [0070](../specs/0070-one-bottle-unlocks-drinks/index.md)
- [x] Build it: `/develop buy one bottle unlock more drinks`
  - [x] The thin thread: `rank_unlock_ingredients` migration (you run it in the SQL editor, then regenerate types), shared `unlockIngredients.ts` wrapper with tests, web hook and a bare pantry section, satisfies AC-1, AC-2, AC-3, AC-4, AC-8, AC-12
  - [x] Web actions and states: Add to shopping list, I have it via `buyShoppingListItem` with the Unlocked N drinks line, invalidation in the pantry and shopping list hooks, expand with 3 linked drinks, Show more, loading and error states, strings in every web locale, satisfies AC-3, AC-5, AC-6, AC-7, AC-9, AC-10, AC-12
  - [x] Analytics: both event builders in `analytics.ts` and the web call sites, satisfies AC-11
  - [x] Mobile: the same section as the pantry list footer, with actions, states, analytics, invalidation, and `en`/`es` strings, satisfies AC-1 to AC-12
- [ ] Verify it: `/check verify buy one bottle unlock more drinks`
- [ ] Test it: `/test buy one bottle unlock more drinks`
Spec [0070](../specs/0070-one-bottle-unlocks-drinks/index.md) · code in `supabase/migrations`, `packages/shared`, `apps/web/src/pantry`, `apps/mobile/src/pantry`, `apps/mobile/src/app/pantry.tsx`

### 94. Share and print a recipe · in-progress
A share button on the recipe page (Web Share API on phones, copy link on desktop, the native share sheet on mobile), a print stylesheet for a clean recipe card, and a generated Open Graph image per recipe so shared links show the drink (N-02).
**Done when:** a recipe can be shared from web and mobile, prints without nav or comments, and its shared link previews with the drink's image.
- [x] Design it (spec): [0071](../specs/0071-share-print-recipe/index.md)
- [x] Build it: `/develop share and print a recipe` (built 2026-11-30 on `feat/share-print-recipe`)
  - [x] Web share thread and states: shared `recipeShare.ts` helpers with tests, Share icon on the hero, share sheet or copy link, Link copied and manual copy states, strings in every web locale, satisfies AC-1, AC-2, AC-3, AC-4, AC-13 — `apps/web/src/recipes/recipe-share-actions.tsx`
  - [x] Print: Print icon, `print:hidden` hide list, small photo, light print colors, satisfies AC-6, AC-7, AC-13 — the light print colors are generated from the tokens into `theme.generated.css`; a computed batch prints, its controls don't
  - [x] Recipe preview card: `opengraph-image.tsx` per recipe with allowlisted photo fetch, WebP conversion, placeholder, English name for hi/ja/ko/zh, one day cache, recipe page `og:image` pointed at it, satisfies AC-8, AC-9, AC-10, AC-11, AC-14 — unit tested (`recipe-card-photo.test.ts`, `remote-image-patterns.test.ts`, `open-graph.test.ts`); rendered live on dev: en/ja/ru photo cards, the placeholder for a recipe with no photo, a bucket WebP, and 404 for an unknown id; the page `og:image` points at the card
  - [x] Analytics: `recipe_shared` and `recipe_printed` builders and web call sites, satisfies AC-12
  - [x] Mobile share: `EXPO_PUBLIC_SITE_URL` per EAS profile, share icon on the hero with the per OS payload, analytics, strings in every mobile locale, satisfies AC-5, AC-12, AC-13 — set to `https://cocktailist-five.vercel.app` in every profile; swap in the real domain when it changes
- [ ] Verify it: `/check verify share and print a recipe`
- [x] Test it: `/test share and print a recipe` — 31 new vitest tests: `apps/web/src/recipes/recipe-share-actions.test.ts` (first jsdom + Testing Library component test: sheet, copy, 3 second notice, manual field, dismiss, print, analytics calls; AC-1 to AC-4, AC-6, AC-12, AC-13), `recipe-card-photo.test.ts` extended (no redirects, 3 second timeout, declared and streamed 5 MB cap, content types; Key invariants, AC-9), `recipeShare.test.ts` edges, `{name}` placeholder checks in every web and mobile locale (AC-13). Root `vitest.config.ts` now resolves each app's `@/` alias. Mobile share button not covered (no React Native renderer)
Spec [0071](../specs/0071-share-print-recipe/index.md) · code in `packages/shared`, `apps/web/src/recipes`, `apps/web/src/app/[locale]/recipes/[slug]`, `apps/mobile/src/recipes`

### 95. Party planner · in-progress
Pick 1 to 5 drinks and a guest count, then get one combined batch sheet and a single merged shopping list with alcohol rounded to 750 ml bottles, saved per user, guests included (N-03, builds on features 25, 33, 57).
**Done when:** a user can plan a party, see the merged batch sheet, and send the merged list to the shopping list.
- [x] Design it (spec): [0072](../specs/0072-party-planner/index.md)
- [x] Build it: `/develop party planner`
  - [x] Schema and shared maths: `party_plans`, `party_plan_drinks`, shopping list quantity columns, `send_party_list`, the recreated `fetch_shopping_list_items`, RLS and limit triggers, `partyPlan.ts` split and merge with tests, satisfies AC-5, AC-8, AC-10, AC-15, AC-16
  - [x] Web thread: `/party` list and plan pages, autosave, in plan search, drink cards, merged list with ticks and pantry tags, send, shopping list quantities, recipe page "Add to party", edge states, print, satisfies AC-1 to AC-14, AC-17
  - [x] Mobile: shopping list header entry, plan stack screens, recipe chooser, shopping list quantities, satisfies AC-1 to AC-14
  - [x] Analytics, strings in all nine locales, and RLS and limit tests, satisfies AC-15, AC-16, AC-18, AC-19
- [ ] Verify it: `/check verify party planner`
- [ ] Test it: `/test party planner`
Spec [0072](../specs/0072-party-planner/index.md) · code in `supabase/migrations`, `packages/shared`, `apps/web/src/party`, `apps/mobile/src/party`, `apps/web/src/shopping-list`, `apps/mobile/src/shopping-list`

### 96. Named collections · in-progress
Lists beyond one favorites list ("Summer", "Tiki night", "To try"), with an option to share a list by link. Favorites stays its own table, shown pinned first on a new Saved screen (N-04, builds on feature 15).
**Done when:** a user can create, rename, and delete collections, add recipes to them, and share one by link that others can read.
- [x] Design it (spec): [0073](../specs/0073-named-collections/index.md)
- [x] Build it: `/develop named collections`
  - [x] Thread: one migration (tables, grants, RLS, limit and touch triggers, all functions, token helper) with rollback and checks, `collections.ts` in shared, web Saved and collection pages, satisfies AC-1, AC-2, AC-3, AC-5, AC-11, AC-12, AC-13
  - [x] Web save and share: Save to collection chooser, mocktails filtering, share switch with reset and guest prompt, satisfies AC-4, AC-6, AC-7
  - [x] Web shared page: `/c/[token]` with metadata, 404, Save a copy and Manage, satisfies AC-8, AC-9, AC-10
  - [x] Mobile Saved screens, chooser, and sharing, plus analytics, strings in every locale, and the integration checks, satisfies AC-1 to AC-7, AC-11 to AC-15
- [ ] Verify it: `/check verify named collections`
- [ ] Test it: `/test named collections`
Spec [0073](../specs/0073-named-collections/index.md) · code in `supabase/migrations`, `packages/shared`, `apps/web/src/collections`, `apps/mobile/src/collections`, `apps/mobile/src/app/(tabs)/saved.tsx`, `apps/mobile/src/app/saved`, `apps/web/src/app/[locale]/saved`, `apps/web/src/app/[locale]/c`

### 97. Drink strength estimate · in-progress
An approximate ABV and standard drinks per serving on the recipe page, from ingredient ABV and volume after dilution, clearly labeled as an estimate. Fits the age gate and mocktails mode posture. Needs feature 84 first so wine and beer count (N-05).
**Done when:** recipe pages show a labeled strength estimate from reviewed ingredient ABV data, and alcohol free recipes show none.
- [x] Design it (spec): [0078](../specs/0078-drink-strength-estimate/index.md)
- [x] Build it: `/develop drink strength estimate`
  - [x] Thread: one migration (abv, volume_role, strength_reviewed_at, `fetch_recipe_detail` with both per line, apply and admin RPCs, Negroni tracer values), shared `strength.ts` with tests, web header line on the Negroni, satisfies AC-1 to AC-4, AC-7, AC-9
  - [x] Web and mobile: every state, ranges, info panel, mocktail and community hiding, print, mobile parity, satisfies AC-1, AC-4 to AC-6, AC-8
  - [x] Reviewed seed: propose and apply scripts with validation, your review of the proposal file, apply, coverage check returning zeros, satisfies AC-9, AC-10, AC-14
  - [x] Admin and finish: Strength field on the admin ingredient list, analytics, strings in every locale, accessibility, satisfies AC-11 to AC-13
- [ ] Verify it: `/check verify drink strength estimate`
- [ ] Test it: `/test drink strength estimate`
Spec [0078](../specs/0078-drink-strength-estimate/index.md) · code in `supabase/migrations`, `supabase/tests`, `packages/shared/src`, `packages/shared/scripts`, `apps/web/src/recipes`, `apps/web/src/admin`, `apps/mobile/src/recipes`

### 98. Make it a mocktail · in-progress
On an alcoholic recipe, show a non alcoholic version that swaps each spirit and liqueur for a non alcoholic substitute where one exists, and says plainly when there's no good swap. Builds on `pickSubstitutes` with `alcoholFree: true`, more non alcoholic swap seed data, and the Quick Build banner pattern (N-06, features 65, 67).
**Done when:** an alcoholic recipe offers a mocktail version where good swaps exist, and states which lines have no swap.
- [x] Design it (spec): [0076](../specs/0076-make-it-mocktail/index.md)
- [x] Build it: `/develop make it a mocktail`
  - [x] Data and thread: classify the null category ingredients, migration (12 non alcoholic ingredients, rank 1 to 8, review reset, `fetch_recipe_detail` with `na_swaps`, hand written Negroni swaps, SQL check), shared `mocktailVersion.ts` with tests, satisfies AC-1, AC-3 to AC-9, AC-13, AC-14
  - [x] Web: `MocktailProvider`, switch and `?mocktail=1` with redirects, swapped lines, labels, header, instructions note, alternatives, line actions, batch, allergens, print, share, satisfies AC-1 to AC-12
  - [x] Mobile parity on the recipe screen with the route param, satisfies AC-1 to AC-11
  - [x] Seed and finish: propose and apply scripts for 5 bar plus 3 non alcoholic swaps, your review, translations, analytics, strings in every locale, accessibility, mocktails only mode check, satisfies AC-12, AC-13, AC-15 to AC-17
- [ ] Verify it: `/check verify make it a mocktail`
- [ ] Test it: `/test make it a mocktail`
Spec [0076](../specs/0076-make-it-mocktail/index.md) · code in `supabase/migrations`, `packages/shared`, `packages/shared/scripts`, `apps/web/src/recipes`, `apps/web/src/app/[locale]/recipes/[slug]`, `apps/mobile/src/recipes`, `apps/mobile/src/app/recipe/[id]`

**For home bartenders (99 to 106)**

### 99. Home bar starter kit · in-progress
"Which 6 bottles unlock the most drinks?" A greedy set cover over the catalog, optionally seeded with the user's pantry and a budget tier, showing the drink count after each bottle. A pure function beside `pantryMatching.ts` (N-07).
**Done when:** a user gets an ordered bottle list with the running drink count, and it changes when their pantry does.
- [x] Design it (spec): [0077](../specs/0077-home-bar-starter-kit/index.md)
- [x] Build it: `/develop home bar starter kit`
  - [x] Thread: `starter_kit_catalog` migration with rollback and checks, shared `starterKit.ts` (catalog fetch, `buildStarterKit`, `parseStarterKitSize`) with tests, web `/starter-kit` page with baseline and bar kit rows from the real pantry, satisfies AC-2, AC-4 to AC-7, AC-10
  - [x] Web thicken: size control and `?size`, previews, per row and Add all shopping list actions, every state, the mocktail kit, pantry and empty state links, `noindex`, satisfies AC-1, AC-3, AC-8, AC-9, AC-11 to AC-13, AC-16
  - [x] Mobile parity: hidden `starter-kit` screen with the `size` route param, every state and action, pantry links, satisfies AC-1 to AC-13
  - [x] Finish: analytics, strings in every locale, accessibility on both apps, satisfies AC-14, AC-15, AC-17
- [ ] Verify it: `/check verify home bar starter kit`
- [ ] Test it: `/test home bar starter kit`
Spec [0077](../specs/0077-home-bar-starter-kit/index.md) · code in `supabase/migrations`, `packages/shared`, `apps/web/src/starter-kit`, `apps/web/src/app/[locale]/starter-kit`, `apps/mobile/src/starter-kit`, `apps/mobile/src/app/starter-kit.tsx`

### 100. Snap your bottles · in-progress
Photograph a shelf, Haiku identifies the bottles and proposes pantry entries for the user to confirm, never adding without confirmation. Reuses the screening function's image pipeline and the AI quota from spec 0034 (features 40, 63) so it can't be abused (N-08).
**Done when:** a shelf photo yields proposed pantry entries the user confirms or rejects, and each call counts against the AI quota.
- [x] Design it (spec): [0074](../specs/0074-snap-your-bottles/index.md)
- [x] Build it: `/develop snap your bottles`
  - [x] Thread: shared quota constants in `_shared/ai-quota.ts`, the `scan-shelf` function with matching and tests, `shelfScan.ts` and `addPantryItems` in shared, web pantry button and basic review, satisfies AC-1 (web), AC-2, AC-3, AC-6, AC-7, AC-8, AC-11, AC-12, AC-13
  - [x] Web review states: not sure, in your pantry, unmatched with search mapping, mocktails note, empty tips, limit copy, guest prompt, satisfies AC-2 to AC-5, AC-9, AC-10
  - [x] Mobile: camera or library, `pantry-scan` review screen with every state, general camera permission text (needs a native build), satisfies AC-1 to AC-10
  - [x] Finish: analytics, strings in every locale, accessibility, privacy policy line, integration checks (guest refusal run live; the signed in bad image and quota count checks are left in `verify.md`), satisfies AC-14, AC-15
- [ ] Verify it: `/check verify snap your bottles`
- [ ] Test it: `/test snap your bottles`
Spec [0074](../specs/0074-snap-your-bottles/index.md) · code in `supabase/functions/scan-shelf`, `supabase/functions/_shared`, `packages/shared`, `apps/web/src/pantry`, `apps/mobile/src/pantry`, `apps/mobile/src/app/pantry-scan.tsx`, `apps/web/src/app/[locale]/privacy`

### 101. Personal recipe notes and made it log · in-progress
Private notes per recipe ("less syrup next time") and a dated log of drinks made, owner only RLS, separate from public comments. Can feed recommendations later (N-09).
**Done when:** a signed in user can add a private note and log a drink on any recipe, and no one else can read either.
- [x] Design it (spec): [0079](../specs/0079-recipe-notes-made-it-log/index.md)
- [ ] Build it: `/develop personal recipe notes and made it log` (built 2026-12-02 on `feat/recipe-notes-made-it-log`; both migrations applied to `BartendingAppWeb` and checked live 2026-12-03 (tables, RLS, grants, trigger, functions), types regenerated, advisor shows nothing new, `recipe_journal_check.sql` all 32 PASS on 2026-12-03; mobile waits on a dev client rebuild and an EAS build for the date picker)
  - [x] Thread and web panel: tables, RLS, column grants, limit trigger, `fetch_recipe_journal`, shared `recipeJournal.ts`, web panel with note, one tap log, latest 3, edit, Remove with Undo, satisfies AC-1 to AC-6, AC-10, AC-11
  - [x] Web history: `fetch_made_it_summary` and `fetch_made_it_entries`, `/saved/made-it` page, pinned Saved row, mocktail and visibility hiding, satisfies AC-7 to AC-9
  - [ ] Mobile: date picker dependency and new build, panel, `saved/made-it` screen, Saved row, satisfies AC-1 to AC-9 on mobile
  - [x] Finish: analytics events, strings in every locale, accessibility, `recipe_journal_check.sql`, helper unit tests, satisfies AC-10 to AC-13
- [ ] Verify it: `/check verify personal recipe notes and made it log`
- [ ] Test it: `/test personal recipe notes and made it log`
Spec [0079](../specs/0079-recipe-notes-made-it-log/index.md) · code in `supabase/migrations`, `supabase/tests/recipe_journal_check.sql`, `packages/shared/src/recipeJournal.ts`, `apps/web/src/recipe-journal`, `apps/web/src/app/[locale]/saved/made-it`, `apps/web/src/collections`, `apps/mobile/src/recipe-journal`, `apps/mobile/src/app/saved/made-it.tsx`, `apps/mobile/src/collections`

### 102. Save my version of a recipe · in-progress
Fork a catalog recipe into a private copy with adjusted amounts, keeping the original's id for credit, with an option to submit the variant through the submissions flow (N-10, features 32, 68).
**Done when:** a user can save, edit, and open their version beside the original, and optionally submit it for review.
- [x] Design it (spec): [0083](../specs/0083-save-my-recipe-version/index.md)
- [x] Build it: `/develop save my version of a recipe`
  - [x] Thread and web versions: both tables, RLS, the checked save function, fingerprint, reads, shared `recipeVersions.ts`, web editor, switcher with `?version`, diff marks, tools on versions, edit, delete, stale guard, original changed notice, satisfies AC-1 to AC-8, AC-14, AC-18, AC-19, AC-21
  - [x] Web My versions and entry points: Saved row, versions list, standalone view, mocktails only filtering, "Save as my version" from the mocktail switch and the Quick Build banner, satisfies AC-9 to AC-13
  - [x] Submission link and riff credit: submission and recipe columns, changed 0064 functions, Submit with prefill, status and Submit again, "A riff on X", `isBasedOn`, admin "Based on", satisfies AC-15 to AC-17
  - [x] Mobile: every screen and entry point above, satisfies AC-1 to AC-18 on mobile
  - [x] Finish: analytics events, strings in every locale, accessibility, `recipe_versions_check.sql`, unit tests, satisfies AC-19 to AC-23
- [ ] Verify it: `/check verify save my version of a recipe`
- [ ] Test it: `/test save my version of a recipe`
Spec [0083](../specs/0083-save-my-recipe-version/index.md) · code in `supabase/migrations`, `supabase/tests/recipe_versions_check.sql`, `packages/shared/src/recipeVersions.ts`, `packages/shared/src/submissions`, `apps/web/src/recipe-versions`, `apps/web/src/app/[locale]/saved/versions`, `apps/mobile/src/recipe-versions`, `apps/mobile/src/app/saved/versions`

### 103. Guided make it mode · in-progress
Step by step instructions in large type, ingredient checkboxes, a shake and stir timer, and keep screen awake, offered from any recipe page as a home version of Quick Build (N-11, feature 26).
**Done when:** any recipe opens a guided mode on web and mobile with steps, checkboxes, a timer, and the screen kept awake.
- [x] Design it (spec): [0103](../specs/0103-guided-make-it-mode/index.md)
- [ ] Build it: `/develop guided make it mode`
  - [x] Thread on web: `straining` mapped into `RecipeDetail`, shared `guidedMode.ts` (step split, composed fallback, checklist), the `/recipes/[slug]/make` route, the entry button, checklist, one step per screen, finish with Log it, every state, satisfies AC-1, AC-3 to AC-6, AC-13, AC-15
  - [x] Web timer, keep awake, keys, resume, versions, and mocktails: keyword tables for 9 locales, timer placement and length, Wake Lock, `sessionStorage` resume with fingerprint, "Continue making", `version` and `mocktail` with `picks`, satisfies AC-1, AC-7 to AC-12, AC-14
  - [x] Mobile parity and submissions: the `recipe/[id]/make` screen with swipe, `expo-keep-awake`, `Vibration`, `AsyncStorage` resume; "Make it" from My recipes on both apps, satisfies AC-1 to AC-15 on mobile, AC-2
  - [x] Finish: analytics events and the `guided_mode` log source, strings in every locale, accessibility, access checks, satisfies AC-14, AC-15, AC-17, AC-18
  - [ ] Glossary terms in steps, waits on spec 0084 (feature 108); can stay open when the feature closes, satisfies AC-16
- [ ] Verify it: `/check verify guided make it mode`
- [ ] Test it: `/test guided make it mode`
Spec [0103](../specs/0103-guided-make-it-mode/index.md) · code in `packages/shared/src/guidedMode.ts`, `packages/shared/src/guidedKeywords.ts`, `packages/shared/src/guidedLoad.ts`, `apps/web/src/components/use-screen-wake-lock.ts`, `apps/web/src/guided-mode/`, `apps/web/src/app/[locale]/recipes/[slug]/make/`, `apps/web/src/app/[locale]/my-recipes/[id]/make/`, `apps/mobile/src/guided-mode/`, `apps/mobile/src/app/recipe/[id]/make.tsx`, `apps/mobile/src/app/my-recipes/[id]/make.tsx`

### 104. Filter by glassware and tools · in-progress
Users mark what they own (shaker, mixing glass, coupe, highball); search and drink ideas then hide drinks they can't make properly, or show "needs a shaker." Normalize the catalog's free text glass names first ("Highball glass" vs "Highball Glass") (N-12).
**Done when:** glass names are normalized, and a user's owned tools filter or label results in search and drink ideas.
- [x] Design it (spec): [0075](../specs/0075-filter-glassware-tools/index.md)
- [x] Build it: `/develop filter by glassware and tools`
  - [x] Thread and web search: glass backfill, `glass_family_of` and `required_tool_of`, `user_gear` with RLS, `search_recipes` with `use_gear`, shared `gear.ts`, web My gear tools, tool chip, toggle, gear empty state, cache keys, debounced saves, satisfies AC-1 to AC-3, AC-5 to AC-8, AC-11 to AC-14, AC-18
  - [x] Web drink ideas and glass families: `match_recipes_to_pantry` with `use_gear`, labels on drink ideas, family checkboxes, "none" choices, glass notes, satisfies AC-4 to AC-7, AC-9, AC-11
  - [x] AI drink ideas: owned tools in the prompt, `method` in the output, `tool_mismatch` check and retry hint, satisfies AC-10
  - [x] Mobile: My gear on Pantry, chips, notes, toggle, and empty state on search and drink ideas, satisfies AC-4 to AC-9, AC-11, AC-13, AC-18
  - [x] Finish: PostHog events, strings in every locale, accessibility, mocktails mode check, satisfies AC-15 to AC-17 (the spec 0058 axe run is owed: that suite is not built yet, feature 61)
- [ ] Verify it: `/check verify filter by glassware and tools`
- [ ] Test it: `/test filter by glassware and tools`
Spec [0075](../specs/0075-filter-glassware-tools/index.md) · code in `supabase/migrations`, `supabase/functions/generate-drink-idea`, `packages/shared/src/gear.ts`, `apps/web/src/pantry`, `apps/web/src/recipes`, `apps/web/src/drink-ideas`, `apps/mobile/src/pantry`, `apps/mobile/src/recipes`, `apps/mobile/src/drink-ideas`

### 105. Homemade syrup tracker · in-progress
When a user adds simple syrup, grenadine, or orgeat to the pantry, record the date made and remind them when it's past a safe window. Follows up the Learn article that once claimed syrup keeps indefinitely (N-13, feature 39).
**Done when:** a homemade syrup in the pantry shows its age and a clear past safe window reminder.
- [x] Design it (spec): [0082](../specs/0082-homemade-syrup-tracker/index.md)
- [x] Build it: `/develop homemade syrup tracker`
  - [x] Thin thread on web: migration (`syrup_kind`, `homemade_batches`, extended `fetch_pantry_items`), shared age math and writes, Simple Syrup row link, editor, and age display, plus the SQL checks, satisfies AC-1 to AC-4, AC-9 to AC-11, AC-18
  - [x] Web banner, fresh batch, remove, edit, and untrack, satisfies AC-5 to AC-8
  - [x] Mobile: the same row, editor, banner, and actions, satisfies AC-1 to AC-8
  - [x] Sourced windows, reviewed seed (stops for your review), and the admin syrup kind control, satisfies AC-12 to AC-14
  - [x] Finish: PostHog events, strings in every locale, accessibility, mocktails only mode check, satisfies AC-15 to AC-17
- [ ] Verify it: `/check verify homemade syrup tracker`
- [ ] Test it: `/test homemade syrup tracker`
Spec [0082](../specs/0082-homemade-syrup-tracker/index.md) · code in `supabase/migrations`, `packages/shared/src/homemadeSyrup.ts`, `packages/shared/src/pantry.ts`, `apps/web/src/pantry`, `apps/web/src/admin`, `apps/mobile/src/pantry`, `apps/mobile/src/app/pantry.tsx`

### 106. Taste based discovery · in-progress
A short taste quiz (sweet, sour, bitter, strong, fruity) stored as preferences, used to rank search, recommendations, and drink ideas with the existing `TASTE_TAGS`, plus "more like this" on recipe pages (N-14, feature 10).
**Done when:** quiz answers change result ranking in search, recommendations, and drink ideas, and recipe pages show similar drinks.
- [x] Design it (spec): [0081](../specs/0081-taste-based-discovery/index.md)
- [x] Build it: `/develop taste based discovery`
  - [x] Thin thread on web: profile table, `taste_scores`, search "For you" sort and default, quiz page with first save, autosave, reset, homepage card, satisfies AC-1 to AC-8, AC-10, AC-11
  - [x] Catalog and ranking: reviewed synonym map seed, `recommend_recipes` and `match_recipes_to_pantry` taste terms, no profile parity check, satisfies AC-12, AC-13, AC-15, AC-16, AC-19, AC-21
  - [x] Similar drinks, AI prompt line, and admin axis picker on web, satisfies AC-14, AC-17, AC-18, AC-20
  - [x] Mobile: taste profile screen, card, For you sort, Similar drinks, invalidations, satisfies AC-1 to AC-8, AC-10, AC-11, AC-17, AC-21
  - [x] Finish: mocktails only handling, analytics, strings in every locale, accessibility, parity check, satisfies AC-2, AC-9, AC-22, AC-23
- [ ] Verify it: `/check verify taste based discovery`
- [ ] Test it: `/test taste based discovery`
Spec [0081](../specs/0081-taste-based-discovery/index.md) · code in `apps/web/src/taste-profile/`, `apps/mobile/src/taste-profile/`, `packages/shared/src/tasteProfile.ts`, `packages/shared/src/tasteAnalytics.ts`, `supabase/migrations/20261204120000_taste_profile.sql`, `supabase/migrations/20261204130000_taste_axis_synonyms.sql`, `supabase/migrations/20261204140000_taste_recommendations_pantry.sql`, `supabase/migrations/20261204150000_similar_recipes.sql`, `supabase/migrations/20261204160000_admin_taste_axis.sql`

**For everyone (107 to 111)**

### 107. Drink of the day and seasonal picks · in-progress
A daily featured drink and seasonal or holiday collections (summer spritzes, winter warm drinks, holiday punches) chosen by tag and date, giving returning users something new and search engines fresh pages (N-15, feature 17).
**Done when:** the homepage shows a drink that changes daily and the seasonal collection that fits the date.
- [x] Design it (spec): `/architect drink of the day and seasonal picks`
- [x] Build it: `/develop drink of the day and seasonal picks`
  - [x] Thin thread: `drink_of_the_day` function, shared date helper, and the daily card under the hero on web and mobile, satisfies AC-1, AC-2, AC-3, AC-4, AC-15
  - [x] Collections schema and seed (four tables, RLS, 17 collections, all 9 locales reviewed before the migration runs), satisfies AC-7, AC-8, AC-13, AC-17
  - [x] Seasonal homepage row on both apps (`active_seasonal_collection`), satisfies AC-5, AC-6, AC-14, AC-15
  - [x] Web `/seasonal` index and collection pages, sitemap, plus the mobile collection screen, satisfies AC-9, AC-10, AC-11, AC-12, AC-14, AC-18
  - [x] Analytics events and the cross platform, mocktails mode parity check, satisfies AC-2, AC-14, AC-16, AC-18 (parity confirmed in code and on the live database; side by side device pass left to `/check verify`)
- [ ] Verify it: `/check verify drink of the day and seasonal picks`
- [ ] Test it: `/test drink of the day and seasonal picks`
Spec [0080](../specs/0080-drink-day-seasonal-picks/index.md) · code in `packages/shared/src/seasonal.ts`, `apps/web/src/{homepage,app/[locale]/seasonal}`, `apps/mobile/src/{homepage,app/seasonal}`, `supabase/migrations/`

### 108. Technique glossary links · in-progress
Auto link terms in instructions (muddle, dry shake, double strain, express) to short Learn entries or tooltips, with a term list per locale (N-16, feature 28).
**Done when:** known technique terms in recipe instructions link to an explanation in every locale that has a term list.
- [x] Design it (spec): [0084](../specs/0084-technique-glossary-links/index.md)
- [x] Build it: `/develop technique glossary links`
  - [x] Thin thread on web: glossary tables, RLS, `fetch_glossary`, `instructions_locale`, a one term tracer seed, shared `glossary.ts` (fold and matcher), and the recipe page popover, satisfies AC-1 to AC-5, AC-8, AC-10 to AC-12. Migration `20261205150000_technique_glossary` applied and checked live 2026-12-05 (RLS on, guest insert refused, `fetch_glossary` filters, `instructions_locale` returns the page locale or `en`); web term is a span acting as a button (AC-15 wrapping, spec update owed); glossary failures log with `console.error` until Sentry (feature 20) lands
  - [x] Mobile recipe screen: cached and persisted glossary query, term spans, and the bottom sheet, satisfies AC-1, AC-2, AC-4, AC-9 to AC-11. `useGlossary` (24 hour stale and gc, `glossary` persisted prefix, buster `bartender-mode-v3`), `GlossaryText` and `GlossarySheet` in `apps/mobile/src/glossary`; a selected version stays plain; glossary strings added to all 9 mobile locales. Typecheck and lint pass; not yet run on a device. Android draws a solid underline (no dotted style there), and screen reader focus returns to the instructions paragraph, since a nested span can't take focus on Android
  - [x] Learn articles on both apps plus Read more with the mocktails only rule, satisfies AC-6, AC-7. Shared `withoutGlossaryArticle` (self link rule) and `glossaryReadMoreArticle` (published plus mocktails only rule); web `remarkGlossary` in `apps/web/src/glossary` rewrites paragraph and list item text into `glossary-term` elements, `LearnArticleBody` takes an optional `glossary` (the admin preview passes none), and `GlossaryGroup` keeps one popover open per article; mobile `markdownItGlossary` core rule plus `LearnArticleMarkdown` in `apps/mobile/src/learn` with the shared `GlossarySheet`; Read more on both popover and sheet. Typecheck, lint, tests (render test through react-markdown), and the web production build pass; the Learn page stays cached (60 second window). No published article mentions a seeded term yet and the tracer term has no article, so Learn links and Read more can only be seen once the content seed (task 4) lands. Mobile not yet run on a device; on screen reader close, focus goes to the term span when it has a native view and otherwise stays where the OS puts it
  - [x] Content: candidate scan, reviewed term list, Haiku drafts for 9 locales, reviewed seed and match report (stops for your review twice), satisfies AC-5, AC-13. Scripts `propose-glossary-candidates`, `draft-glossary-terms`, `apply-glossary-terms` with pure checks in `packages/shared/src/glossarySeed.ts` (tested); 27 of 51 candidates approved, drafted with Haiku 5.5, two fold collisions (fr `zeste`, hi `हिलाएं`) and wrong meaning CJK forms removed before review. Migration `20261206024249_technique_glossary_seed` applied and checked live 2026-12-05: 27 terms (23 linkable), 243 translations, 379 forms, tracer replaced, `fetch_glossary` returns 16 to 23 terms per locale with 7 Read more in `en`. Update `20261206025337_technique_glossary_update` (apply script `--update` mode) applied and checked live 2026-12-05: generic or wrong forms removed (es `barra`, `coctelera`, `probeta`; pt `prepare`; ru `составьте`; hi build and express), ko shake 15 to 104 and ko strain 15 to 122 recipes, hi shake 51 to 72, ja and ko express and zh twist renamed; 374 forms. Left thin on purpose: fr strain (translations say only "versez dans") and hi stir (its verb also translates shake in 64 recipes)
  - [x] Finish: analytics events, strings in every locale, accessibility, `glossary_check.sql`, satisfies AC-12, AC-14, AC-15. Built 2026-12-05: shared `buildGlossaryTermOpenedEvent` and `buildGlossaryReadMoreClickedEvent` (tested) plus a shared `GlossarySurface` type, sent from the web popover (click, Enter, Space) and both mobile surfaces (recipe and Learn); all four glossary strings already in all 9 web and mobile locale files; `supabase/tests/glossary_check.sql` written (RLS, refusals, data rules, composite FK, unique forms, `fetch_glossary` filtering and published rule, `instructions_locale`). Typecheck, lint, and tests pass. `glossary_check.sql` run live 2026-12-05: all 39 checks PASS. Still owed: the AC-15 spec update (the web term is a span with `role="button"`, not a `<button>`, so a multi word term can wrap)
  - [x] Follow-up from narrowed AC-9 (2026-12-23): mobile comments in `use-glossary.ts` and `_layout.tsx` reworded to the narrowed AC-9; `shouldDehydrateQuery` now saves only a query holding data. Chosen over the spec's `status === "success"`, because with no `onlineManager` an offline refetch flips a query that still holds data to `error`, and the strict rule would drop saved Quick Build recipes (spec 0023 AC-6). Spec Follow-up line owes an `/architect` touch to match. Typecheck and lint pass
- [ ] Verify it: `/check verify technique glossary links`
- [ ] Test it: `/test technique glossary links`
Spec [0084](../specs/0084-technique-glossary-links/index.md) · code in `supabase/migrations`, `packages/shared/src/glossary.ts`, `apps/web/src/glossary`, `apps/web/src/recipes`, `apps/web/src/learn`, `apps/mobile/src/recipes`, `apps/mobile/src/learn`

### 109. Food pairing suggestions · in-progress
Two or three food pairings per recipe from its flavor tags, generated once by a reviewed script and stored like recipe notes (N-17, feature 52).
**Done when:** recipe pages show reviewed pairings, and recipes without any show nothing.
- [x] Design it (spec): [0085](../specs/0085-food-pairing-suggestions/index.md)
- [ ] Build it: `/develop food pairing suggestions`
  - [x] Thin thread: migration (three tables, RLS, both write RPCs, `fetch_recipe_detail` with `food_pairings`, three tracer foods), shared `foodPairings.ts`, and the section on web and mobile proven on one hand paired recipe, satisfies AC-1 to AC-4, AC-10, AC-12
  - [x] Food list pipeline: propose, your review, apply writes the reviewed seed migration replacing the tracer foods, satisfies AC-5, AC-6, AC-10
  - [x] Recipe picks pipeline: propose, your review, apply for every live recipe, satisfies AC-7, AC-8, AC-1
  - [x] Admin picker in the recipe form, plus `food_pairings_check.sql` and the strings check, satisfies AC-9 to AC-12
  - [ ] Daily auto pairing: `pairings_source` and `pairings_attempted_at` migration, the `auto-pair-recipes` Edge Function (dry run first), its 05:15 UTC cron, plus `--auto` and the admin hint, satisfies AC-13 to AC-16
- [ ] Verify it: `/check verify food pairing suggestions`
- [ ] Test it: `/test food pairing suggestions`
Spec [0085](../specs/0085-food-pairing-suggestions/index.md) · code in `supabase/migrations`, `packages/shared`, `apps/web`, `apps/mobile`

### 110. Offline web app · in-progress
The site has a web manifest but no service worker. Add one that caches favorites, the pantry, and recently viewed recipes, so the web app works behind a bar with bad signal, matching the mobile offline cache (N-18).
**Done when:** with the network off, a returning visitor can open their favorites, pantry, and recently viewed recipes on web.
- [x] Design it (spec): [0086](../specs/0086-offline-web-app/index.md)
- [x] Build it: `/develop offline web app`
  - [x] Tracer thread: hand written service worker, offline page with the recipe view, recipe seeding on view, proven against a closed tab, an offline click, and a redeploy, satisfies AC-1, AC-2, AC-5, AC-11, AC-17, AC-21
  - [x] Storage and ownership: IndexedDB persister (30 days, keep set pruning, owner stamp), favorites, pantry, gear, and profile persisted, cookieless page shells warmed, sign out clearing, satisfies AC-3, AC-4, AC-13 to AC-16, AC-20
  - [x] Offline page complete plus favorites prefetch and recipe photos, satisfies AC-6, AC-7, AC-8, AC-12, AC-13
  - [x] Offline banner, disabled edit controls with hook guards, kill switch stub worker, and error reporting, satisfies AC-9, AC-10, AC-18, AC-19
- [ ] Verify it: `/check verify offline web app`
- [ ] Test it: `/test offline web app`
Spec [0086](../specs/0086-offline-web-app/index.md) · code in `apps/web`

### 111. Weekly drink idea digest · needs a decision
An opt in weekly email or push listing new drinks the user can make from their pantry. Needs explicit consent, an unsubscribe, and feature 21's cron monitoring (N-19).
**Done when:** opted in users get a weekly digest, unsubscribing stops it, and a missed run is flagged.
- [ ] Design it (spec): `/architect weekly drink idea digest`

**For working bartenders (112 to 113)**

### 112. Pour cost and menu pricing · needs a decision
Bar owners enter bottle cost and size, and the app computes cost per drink and a suggested price at a target pour cost percentage. Owner only data scoped to the bar (N-20, feature 26).
**Done when:** a bar owner sees cost per drink and a suggested price for each menu drink, and no one outside the bar can read the costs.
- [ ] Design it (spec): `/architect pour cost and menu pricing`

### 113. Guest menu with QR code · needs a decision
Publish the bar's current menu as a public, read only page with a printable QR code, honoring 86'd items so guests never order something out of stock (N-21, feature 26).
**Done when:** scanning the QR code opens the bar's live menu, and 86'd drinks are hidden or marked.
- [ ] Design it (spec): `/architect guest menu with qr code`

**For the community (114)**

### 114. Community creator pages · in-progress
A public page per contributor listing their approved recipes, ratings, and comment count, with a privacy option to hide the page. Needs feature 86 first so display names are screened (N-22, feature 68).
**Done when:** each contributor with an approved recipe has a public page they can hide, showing only screened names.
- [x] Design it (spec): [0110](../specs/0110-community-creator-pages/index.md)
- [ ] Build it: `/develop community creator pages`
  - [x] Thin thread on web: `creator_pages` with its trigger and backfill, `screened_at` in the two spec 0068 functions, the status, visibility, and guest comment helpers, `get_creator_page`, `fetch_creator_recipes`, `fetch_recipe_detail` with `creator_public_id`, the SQL check script, shared `creatorPages.ts`, the web page, and the linked credit, satisfies AC-1 to AC-4, AC-8, AC-9, AC-11 to AC-13, AC-18, AC-19
  - [x] Owner controls on web: `get_my_creator_page`, `set_creator_page_hidden`, the account section, and the owner preview banner, satisfies AC-5 to AC-7, AC-18, AC-19
  - [x] Discovery on web: metadata, JSON-LD, sitemap via `list_live_creator_pages`, share card and share action, the mocktails client filter, and analytics, satisfies AC-10, AC-14, AC-15, AC-17
  - [x] Mobile: creator screen, pressable credit, account section, share, mocktails, analytics, as an EAS Update checked on the emulator, satisfies AC-1 to AC-7, AC-10, AC-15, AC-17, AC-18
  - [ ] App links: `/<locale>/creators/` claims, parser, `+native-intent.tsx`, the extended spec 0105 guard, amend spec 0105 AC-5, then a store build, satisfies AC-16
- [ ] Verify it: `/check verify community creator pages`
- [x] Test it: `/test community creator pages`
Spec [0110](../specs/0110-community-creator-pages/index.md) · code in `supabase/migrations`, `supabase/tests`, `packages/shared/src/creatorPages.ts`, `packages/shared/src/appLinks.ts`, `apps/web/src/creators/`, `apps/web/src/app/[locale]/creators/`, `apps/mobile/src/creators/`, `apps/mobile/src/app/creator/`

## Slice 41: Admin Learn article management

### 115. Admin Learn article management · in-progress
An Articles tab in the web admin area to list every Learn article (any status), edit one with a live Markdown preview, create one by hand or from a Haiku draft, archive published articles, and delete never published drafts. Writes go through admin RLS policies and server actions that refresh the cached Learn pages on save; the offline `generate-learn-article` script is retired in favor of an admin only `draft-learn-article` Edge Function. Settles that Learn content lives in the database (feature 64).
**Done when:** you can manage every Learn article from `/admin/articles` without touching the database, saved changes show on the public Learn pages on the next load, and a published article can never be hard deleted.
- [x] Design it (spec): [0069](../specs/0069-admin-learn-articles/index.md)
- [x] Build it: `/develop admin learn article management`
  - [x] Migration (checks, published_at trigger, admin RLS, index) and the thin edit thread: shared validator and fetch, `saveLearnArticle` server action with stale check and revalidation, server gated edit page, satisfies AC-3, AC-4, AC-5, AC-6, AC-9, AC-11, AC-12
  - [x] List, create, archive and delete: `/admin/articles` with filters and keyset paging, AdminNav link, new page with first publish confirm, row actions, satisfies AC-1, AC-2, AC-5, AC-8, AC-9
  - [x] Editor and public route: shared `LearnArticleBody` preview, unsaved changes guard, optional category in `fetchArticleDetail` plus the combined redirect, satisfies AC-3, AC-7, AC-13
  - [x] AI draft and script retirement: `draft-learn-article` Edge Function with prompt module and test, Draft with AI control, remove the offline generator, admin strings in all nine locales, satisfies AC-10, AC-11, AC-14
- [ ] Verify it: `/check verify admin learn article management`
- [ ] Test it: `/test admin learn article management`
Spec [0069](../specs/0069-admin-learn-articles/index.md) · code in `supabase/migrations`, `supabase/functions/draft-learn-article`, `packages/shared`, `apps/web/src/admin`, `apps/web/src/app/[locale]/admin/articles`, `apps/web/src/app/[locale]/learn`

### 116. Emerald Speakeasy palette · in-progress
Replaces feature 18's charcoal and green palette with "Emerald Speakeasy": near black evergreen surfaces, restrained emerald controls, sage accents, and ivory type in dark, and a matching warm ivory and pale sage light theme. Adds the `surfaceControl` token for the nav bar, inputs, chips, segmented controls, and secondary buttons. Built before any spec, so the decision is still unrecorded and spec 0014 describes the old palette.
**Done when:** both themes in `packages/shared/src/tokens.ts` use the Emerald Speakeasy values, the contrast tests pass in both themes, `docs/design/design.md` matches, and a spec records the palette and supersedes 0014.
- [ ] Design it (spec): `/architect emerald speakeasy palette` (documents the already built palette and supersedes spec 0014)
- [x] Build it: dark palette (75924a6), light palette with `surfaceControl` and new contrast checks (2f8bc09), theme picker shown to guests (bd6b280), deeper green light revision with dark panels (nav, footer, featured card, pantry empty state) on web and mobile (`feat/emerald-speakeasy-light`)
- [ ] Verify it: `/check verify emerald speakeasy palette`
- [ ] Test it: `/test emerald speakeasy palette`
Spec [0100](../specs/0100-emerald-speakeasy-palette.md) (assumed decision, owes `/architect`) · code in `packages/shared/src/tokens.ts`, `apps/web/src/app/theme.generated.css`, `apps/web/src/app/globals.css`, `apps/web/src/components`, `apps/mobile/src/hooks/use-theme.ts`, `docs/design/design.md`

## Slice 42: Mobile navigation

### 117. Mobile stack navigation · in-progress
On Android the mobile app crashed at launch with more than 6 tabs, and no screen outside the tab bar (recipes, Learn, Account, Service) could be opened. Puts a header hidden root stack above a `(tabs)` group holding the six tabs (Home, Search, Pantry, Shopping list, Drink ideas, Popular); every other screen opens on the stack with its own back button, Learn moves to a Home card, Service to the account menu, and every route to a tab goes through `goToTab` (`dismissTo` from a stack screen, `navigate` from a tab).
**Done when:** on the Android emulator the app launches with 6 tabs, every screen in verify.md opens and goes back correctly, deep links land with Home beneath, tab to tab buttons switch tabs, and the route test fails on dead links or raw router calls to tab paths.
- [x] Design it (spec): [0102](../specs/0102-mobile-stack-navigation/index.md)
- [ ] Build it: `/develop mobile stack navigation`
  - [x] Tracer thread: `(tabs)` group, root stack with overlays in order and `anchor`, Learn, Quizzes and Service as stack screens (Learn card and Service menu item already in the working tree), satisfies AC-1, AC-2, AC-3, AC-4, AC-5, AC-8, AC-11
  - [x] Back buttons: removed from the tab screens, added to the 16 stack screens without one, satisfies AC-3, AC-7
  - [x] Route safety: the parser based route test, `goToTab`/`dismissToTab` helper with every tab destination converted, `as never` casts removed, satisfies AC-8, AC-9, AC-10, AC-12
  - [ ] Deep links (cold, warm, age gate on top) and the full verify run, satisfies AC-6, AC-9, AC-11, AC-12
- [ ] Verify it: `/check verify mobile stack navigation`
- [ ] Test it: `/test mobile stack navigation`
Spec [0102](../specs/0102-mobile-stack-navigation/index.md) · code in `apps/mobile/src/app`, `apps/mobile/src/components/app-tabs.tsx`, `apps/mobile/src/components/back-button.tsx`, `apps/mobile/src/homepage`, `apps/mobile/src/navigation`

## Slice 43: Deferred follow ups (Dec 2026)

Items promoted from the Deferred list on 2026-12-21.

### 118. iOS check of mobile stack navigation
Run spec 0102's verify.md on an iPhone or EAS development build before the first App Store submission. Moved from Deferred (from spec 0102, feature 117).
**Done when:** spec 0102's verify.md passes on an iPhone or EAS development build, and any iOS only problem is fixed or written down before the first App Store submission.
- [ ] Verify it on iOS: `/check verify mobile stack navigation` (on an iPhone or EAS development build)

### 119. Modal capture flows on mobile · done
Pantry scan, bar recipe form, and new recipe as modals instead of pushed screens, if the push feels wrong in use. Moved from Deferred (from spec 0102, feature 117).
**Done when:** pantry scan, bar recipe form, and new recipe open as modals, close back to where you came from, and every other screen still pushes on the stack.
- [x] Design it (spec): [0104](../specs/0104-mobile-modal-capture-flows/index.md)
- [x] Build it: `/develop modal capture flows on mobile`
  - [x] Tracer thread: `MODAL_ROUTES` in the root stack, `CloseButton`, `closeDecision` and `useCloseGuard`, the shelf scan fully guarded, satisfies AC-1, AC-2, AC-3, AC-4, AC-6, AC-7
  - [x] Both forms: house recipe closes to Service on save; new recipe gets the `closeControl` prop, `submissionDraftsEqual`, and the `submitLanding` exit through the `leaving` effect, satisfies AC-3, AC-5, AC-7, AC-8, AC-9, AC-11
  - [x] Inner links, the nine locales, and vitest for the pure helpers and the leaving sequence, satisfies AC-1, AC-2, AC-10, AC-12
- [x] Verify it: `/check verify modal capture flows on mobile`
- [x] Test it: `/test modal capture flows on mobile`
Spec [0104](../specs/0104-mobile-modal-capture-flows/index.md) · code in `apps/mobile/src/navigation`, `apps/mobile/src/components/close-button.tsx`, `apps/mobile/src/app/_layout.tsx`, `apps/mobile/src/app/bar-recipe-form.tsx`, `apps/mobile/src/pantry/shelf-scan-screen.tsx`, `apps/mobile/src/submissions`

### 120. Open shared links in the app · in-progress
Universal links and Android app links so a shared recipe link opens the mobile app when installed (needs `associatedDomains`, `intentFilters`, and the well known files on web). Moved from Deferred (from spec 0071, feature 94).
**Done when:** a shared recipe link opens the installed mobile app on iOS and Android, and still opens the web page when the app is not installed.
- [x] Design it (spec): [0105](../specs/0105-open-shared-links-app/index.md)
- [ ] Build it: `/develop open shared links in the app`
  - [ ] Tracer thread on Android: `appLinks.ts` (hosts, IDs, per locale prefixes, parser), the `assetlinks.json` route, the Android intent filter, `+native-intent.tsx`, the IDs pasted, live `adb` proof on cocktailist.bar, satisfies AC-1, AC-3, AC-4
  - [ ] iOS claim: the Apple file route, `associatedDomains`, curl checks on all three hosts, satisfies AC-2, AC-4
  - [ ] Edges: only recipe paths, locale ignored, mocktail kept, bad links to Home, pass through of existing links, cold and warm back behavior, satisfies AC-5 to AC-10
  - [x] Analytics pending link store sent by the root layout, and the `app.json`/`eas.json` drift test, satisfies AC-11, AC-12
- [ ] Verify it: `/check verify open shared links in the app`
- [ ] Test it: `/test open shared links in the app`
Spec [0105](../specs/0105-open-shared-links-app/index.md) · code in `packages/shared/src/appLinks.ts`, `apps/web/src/app/.well-known`, `apps/mobile/app.json`, `apps/mobile/src/app/+native-intent.tsx`, `apps/mobile/src/analytics`, `apps/mobile/src/app/_layout.tsx`

### 121. Mobile pantry strings to i18next · done
The mobile pantry screen still has hardcoded English (moved from Deferred, from spec 0070, feature 93).
**Done when:** every user facing string on the mobile pantry screen comes from i18next, with keys in all nine locales.
- [x] Build it: `/develop mobile pantry strings to i18next` (built 2026-12-06: the 16 English literals on the pantry screen now read from i18next, reusing the web app's reviewed pantry wording in all nine locales; new keys `pantry.title`, `addIngredient`, `addIngredientPlaceholder`, `searchingIngredients`, `noMatchingIngredients`, `addFailed`, `removeFailed`, `loadError`, `loading`, `emptyTitle`, `emptyDescription`, plus `common.add` and `common.added`. The pantry components under `src/pantry/` were already wrapped)
- code in `apps/mobile/src/app/pantry.tsx` and `apps/mobile/src/i18n/locales/`

### 122. Mocktail version beyond the recipe page · in-progress
A search chip for recipes with a mocktail version, drink ideas that count a non alcoholic swap you own as covering a spirit line, and a mocktail option in the party planner (moved from Deferred, from spec 0076, feature 98).
**Done when:** search can filter to drinks with a mocktail version, drink ideas count an owned non alcoholic swap, and the party planner can plan mocktail servings.
- [x] Design it (spec): [0097](../specs/0097-mocktail-version-beyond-recipe-page/index.md)
- [x] Build it: `/develop mocktail version beyond the recipe page`
  - [x] Thread: restore the 1 byte strainer and muddler migration from live, one migration (view, `mocktail_version_available`, `search_recipes` and `match_recipes_to_pantry` rebuilt, `as_mocktail`, shared plan field) with rollback and checks, shared helpers and party maths, web search chip end to end, satisfies AC-1 to AC-8, AC-11, AC-13, AC-14
  - [x] Web drink ideas badge, owned swap default picks, party card switch, lost state, shared page, add to party outcomes, satisfies AC-9, AC-10, AC-12 to AC-16
  - [x] Mobile parity across search, drink ideas, recipe screen, and party, satisfies AC-3 to AC-6, AC-9, AC-10, AC-12 to AC-14, AC-16. Strings for these in all 9 mobile locales landed too; analytics and the accessibility pass remain for the finish milestone
  - [x] Analytics, strings in all 9 locales, accessibility, mocktails only mode pass, live SQL checks, satisfies AC-2, AC-17, AC-18. Read only SQL checks 1 to 5, 11, 12 passed live; the matcher checks 6 to 10 need a session and still owe a run in the SQL editor
- [ ] Verify it: `/check verify mocktail version beyond the recipe page`
- [ ] Test it: `/test mocktail version beyond the recipe page`
Spec [0097](../specs/0097-mocktail-version-beyond-recipe-page/index.md) · code in `supabase/migrations`, `packages/shared/src/mocktailVersion.ts`, `packages/shared/src/partyPlan.ts`, `packages/shared/src/partyPlans.ts`, `packages/shared/src/drinkIdeas.ts`, `packages/shared/src/recipes.ts`, `apps/web/src/recipes`, `apps/web/src/drink-ideas`, `apps/web/src/party`, `apps/mobile/src/recipes`, `apps/mobile/src/app`, `apps/mobile/src/party`

### 123. Shared matching CTE
One SQL helper for the "missing ingredients per recipe" logic used by drink ideas and the unlock ranking, so they cannot drift. Moved from Deferred (from spec 0070, feature 93).
**Done when:** drink ideas and the unlock ranking get their missing ingredients per recipe from one SQL helper, and their results match today's for the same pantry.
- [ ] Build it: `/develop shared matching CTE`

### 124. Dismiss an unlock suggestion · done
Let a user hide an ingredient they will never buy from the unlock ranking (moved from Deferred, from spec 0070, feature 93).
**Done when:** a user can dismiss an ingredient from the ranking, it stays hidden across sessions (and devices when signed in), and they can bring it back.
- [x] Design it (spec): [0093](../specs/0093-dismiss-unlock-suggestion/index.md)
- [x] Build it: `/develop dismiss an unlock suggestion`
  - [x] Thin thread on web: migration (`unlock_dismissals` with RLS, `unlock_recipe_pairs`, the one line `not exists` in `rank_unlock_ingredients`, `list_unlock_dismissals`), you run it in the SQL editor then regenerate types, shared `unlockDismissals.ts`, a plain web hide, then the ranking before and after check, satisfies AC-1, AC-2, AC-5, AC-6, AC-8, AC-15
  - [x] Web hide flow and hidden list: optimistic hide with Undo line, hidden list under the `["unlockIngredients"]` prefix, "Hidden (N)" toggle with Show again, the slim section state table, errors, and the two PostHog events, satisfies AC-2, AC-3, AC-4, AC-7, AC-9, AC-10, AC-12, AC-13, AC-14
  - [x] Mobile: the same icon, hide flow, hidden list in the `FlatList` footer, slim section, and events, satisfies AC-1 to AC-4, AC-7 to AC-10, AC-12 to AC-14
  - [x] Strings in all nine locales on both apps with key coverage tests, plus a check that drink ideas, the starter kit, and recommendations are unchanged, satisfies AC-11, AC-16
- [ ] Verify it: `/check verify dismiss an unlock suggestion` (skipped: web passed in the browser; mobile UI and the PostHog events were never exercised)
- [ ] Test it: `/test dismiss an unlock suggestion` (skipped: hook tests on both apps; no component tests for the events, disabled buttons, or slim section)
Spec [0093](../specs/0093-dismiss-unlock-suggestion/index.md) · code in `supabase/migrations`, `packages/shared/src/unlockDismissals.ts`, `apps/web/src/pantry`, `apps/mobile/src/pantry`, `apps/mobile/src/app/pantry.tsx`

### 125. Swap editing admin page · done
Edit, add, and reorder ingredient swaps in the web admin instead of review files (moved from Deferred, from spec 0065, feature 65).
**Done when:** an admin can add, edit, reorder, and remove swaps from the admin area, and changes show on the next load without a migration.
- [x] Design it (spec): [0087](../specs/0087-swap-editing-admin-page/index.md)
- [x] Build it: `/develop swap editing admin page`
  - [x] Thin thread: one transaction migration (`substitutes_source` with backfill and paired check, deferrable rank key, the save, clear, and list RPCs), shared `adminSubstitutes.ts` with the validator and `addedAllergens` extract, and the `/admin/swaps/[id]` editor saving one real edit that shows in Quick Build, satisfies AC-3, AC-4, AC-6, AC-8, AC-9, AC-10, AC-12 (built, migration live, DB check passed; browser proof 2026-12-29: the admin set Lime Juice's Lemon Juice swap to 0.75 and saved, and with Lime Juice 86'd in Test Bar, Quick Build on Frozen Daiquiri showed "1 1/8 oz · Lemon Juice" (1 1/2 oz × 0.75); ratio, 86, and Bartender Mode restored after, Lime Juice stays `substitutes_source = 'admin'`)
  - [x] Full editor: add swap combobox with disabled reasons, category chips, allergen tags, translation status, empty save confirm, Mark as not reviewed, leave guard, and the "Doesn't fit anymore" handling, satisfies AC-4, AC-5, AC-6, AC-7, AC-12, AC-13
  - [x] Swaps tab and list: nav tab, search, five filters, review state, pending and doesn't fit markers, pages of 50, satisfies AC-1, AC-2
  - [x] Scripts and strings: `propose --all` admin skip and `--include-admin`, the locking apply guard and `script` stamp, and every new admin string in all web locales, satisfies AC-10, AC-11, AC-14
- [x] Verify it: `/check verify swap editing admin page` (2026-12-29: 31 browser and RPC checks, the SQL check 46 of 46, and the apply guard live against admin edited Lime Juice all passed. Steps 9, 26, 27, 32, and 33 were proven by the SQL check plus the browser runs and component tests rather than exactly as written; steps 42 (`--include-admin` writes `current`) and 44 (the apply lock race) rest on unit tests)
- [x] Test it: `/test swap editing admin page`
Spec [0087](../specs/0087-swap-editing-admin-page/index.md) · code in `supabase/migrations`, `packages/shared/src`, `packages/shared/scripts`, `apps/web/src/admin`, `apps/web/src/app/[locale]/admin/swaps`

### 126. Swaps for home users · in-progress
Show substitutes on recipe pages and in pantry drink ideas, reusing the swap table. Moved from Deferred (from spec 0065, feature 65).
**Done when:** home users see reviewed substitutes on recipe pages and in pantry drink ideas, read from the existing swap table.
- [x] Design it (spec): [0111](../specs/0111-swaps-for-home-users/index.md)
- [ ] Build it: `/develop swaps for home users`
  - [x] Web recipe page: `fetch_recipe_detail` replacement with per line `swaps` (you run it in the SQL editor, then regenerate types), shared `toHomeSwaps`, `pickHomeSwaps`, `homeSwapDisplay`, and the open block, closed toggle, mocktail, alcohol, and print rules, satisfies AC-1 to AC-7, AC-13
  - [x] Drink ideas labels on web: `match_recipes_to_pantry` replacement with `owned_swap` on both missing lists, the checked in parity check run before and after, `recipe-card` on `MissingIngredient` items for the drink ideas page, homepage carousel, and pantry page, satisfies AC-8, AC-9
  - [ ] Mobile parity, strings, and analytics: recipe screen block and toggle, labels on the mobile card (its "Missing: " prefix localized), the drink ideas section and carousel, every string in 9 locales, `home_swaps_shown` and `home_swaps_opened`, plus the regression pass, satisfies AC-2 to AC-11, AC-13
  - [ ] Seed the top 100: `--top n` on the propose script, then, after the spec 0076 mocktail seed is applied, you run `--top 100`, review, apply, and translate the notes, satisfies AC-12
- [ ] Verify it: `/check verify swaps for home users`
- [ ] Test it: `/test swaps for home users`
Spec [0111](../specs/0111-swaps-for-home-users/index.md) · code in `supabase/migrations`, `packages/shared/src`, `packages/shared/scripts`, `apps/web/src/recipes`, `apps/web/src/drink-ideas`, `apps/web/src/homepage`, `apps/web/src/pantry`, `apps/mobile/src/recipes`, `apps/mobile/src/drink-ideas`, `apps/mobile/src/homepage`

### 127. Party plan sharing with a co-host · in-progress
A read only link to a party plan, reusing the sharing pattern named collections settled (moved from Deferred, from spec 0072, features 95 and 96).
**Done when:** an owner can share and revoke a read only link, and a co-host without an account sees the plan and its shopping totals.
- [x] Design it (spec): [0089](../specs/0089-party-plan-sharing/index.md)
- [ ] Build it: `/develop party plan sharing with a co-host`
  - [ ] Thread: one migration (share columns, grant narrowing, definer touch trigger, `set_party_plan_sharing`, `fetch_shared_party_plan`) with rollback and checks, shared client and share URL helper, web switch and read only `/p/[token]` page, satisfies AC-2, AC-10, AC-11
  - [x] Web sharing and shared page: share control extracted from collections, reset, disable, guest and offline states, viewer mocktails mode, drink states, unit control, 404, metadata, owner link, print, satisfies AC-1, AC-3 to AC-9
  - [x] Mobile share control on the plan screen, analytics, strings in every locale, satisfies AC-1, AC-12, AC-13
  - [ ] Integration checks: grant and guest denial, cross user, plan editing regression under narrowed grants, reset, cascades, satisfies AC-10, AC-11
- [ ] Verify it: `/check verify party plan sharing with a co-host`
- [ ] Test it: `/test party plan sharing with a co-host`
Spec [0089](../specs/0089-party-plan-sharing/index.md) · code in `supabase/migrations`, `packages/shared`, `apps/web/src/party`, `apps/web/src/app/[locale]/p`, `apps/mobile/src/party`, `apps/web/src/collections`, `apps/mobile/src/collections`, `apps/web/src/share`, `apps/mobile/src/share`

### 128. Per ingredient bottle sizes
A `bottle_size_ml` on `ingredients` with the category fallback, if users report wrong bottle counts. Moved from Deferred (from spec 0072, feature 95).
**Done when:** bottle counts use an ingredient's `bottle_size_ml` when set and the category size otherwise.
- [ ] Build it: `/develop per ingredient bottle sizes`

### 129. Citrus fruit count and mobile plan print
"about 24 limes" from a juice per fruit table, and a print or share image path on mobile. Moved from Deferred (from spec 0072, feature 95).
**Done when:** the party plan shows citrus as a fruit count ("about 24 limes"], and mobile can print or share the plan as an image.
- [ ] Build it: `/develop citrus fruit count and mobile plan print`

### 130. AI drink idea name variety · in-progress
The same pantry gives the same name on every request; a temperature or per request style hint would change every idea (moved from Deferred, from spec 0059, feature 81).
**Done when:** repeat requests with the same pantry usually give different names, with no drop in idea quality and no change to quota or cost limits.
- [x] Design it (spec): `/architect ai drink idea name variety`
- [ ] Build it: `/develop ai drink idea name variety`
  - [x] `name-style.ts` with the 24 styles, the picker, and the prompt line, plus its tests, satisfies AC-1, AC-2, AC-3, AC-7
  - [x] Wire it into `generate-drink-idea` (one style per request, the log line, the failure context), deploy, and prove one idea end to end, satisfies AC-4, AC-5, AC-6
  - [ ] Locale read of all 24 phrases, then the 25 idea live proof with your two quota resets, satisfies AC-8, AC-9
- [ ] Verify it: `/check verify ai drink idea name variety`
- [ ] Test it: `/test ai drink idea name variety`
Spec [0099](../specs/0099-ai-drink-idea-name-variety/index.md) · code in `supabase/functions/generate-drink-idea/`

### 131. Decimal separator rule in drink idea steps
A per locale separator line in the idea prompt, if steps show mixed separators in review. Moved from Deferred (from spec 0055, feature 58).
**Done when:** drink idea steps use the locale's decimal separator consistently in every supported locale.
- [ ] Build it: `/develop decimal separator rule in drink idea steps`

### 132. Manual order in a collection · in-progress
A `position` column and drag to reorder, if users ask for menu style lists. Moved from Deferred (from spec 0073, feature 96).
**Done when:** you can drag recipes into your own order in a collection, and the order holds on web, mobile, and the shared view.
- [x] Design it (spec): [0112](../specs/0112-collection-manual-order/index.md)
- [x] Build it: `/develop manual order in a collection`
  - [x] Thread: migration (position column, backfill, insert trigger, move function, five reads and copy reordered) with rollback and checks, shared `moveCollectionRecipe` and `beforeRecipeIdFor`, web Reorder mode with Move up and Move down, satisfies AC-1, AC-2, AC-3, AC-6, AC-10
  - [x] Web drag with dnd-kit and the downstream views (Saved cover and order, shared page, copy, mocktails), satisfies AC-4, AC-5, AC-7, AC-8, AC-9
  - [x] Mobile Reorder mode with react-native-reorderable-list and screen reader actions, satisfies AC-1, AC-3 to AC-8
  - [x] Analytics, strings in every locale, accessible labels, and live schema checks, satisfies AC-2, AC-9, AC-10, AC-11, AC-12
- [ ] Verify it: `/check verify manual order in a collection`
- [x] Test it: `/test manual order in a collection`
Spec [0112](../specs/0112-collection-manual-order/index.md) · code in `supabase/migrations`, `packages/shared/src/collections.ts`, `apps/web/src/collections`, `apps/mobile/src/collections`

### 133. Glossary admin tab · in-progress
Edit glossary terms, definitions, and forms in the web admin (like the Articles tab from spec 0069) instead of seed migrations (moved from Deferred, from spec 0084, feature 108).
**Done when:** an admin can add, edit, and remove glossary terms and forms from the admin area, and recipe links pick up the changes on the next load.
- [x] Design it (spec): [0088](../specs/0088-glossary-admin-tab/index.md)
- [x] Build it: `/develop glossary admin tab`
  - [x] Thin thread: migration (source hashes, checks, save RPC), shared admin glossary reads and validator, nav tab, editor, save server action with Learn refresh, leave guard, first RPC checks, satisfies AC-1, AC-4, AC-6, AC-7, AC-10, AC-11, AC-13, AC-15. Migration `20261208120000_glossary_admin` applied and checked live 2026-12-09: both hash columns, both checks, all three RPCs, new table comments; 216 non English rows backfilled, none stale
  - [x] List, hide, show, delete, and new term: filters in the URL, hide and delete RPCs, suggested slug, satisfies AC-2, AC-3, AC-5, AC-12
  - [x] Form checks and AI draft: shared check functions and paging helper, `checkGlossaryForms`, the `draft-glossary-translations` Edge Function with shared prompt rules, draft, Redraft, and Undo, satisfies AC-8, AC-9. Function deployed 2026-12-09 (a call with no session gets 401)
  - [x] Seed scripts add only and finish: insert only apply with guard and scoped rollback, strings in all 9 locales, remaining SQL checks, satisfies AC-13, AC-14, AC-16. Lint and the glossary tests pass; `glossary_admin_check.sql` not yet run live
- [ ] Verify it: `/check verify glossary admin tab`
- [ ] Test it: `/test glossary admin tab`
Spec [0088](../specs/0088-glossary-admin-tab/index.md) · code in `supabase/migrations`, `supabase/functions/draft-glossary-translations`, `packages/shared/src/adminGlossary.ts`, `packages/shared/src/glossaryChecks.ts`, `packages/shared/scripts`, `apps/web/src/admin`, `apps/web/src/app/[locale]/admin/glossary`

### 134. More syrup kinds and Learn coverage · in-progress
Rich honey syrup, shrubs, and cordials once there is a sourced window, plus the honey, orgeat, and flavored syrup guidance in the Learn article (moved from Deferred, from spec 0082, feature 105).
**Done when:** each new kind has a sourced shelf life window the tracker uses, and the Learn article covers every tracked kind.
- [x] Design it (spec): [0098](../specs/0098-more-syrup-kinds-learn-coverage/index.md)
- [x] Build it: `/develop more syrup kinds and learn coverage`
  - [x] Kinds thread: `more_syrup_kinds` migration (shrub, rich on honey), `SYRUP_KINDS` 28 day windows, data driven Type picker on web and mobile, twin tests, satisfies AC-1 to AC-4, AC-9, AC-10. Code, tests, and strings in all 9 locales written 2026-12-19; `20261219120000_more_syrup_kinds` applied live and confirmed 2026-12-19
  - [x] Reviewed seed: proposals JSON (stops for your review), then the seed and its down file, satisfies AC-5. Five proposals approved 2026-12-19 (both "your call" rows left untagged); `20261219130000_more_syrup_kinds_seed` and its down file written, applied live and confirmed (all five rows tagged) 2026-12-19
  - [x] Article: draft body and change log (stops for your review), then the md5 guarded migration and the article twin test, satisfies AC-6, AC-7. Draft approved as written 2026-12-19; `20261219140000_learn_syrup_storage`, its down file, and `homemadeSyrupArticle.test.ts` written, applied live and confirmed (md5 258b6de1) 2026-12-19
  - [x] Editor link and finish: "How long syrups keep" link, `syrup_storage_link_opened`, strings in all nine locales, accessibility and matching checks, satisfies AC-8, AC-11 to AC-13. Link on web and mobile, the event and its test, and all strings written 2026-12-19; accessibility pass and AC-13 matching check done 2026-12-19
- [ ] Verify it: `/check verify more syrup kinds and learn coverage`
- [ ] Test it: `/test more syrup kinds and learn coverage`
Spec [0098](../specs/0098-more-syrup-kinds-learn-coverage/index.md) · code in `supabase/migrations`, `supabase/tests`, `packages/shared/src/homemadeSyrup.ts`, `packages/shared/src/analytics.ts`, `apps/web/src/pantry`, `apps/mobile/src/pantry`, both apps' locale files. Best built after `/check verify homemade syrup tracker` (feature 105)

### 135. Connected accounts section · needs a decision
View, link, and unlink Google, Apple, and email on the account screen. Moved from Deferred (from spec 0044, feature 53).
**Done when:** the account screen lists your linked sign in methods (Google, Apple, email) and lets you link or unlink one without locking yourself out.
- [ ] Design it (spec): `/architect connected accounts section`

### 136. Password for provider only accounts · needs a decision
A backup sign in method. Moved from Deferred (from spec 0044, feature 53).
**Done when:** an account that signs in only with Google or Apple can set a password and then sign in with email and password.
- [ ] Design it (spec): `/architect password for provider only accounts`

### 137. Apple revoke on web and Android deletes · needs a decision
Sign in with Apple JS for a fresh code at delete. Moved from Deferred (from spec 0044, feature 53).
**Done when:** deleting an Apple linked account from web or Android revokes the Apple token, like it does on iOS.
- [ ] Design it (spec): `/architect apple revoke on web and Android deletes`

### 138. Google One Tap on web · needs a decision
GSI script, nonce, cookie consent review. Moved from Deferred (from spec 0044, features 13, 53).
**Done when:** web shows Google One Tap to signed out visitors, it signs in with a nonce, and it respects cookie consent.
- [ ] Design it (spec): `/architect google One Tap on web`

### 139. Translated merge aliases · in-progress
Find a merged duplicate's old name in non English search too (moved from Deferred, from spec 0056, feature 59).
**Done when:** searching a merged recipe's old translated name in any locale finds the surviving recipe.
- [x] Design it (spec): [0091](../specs/0091-translated-merge-aliases/index.md)
- [x] Build it: `/develop translated merge aliases`
  - [x] Thin thread: migration with the `merge_alias_names` definer helper and the `search_recipes` alias tier over English plus old translated names (CJK rank first), with its rollback file and the `en` snapshot taken first, satisfies AC-1, AC-3, AC-4, AC-5, AC-6, AC-7
  - [x] `translated_merge_aliases_check.sql` run as anon (RLS preconditions, locale isolation, dedupe, pointer removal, helper limits) and regenerated database types, satisfies AC-1 to AC-7
  - [x] Live: migration applied in the SQL editor, the stored old names verified as anon (10 live: 5 es, 5 pt, each at position 1), `en` snapshot matches, satisfies AC-2, AC-6, AC-8 (English merge alias check SKIPs until spec 0056 slice 5 is applied live)
- [ ] Verify it: `/check verify translated merge aliases`
- [ ] Test it: `/test translated merge aliases`
Spec [0091](../specs/0091-translated-merge-aliases/index.md) · code in `supabase/migrations`, `supabase/rollbacks`, `supabase/tests`, `packages/shared/src/database.types.ts`

### 140. Canadian French · needs a decision
A separate `fr-CA` locale beside `fr`, with region aware detection and fallback, like European Portuguese. Moved from Deferred (from spec 0046, feature 69).
**Done when:** `fr-CA` is a separate locale beside `fr`, picked by region aware detection, falling back to `fr` for missing strings.
- [ ] Design it (spec): `/architect canadian French`

### 141. No break space between number and unit · needs a decision
French typography, so `4,5` and `cl` never wrap apart. Moved from Deferred (from spec 0055, feature 58).
**Done when:** in French, a number and its unit (`4,5 cl`) never wrap onto separate lines on web or mobile.
- [ ] Design it (spec): `/architect no break space between number and unit`

### 142. Scale whole items as prep counts · in-progress
`1 wedge`, `2 slices`, `1 twist`, `1 sprig` × servings, as counts only (moved from Deferred, from spec 0054, feature 57).
**Done when:** the batch panel on web and mobile scales wedges, slices, twists, and sprigs as whole counts.
- [x] Design it (spec): [0092](../specs/0092-garnish-prep-counts/index.md)
- [x] Build it: `/develop scale whole items as prep counts`
  - [x] Thin thread on web: migration (three unit constraints plus `send_party_list` and `save_my_recipe_version`), parser and batch counts for the five garnish units, web batch panel in `en` and `es`, reparse dry run then live, satisfies AC-1, AC-2, AC-3, AC-5
  - [x] Ranges, batch control visibility, toggle and Quick Build, and substitute text on web and mobile, satisfies AC-4, AC-6, AC-9
  - [x] Mobile batch panel, then party plan and shopping list on web and mobile, satisfies AC-3, AC-4, AC-5, AC-7
  - [x] Plural words in all nine locales with the key coverage test, listed for a native speaker check, satisfies AC-8
- [ ] Verify it: `/check verify scale whole items as prep counts`
- [ ] Test it: `/test scale whole items as prep counts`
Spec [0092](../specs/0092-garnish-prep-counts/index.md) · code in `packages/shared/src/units.ts`, `packages/shared/src/batch.ts`, `packages/shared/src/substitutes.ts`, `apps/web/src/recipes/count-keys.ts`, `apps/mobile/src/recipes/use-substitute-amount-text.ts`, `supabase/migrations/20261213120000_garnish_prep_counts.sql`

### 143. Classify recipes with no method · in-progress
Run the method classifier on the 42 recipes with a null method so they get a tool requirement (moved from Deferred, from spec 0075, feature 104).
**Done when:** no published recipe has a null method unless an admin marked it as unclassifiable, and the gear filter covers those recipes.
- [x] Design it (spec): [0090](../specs/0090-classify-recipes-no-method.md)
- [ ] Build it: `/develop classify recipes with no method`
  - [x] Thin thread: migration (pairing rule, `_upsert_recipe_core` with `none` and the required pick, rollback), shared admin types, validator, and save, and the admin form's required Method with "No method" and the unchanged method rule, used by submission review too, satisfies AC-1, AC-2, AC-3, AC-8, AC-11
  - [x] Admin list Method filter in the URL and query key, satisfies AC-7
  - [x] Classifier `--null-only`, sharper prompt, and the closing Not set list, satisfies AC-4, AC-5, AC-6
  - [x] Strings in all 9 web locales and `classify_recipes_no_method_check.sql`, satisfies AC-1, AC-2, AC-10
  - [ ] Live backfill: migration applied, `--null-only` run, leftovers finished by an admin, Not set count is 0, satisfies AC-9
- [ ] Verify it: `/check verify classify recipes with no method`
- [ ] Test it: `/test classify recipes with no method`
Spec [0090](../specs/0090-classify-recipes-no-method.md) · code in `supabase/migrations`, `packages/shared/src/adminRecipes.ts`, `packages/shared/src/methodAndAliasClassification.ts`, `packages/shared/scripts`, `apps/web/src/admin`, `supabase/functions/admin-approve-submission`

### 144. Strainer and muddler as gear · done
More ownable tools, which needs straining and instructions classified per recipe (moved from Deferred, from spec 0075, feature 104).
**Done when:** users can mark a strainer and a muddler as owned, recipes that need them are classified, and the gear filter honors both.
- [x] Design it (spec): [0094](../specs/0094-strainer-muddler-gear/index.md)
- [x] Build it: `/develop strainer and muddler as gear`
  - [x] Thread: dual shape web mapper, migration A (`extra_tools` columns, widened `user_gear` check, `search_recipes` with `missing_tools`), classifier booleans and `--extra-tools-only` backfill, web My gear and search chips, satisfies AC-1, AC-2, AC-3, AC-5, AC-6, AC-7. Backfill done 2026-12-24: 0 null of 704 (345 strainer, 48 muddler, 24 both, 335 neither)
  - [x] Web pantry drink ideas: migration B (`match_recipes_to_pantry` with `missing_tools`) and chips, satisfies AC-6, AC-7 (live 2026-12-24)
  - [x] Admin override: migration C (three admin functions), form checkboxes with the edit rule, approval pass through, satisfies AC-4 (migration C live 2026-12-25; `admin-approve-submission` v3 deployed)
  - [x] AI drink ideas and mobile: output booleans, check, and hint; mobile My gear and chips, satisfies AC-5, AC-7, AC-8 (`generate-drink-idea` deployed with both tools)
  - [x] Finish: nine locale strings, accessibility, mapper fallback removed, SQL checks, satisfies AC-9, AC-10, AC-11 (`strainer_muddler_gear_check.sql` all 40 PASS live 2026-12-26; the spec 0058 axe run is owed: that suite is not built yet, feature 61)
- [ ] Verify it: `/check verify strainer and muddler as gear` (marked done 2026-12-26 without a full PASS: web steps, mobile drink ideas, mocktails mode, and the AI step were not exercised; see verify.md)
- [x] Test it: `/test strainer and muddler as gear`
Spec [0094](../specs/0094-strainer-muddler-gear/index.md) · code in `supabase/migrations`, `supabase/functions/generate-drink-idea`, `supabase/functions/admin-approve-submission`, `packages/shared/src`, `packages/shared/scripts`, `apps/web/src/pantry`, `apps/web/src/recipes`, `apps/web/src/drink-ideas`, `apps/web/src/admin`, `apps/mobile/src/pantry`, `apps/mobile/src/recipes`, `apps/mobile/src/app`

### 145. Starter kit budget tier · in-progress
Per ingredient price tiers (seeded by a propose and review script) so the kit can respect a budget. Moved from Deferred (from spec 0077, feature 99).
**Done when:** every bar kit ingredient has a reviewed price tier, and you can ask for a starter kit within a budget.
- [x] Design it (spec): [0107](../specs/0107-starter-kit-budget-tier/index.md)
- [x] Build it: `/develop starter kit budget tier`
  - [x] Thread: migration A (`price_tier` column, `starter_kit_catalog` with `price_tier`, `apply_ingredient_price_tiers`, 6 tracer tiers), `priceTier.ts` and the capped `buildStarterKit`, the web `?budget` choice and row tier words, satisfies AC-1, AC-5, AC-6, AC-7, AC-9, AC-10, AC-11 (migration A live 2026-12-26: 6 tracer tiers, apply function service role only; the live kit gives 12 rows under Any, 6 under Up to mid range, 4 under Budget only)
  - [x] Data and admin: propose and apply scripts, the review pass, migration B (`admin_set_ingredient_price_tier`), the admin tier select and Not set checkbox, coverage check at 0, satisfies AC-1 to AC-4, AC-13 (task 2 done 2026-12-26: 482 tiers reviewed and applied, 18 hand fixes; coverage check Part 1 at 0 of 481 and Part 3 ALL PASS live; task 3 done 2026-12-26: migration B live, check Part 4 ALL PASS, admin tier select and Not set filter on the web list)
  - [x] Web thicken and mobile parity: the note, the early end note and raise button, mocktail hiding, the radio group, then the mobile screen, satisfies AC-6, AC-8, AC-12, AC-14, AC-17 (tasks 4 and 5 done 2026-12-26: web driven live with real tiers, plus intercepted tiers for the early end and zero row states; mobile checked on the Android emulator, radios expose their checked state)
  - [x] Finish: analytics, strings in all nine locales on both apps, accessibility pass, satisfies AC-15, AC-16, AC-17 (task 6 done 2026-12-26: `budget` on the three kit events and `starter_kit_budget_changed` on both apps; every new string translated in all nine locales on both apps; keyboard, focus ring, and contrast checked, mobile tier word moved to accentSoft for 4.5:1 in dark mode)
- [ ] Verify it: `/check verify starter kit budget tier`
- [x] Test it: `/test starter kit budget tier` (mobile screen parity, AC-14, rests on the mobile verify steps; the mobile app has no screen render tests)
Spec [0107](../specs/0107-starter-kit-budget-tier/index.md) · code in `supabase/migrations`, `packages/shared/src/priceTier.ts`, `packages/shared/src/starterKit.ts`, `packages/shared/src/adminIngredients.ts`, `packages/shared/src/analytics.ts`, `packages/shared/scripts`, `apps/web/src/starter-kit`, `apps/web/src/admin`, `apps/mobile/src/starter-kit`

### 146. Strength data upkeep · in-progress
Clear `strength_reviewed_at` when an ingredient is reclassified across the alcoholic line, and run a measure review pass for the 60 recipes with an unmeasured alcoholic line (moved from Deferred, from spec 0078, feature 97).
**Done when:** reclassifying an ingredient clears its review stamp automatically, and each of the 60 recipes has measured alcoholic lines or a reviewed "no estimate" mark.
- [x] Design it (spec): [0096](../specs/0096-strength-data-upkeep/index.md)
- [x] Build it: `/develop strength data upkeep`
  - [x] Thread: one migration (reclassification trigger with backfill, `no_measure_reviewed_at`, `apply_measure_review`, `fetch_recipe_detail` with the mark), the bracket parser rule, the `noEstimate` state, the review file scripts, and a two row apply shown on the web header, satisfies AC-1, AC-4 to AC-7, AC-11
  - [x] Parser general rules (`⅙`, bare dash, dual volume) and the reviewed reparse rerun, satisfies AC-2, AC-3
  - [x] Mobile, analytics, and strings in all nine locales on both apps, satisfies AC-11, AC-12
  - [x] The review pass: fill and apply the file, hand fix broken imports, retranslate, coverage check at 0, satisfies AC-8 to AC-10, AC-13
- [ ] Verify it: `/check verify strength data upkeep`
- [ ] Test it: `/test strength data upkeep`
Spec [0096](../specs/0096-strength-data-upkeep/index.md) · code in `supabase/migrations`, `packages/shared/src/units.ts`, `packages/shared/src/strength.ts`, `packages/shared/src/measureReview.ts`, `packages/shared/scripts`, `apps/web/src/recipes`, `apps/mobile/src/recipes`

### 147. Suspend posting for repeat offenders · needs a decision
An admin switch that stops an account from commenting, using report history. Moved from Deferred (from spec 0062, feature 63).
**Done when:** an admin can stop an account from commenting based on its report history, and can lift that again.
- [ ] Design it (spec): `/architect suspend posting for repeat offenders`

### 148. Accessibility scans of filled and signed in pages
Extend the axe suite to pantry, favorites, and shopping list with seeded rows, and the account page, once the current set is stable (the empty anonymous states are already in feature 61). Moved from Deferred (from spec 0058).
**Done when:** the axe suite covers pantry, favorites, and shopping list with seeded rows, plus the signed in account page, and passes.
- [ ] Build it: `/develop accessibility scans of filled and signed in pages`

### 149. Bartender search 86'd marker · in-progress
The search result part of spec 0023 AC-10, still unbuilt (moved from Deferred, from spec 0065, feature 26).
**Done when:** in bartender mode, search results mark drinks that use an 86'd item, on web and mobile.
- [x] Build it: `/develop bartender search 86'd marker`
Spec [0023](../specs/0023-bartender-mode/0023-bar-data-model.md) (AC-10) · code in `packages/shared/src/bartenderSearch86.ts`, `apps/web/src/service/use-search-86-marks.ts`, `apps/web/src/service/bartender-search-page-client.tsx`, `apps/mobile/src/service/use-search-86-marks.ts`, `apps/mobile/src/app/bartender-search.tsx`

### 150. Mobile accessibility lint
Adopt a React Native accessibility ESLint plugin once one declares ESLint 9 or flat config support. Moved from Deferred (from spec 0058, feature 61).
**Done when:** a React Native accessibility ESLint plugin with flat config support runs in `expo lint` and passes.
- [ ] Build it: `/develop mobile accessibility lint`

### 151. Caching for other public pages · needs a decision
Quizzes, recipes, popular, and home also render per request because no page calls `setRequestLocale`; decide whether to cache them, possibly as a cross cutting standard or a Cache Components switch. Moved from Deferred (from spec 0053, feature 56).
**Done when:** quizzes, recipes, popular, and home each have one deliberate caching mode written in a spec, and the code matches it.
- [ ] Design it (spec): `/architect caching for other public pages`

### 152. Monetization · needs a decision
Ads or a subscription, decided once there is real usage to base it on. Moved from Deferred.
**Done when:** a spec picks ads, a subscription, or neither based on real usage, and the chosen path is built.
- [ ] Design it (spec): `/architect monetization`

### 153. Substitute aware pantry matching · needs a decision
Owning a reviewed swap counts as owning the ingredient, changed in `match_recipes_to_pantry` and `rank_unlock_ingredients` together (moved from Deferred, from spec 0070, feature 93).
**Done when:** a pantry holding a reviewed swap matches the recipes that swap covers, drink ideas and the unlock ranking agree, and the UI shows which line a swap is covering.
- [ ] Design it (spec): `/architect substitute aware pantry matching`

### 154. Public starter kit page · in-progress
A server rendered, indexed "best starter bottles" page (moved from Deferred, from spec 0077, feature 99).
**Done when:** a public page lists the recommended starter bottles in every locale, sits in the sitemap with hreflang, and links into the app's starter kit.
- [x] Design it (spec): [0095](../specs/0095-public-starter-kit-page/index.md)
- [x] Build it: `/develop public starter kit page`
  - [x] Thread: migration dropping the `starter_kit_catalog` session guard (rollback, no session check), server `getStarterBottles`, the `/best-starter-bottles` route with daily revalidate, 12 plain rows, and localized metadata with hreflang, satisfies AC-1, AC-2, AC-3, AC-7, AC-12. Migration `20261215120000_starter_kit_catalog_public_read` applied and checked live 2026-12-15 (anon call returns the session payload)
  - [x] Content: drink links with the 6 plus `<details>` split, intro, method note, empty state, and tracked top and bottom CTAs, satisfies AC-4, AC-5, AC-6, AC-13
  - [x] Discoverability and mocktails: sitemap entries, ItemList JSON-LD, the hide and notice handling under both mocktails switches, and the footer, Learn, and personal kit links, satisfies AC-8 to AC-11
  - [x] Finish: strings in all nine web locales and the accessibility pass, satisfies AC-14, AC-15
- [ ] Verify it: `/check verify public starter kit page`
- [ ] Test it: `/test public starter kit page`
Spec [0095](../specs/0095-public-starter-kit-page/index.md) · code in `supabase/migrations`, `packages/shared/src/starterKit.ts`, `packages/shared/src/analytics.ts`, `apps/web/src/starter-bottles`, `apps/web/src/app/[locale]/best-starter-bottles`, `apps/web/src/app/sitemap.ts`

### 155. Mobile offline parity
Persist favorites, pantry, gear, profile, and recipe detail in mobile's AsyncStorage persister, matching web's keys, keep set, and owner stamp (moved from Deferred, from spec 0086, feature 110).
**Done when:** with no network, a mobile user sees their favorites, pantry, gear, profile, and recently opened recipes, and another account's cache never shows after a switch.
- [ ] Build it: `/develop mobile offline parity`

### 156. Store keyword tuning
Revisit listing keywords with App Store and Play search analytics about a month after launch (moved from Deferred, from spec 0057, feature 60). Wait for a month of launch data before starting.
**Done when:** keywords in every listing locale are updated from a month of search data, with the changes and reasons written down.
- [ ] Build it: `/develop store keyword tuning`

### 157. Fuzzy search on translated names · needs a decision
Trigram (fuzzy) and accent insensitive matching on translated recipe names, so a misspelling or a missing accent outside English still finds the drink; today only the English name gets fuzzy matching (from spec 0091, feature 139).
**Done when:** a misspelled or unaccented translated recipe name in any locale finds the drink, with ranking reviewed and an index on translated names.
- [ ] Design it (spec): `/architect fuzzy search on translated names`

### 158. Mobile ingredient list strings to i18next
The mobile recipe ingredient list still has hardcoded English: the "Add to pantry", "In pantry", "Add to list", and "On list" button labels and the two add failed error lines. Web already reads these from next-intl (`recipe.addToPantry`, `inPantry`, `addToShoppingList`, `onList`, `addPantryFailed`, `addShoppingListFailed`), so the reviewed wording can be reused (found 2026-12-15 while fixing the narrow screen button wrap).
**Done when:** every user facing string in the mobile ingredient list comes from i18next, with keys in all nine locales and the key coverage test passing.
- [ ] Build it: `/develop mobile ingredient list strings to i18next`
- code in `apps/mobile/src/recipes/ingredient-list.tsx` and `apps/mobile/src/i18n/locales/`

### 159. Offline recipe reading on mobile · in-progress
Keep recently opened recipes readable with no signal: persist the recipe detail query (`["recipes", "detail", id, locale]`) across restarts and show the saved recipe when a refetch fails. The mobile side of feature 110. Glossary terms then link offline with no extra work, within the persister's `maxAge` (from spec 0084, feature 108).
**Done when:** a recipe opened once still opens and reads with no network after an app restart, within a lifetime the spec sets, with its glossary terms linked.
- [x] Design it (spec): [0114](../specs/0114-offline-recipe-reading-mobile/index.md)
- [x] Build it: `/develop offline recipe reading on mobile`
  - [x] Thin thread: shared offline rules moved from web, NetInfo with onlineManager, the owned `offlineQueryCache` persister (30 day expiry, `gcTime: Infinity`), data before error on the recipe screen and guided mode, banner, proven by an emulator restart in airplane mode, satisfies AC-1, AC-2, AC-3, AC-6, AC-7, AC-14, AC-17
  - [x] Keep set and owner stamp: recently viewed plus favorites, one locale per recipe, restore filter with no token refresh, clearing on sign out and user change, satisfies AC-4, AC-13
  - [x] Offline recipe screen and Home saved list: hidden live sections, disabled edits with mutation guards, heart sync, Not available offline, locale fallback, Saved for offline section, satisfies AC-8, AC-9, AC-10, AC-11, AC-12
  - [x] Favorites prefetch, analytics, and strings: daily run with the 7 day refresh, glossary and photo prefetch, `offline_recipe_opened`, nine locales, satisfies AC-5, AC-15, AC-16
- [ ] Verify it: `/check verify offline recipe reading on mobile`
- [x] Test it: `/test offline recipe reading on mobile` (2027-01-02: 90 tests across 9 new files in `apps/mobile/src/{offline,recipes,favorites}/`, all passing; hook scheduling, screens, and live PostHog stay with `/check verify`)
Spec [0114](../specs/0114-offline-recipe-reading-mobile/index.md) · code in `apps/mobile/src/offline`, `apps/mobile/src/recipes`, `packages/shared/src/offlineCache.ts`, `packages/shared/src/guidedLoad.ts`, `apps/web/src/offline`

## Slice 44: Standalone batch calculator

### 160. Standalone batch calculator · done
A batch calculator with no recipe: you add ingredient rows (catalog search or a custom name), an amount, and one of the 23 DB units, and get the same batch result as the recipe page (servings, output unit, dilution with a method picker, scope). Opens from the mobile Menu (Plan group) and the web pantry dropdown, works for guests, keeps a draft on the device, and copies the result as text.
**Done when:** a guest can build a batch from typed rows on web and mobile, see it match the recipe page math for the same lines, leave and come back to the same draft, and copy the result.
- [x] Design it (spec): [0113](../specs/0113-standalone-batch-calculator/index.md)
- [x] Build it: `/develop standalone batch calculator` (built in `13d93df`, `ccef5f3`, `6d3ffc7` on `feat/standalone-batch-calculator`)
  - [x] Shared core: draft model, row helpers, `parseBatchAmount`, `toBatchInputs`, draft reading, and `countsAlwaysScale` in `computeBatch`, satisfies AC-2, AC-5, AC-9, AC-10, AC-14
  - [x] Thin thread on web and mobile: `/batch` route, the pantry dropdown entry, the Menu item and icon, one row through to a live result, the mobile batch strings moved to i18next, satisfies AC-1, AC-4, AC-5, AC-7, AC-13
  - [x] Rows, search, and full controls: add, remove, clear all, search linking, category lookup, custom type picker, dilution and method, scope, part size, blocked hints, mocktails only rules, satisfies AC-2, AC-3, AC-6, AC-7, AC-8, AC-9, AC-11
  - [x] Draft, copy, and strings: device draft on both apps, copy result, every key in nine locales, satisfies AC-4, AC-10, AC-12, AC-13
- [x] Verify it: `/check verify standalone batch calculator` (verified 2026-12-31 on web and the Android emulator; all 14 ACs met)
- [x] Test it: `/test standalone batch calculator` (2026-12-31: hook, copy, and label unit tests plus a web smoke test, all passing)
Spec [0113](../specs/0113-standalone-batch-calculator/index.md) · code in `packages/shared`, `apps/web`, `apps/mobile`

## Deferred
Out of scope for the current build pass, kept so the plan stays honest.
- **Batch calculator from a recipe**: copy a recipe's lines into the standalone calculator to edit (feature 160) · from spec 0113
- **Batch calculator usage event**: a `batch_calculator_used` PostHog event with the row count and unit only, if usage matters (feature 160) · from spec 0113
- **Store keyword tuning**: revisit listing keywords with App Store and Play search analytics about a month after launch (feature 60) · from spec 0057
- **Korean, Hindi, and Russian store listings**: they see the English listing until those markets show installs (feature 60) · from spec 0057
- **Store preview video**: an App Store preview and a Play promo video, likely reusing the screenshot Maestro flows with `record_screen`, once launch data shows it is worth it (feature 82) · from spec 0060
- **Manual order for Favorites**: the same Reorder mode on the Favorites list, if users ask for it (feature 132) · from spec 0112
- **Screen shared collection names**: run shared names through the spec 0068 Haiku pipeline if abusive shared names get reported (feature 96) · from spec 0073
- **Owned swaps in other matching lists**: count owned non alcoholic swaps in "One more ingredient" (spec 0070) and taste recommendations, so they agree with drink ideas (feature 122) · from spec 0097
- **Richer mocktail party planning**: a mocktail chip in the in plan search, split regular and mocktail servings of one drink, and stored host picks for party swaps, if hosts ask (feature 122) · from spec 0097
- **Co-host copy or send**: let a co-host save their own copy of a shared party plan, or send its totals to their own shopping list, if co-hosts ask for more than a read only view (feature 127) · from spec 0089
- **Keep bottle and top up wording**: a stored `amount_from_note` flag so bracketed measures show their text instead of a converted amount, if losing "bottle" and "top up" on recipe pages matters (feature 146) · from spec 0096
- **Admin saves keep the no estimate mark**: carry `no_measure_reviewed_at` through the admin recipe editor's save, so edits stop dropping marks (feature 146) · from spec 0096
- **Measure review after each import**: run `list-measure-review.ts` as part of catalog import upkeep (feature 146) · from spec 0096
- **Screen shared party plan names**: run shared plan names through the spec 0068 pipeline if abusive shared names get reported (feature 127) · from spec 0089
- **Shared party plan view in the app**: open `/p/{token}` links as an in app screen once feature 120 lands (feature 127) · from spec 0089
- **Price tiers on the public bottles page**: show tier words on `/best-starter-bottles` once the reviewed tiers prove trustworthy (feature 145) · from spec 0107
- **Cheaper wins tie break in the starter kit**: among equal drink gains, rank the cheaper tier before fame, if feedback asks (feature 145) · from spec 0107
- **Price tier reprice pass**: a propose `--all` and an apply overwrite mode to refresh tiers as prices drift (feature 145) · needs a decision · from spec 0107
- **Mocktail kit price tiers**: tier mocktail kit items too, if the mocktail catalog grows beyond groceries (feature 145) · from spec 0107
- **Several counts per shopping list row**: send wedges and wheels (or limes and wedges) together instead of the first counted unit only, if hosts ask (feature 142) · from spec 0092
- **Plural measure text in saved versions**: write `2 wedges` and `2 dashes` localized instead of `2 wedge`, if users notice (feature 142) · from spec 0092
- **Syrup reminders beyond the pantry**: a home page nudge, then mobile push, if `syrup_window_warning_shown` shows warnings going unseen (feature 105) · needs a decision · from spec 0082
- **Tag new syrup rows on import**: tag `syrup_kind` during the catalog import, or add a "syrup kind not reviewed" admin filter, so new syrups aren't missed (feature 105) · from spec 0082. Spec 0098's seed found three more missed rows · from spec 0098
- **Cordials in the syrup tracker**: a sourced window and a call on homemade versus bought, if users ask (feature 134) · needs a decision · from spec 0098
- **Oleo saccharum and falernum**: tag them `flavored` in a later reviewed seed (feature 134) · from spec 0098
- **Translate the syrup storage article**: when the Learn section gets translations, so every locale reads the same storage times (feature 134) · from spec 0098
- **ML/collaborative recommendations**: usage based recommendation model once there is a real user base · needs a decision
- **Translate straining**: a checked list plus labels in nine locales, like method (feature 57) · needs a decision · from spec 0054
- **Screen comment text**: run the Haiku check on comment text too, if text abuse shows up (feature 63) · needs a decision · from spec 0062
- **Comment photo sweep cron key**: move the spec 0032 orphan photo sweep cron to the `secret_key` on `apikey` pattern; it still sends the legacy Bearer key (feature 34) · from spec 0062
- **Gear on the recipe page**: "Needs a shaker, you don't have one" on recipe pages, reusing `required_tool_of` and `glass_family_of` (feature 104) · needs a decision · from spec 0075
- **Bar specific swaps**: an owner adds or hides a swap for their bar, once catalog swaps fall short in real use (feature 65) · needs a decision · from spec 0065
- **Gear aware starter kit**: count only drinks the user's tools allow, using `user_gear` (feature 99) · needs a decision · from spec 0077
- **Flag unreviewed new ingredients**: have the import job or freshness checks surface ingredients with no swap review (features 59, 65) · from spec 0065
- **Shared photo shrink helpers**: move `process-photo.ts` out of `comments/` into a neutral `photos/` folder in each app once a third feature needs it (feature 100) · from spec 0074
- **Strength beyond the recipe page**: ABV in the batch panel and party planner, a strength badge on cards, and community recipe pages (feature 97) · needs a decision · from spec 0078
- **Guided mode from the standalone version view**: a "Make it" entry on `/saved/versions/[id]` for versions whose original is gone (feature 103) · from spec 0103
- **Stored guided steps**: a reviewed `steps` column, if split steps prove poor for old one paragraph catalog rows (feature 103) · needs a decision · from spec 0103
- **Shelf scan quality review**: a month after launch, check the unmatched share in `shelf_scan_completed`; a high share means missing catalog ingredients or prompt tuning (feature 100) · from spec 0074
- **Recipe screen keeps loaded data on a failed refetch**: `apps/mobile/src/app/recipe/[id]/index.tsx` checks `error` before `recipe`, so going offline replaces a recipe already on screen with the error state; a `/debug` candidate (feature 108) · from spec 0084
- **One discard pattern**: move the version editor's own `usePreventRemove` prompt onto `useCloseGuard` once it exists (feature 119) · from spec 0104
- **House recipe form strings to i18next**: the mobile house recipe form still has hardcoded English beyond the strings feature 119 adds · from spec 0104
- **Promote the app on shared web pages**: an iOS Smart App Banner or an Open in app button on the web recipe page, once the store listings exist and the App Store app id is known (feature 120) · needs a decision · from spec 0105
- **Share links on cocktailist.bar**: move `EXPO_PUBLIC_SITE_URL` and `NEXT_PUBLIC_SITE_URL` to the custom domain, which also moves canonical URLs, the sitemap, and OG images (feature 120) · needs a decision · from spec 0105
- **Open more shared links in the app**: learn articles, quizzes, and shared collections (`/<locale>/c/...`), if usage shows people sharing them (feature 120) · from spec 0105
- **Reset my creator page link**: an owner action that rotates `creator_pages.public_id`, if anyone asks for it (feature 114) · from spec 0110
- **Creator page bio or avatar**: a short bio or a photo on the creator page, each needing its own screening pipeline (feature 114) · from spec 0110
- **Swap aware drink ideas**: count a missing ingredient as matched when you own a reviewed swap ("drinks I can make with swaps"), after the shared matching CTE (feature 123) lands, if users ask (feature 126) · needs a decision · from spec 0111
- **Swaps on version pages and recommendations**: home swaps on recipe version pages (specs 0083, 0097) and "(you have X)" labels in taste recommendation rows (feature 126) · from spec 0111
- **Grow the swap seed past the top 100**: run `--top` again with a larger n if `home_swaps_shown` shows people use swaps (feature 126) · from spec 0111

## Legend

**The decision box.** Every feature carries exactly one, the sub-task whose label ends with `(spec)`. Its wording varies, so skills locate it by that `(spec)` suffix, never by an exact label. Every other box is an execution box and `/architect` never ticks one.

**Feature lifecycle**: the scope updates as a feature moves; each row is what it shows and who sets it:

| State | Set by | The feature shows |
|---|---|---|
| `planned` · needs a decision | `/scope` | one box: `Design it (spec): /architect <feature>` |
| `in-progress` (designed) | **`/architect` at spec capture** | `Design it` ticked; spec linked; `Build it: /develop <feature>` + **2 to 5 milestones**; the tier's closing boxes (`Verify it`, `Test it`); any surfaced follow-up enrolled |
| `in-progress` (building) | `/develop` | milestone sub-boxes tick one by one; code pointer filled |
| `in-progress` (verified) | `/check verify` | `Build it` + milestones ticked; `Verify it` ticked |
| `done` | **you, when you decide it is** (any skill sets it when you say so); `/sync` reconciles | boxes you ran ticked, skipped ones marked skipped; Beta's last stage (after `/test`) is the suggested point to call it done; `/sync` captures conventions |

- **Next step** = the first unticked box (always a command or a tracked milestone).
- **needs a decision** = run `/architect` first; otherwise straight to `/develop` (or `/audit` for standards & tooling). The tag drops once the spec is captured.
- **Atomic build tasks live in the spec's `## Build plan`, not here**: the scope carries only the milestone rollup.
- **Status** `planned` → `in-progress` → `done`, plus `existing` (pre-workflow) and `dropped` (de-scoped, kept for history).
- **Workflow** (header line) is the project default, what runs after `/develop`: **Beta** = `/check verify` then `/test`. A feature built on an unratified decision (an `Assumed` spec) stays flagged, but that never blocks `done`.
- **Pointer line** (`spec <n> · code in <path>`): the spec link added by `/architect`, the code path by `/develop`.
