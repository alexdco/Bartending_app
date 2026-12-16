# Verify: public starter kit page · spec 0095 · updated 2026-12-15
_Steps derived from spec 0095 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual
- [ ] Fetch `/en/best-starter-bottles` with curl (no JS) → 200, one `h1` "Best starter bottles for a home bar", one `<ol class="... list-none ...">` with 12 `<li>`, each with an `h2` "N. Bottle name" → AC-1, AC-2, AC-15
- [ ] Same for `/ja/best-starter-bottles` → localized title and bottle names ("ジン"), counts read "+44杯 · 合計44杯" style from the `starterKit` keys → AC-1, AC-3
- [ ] A zero gain row (if any in the live list) shows "Gets you closer to N drinks" in place of "+N drinks", with the running total still shown → AC-3
- [ ] Each row's drink links: the first 6 inline, the rest inside `<details>` whose summary reads "and N more" (or "and 1 more drink"), all as `<a href="/en/recipes/...">` in the raw HTML; a row with 6 or fewer has no `<details>` → AC-4
- [ ] Drink order in a row is fame descending (compare with the personal kit's expanded drinks for the same bottle) → AC-4
- [ ] Page order: back button, h1, intro, "Build yours from your bar", list, method note, "Build yours from your bar" → AC-5
- [ ] Click the top CTA → lands on `/en/starter-kit`; PostHog shows `starter_bottles_cta_clicked` with only `position: "top"`, `platform: "web"`. Repeat for bottom → AC-6
- [ ] Page head: `<title>`, description, `<link rel="canonical" href=".../en/best-starter-bottles">`, 9 `hrefLang` alternates (en, es, pt-BR, fr, ru, hi, ja, ko, zh-Hans), `og:title`, and no `robots` noindex → AC-7
- [ ] `/sitemap.xml` has 9 `<loc>` entries for `/best-starter-bottles`, each with 9 alternates → AC-8
- [ ] The JSON-LD `ItemList` parses, `numberOfItems` 12, positions 1 to 12 with localized names and no item `url`, `url` is the absolute page URL → AC-9
- [ ] Set `document.documentElement.dataset.age = "mocktails"` in devtools → list, intro, and CTAs hide; the notice ("Not available in mocktails only mode", "Build a mocktail kit" → `/starter-kit`) shows; the footer and Learn links to the page hide → AC-10, AC-11
- [ ] Remove `data-age`, set `data-drinks = "mocktails"` only (the adult toggle) → content hides, notice shows → AC-10
- [ ] With neither attribute → notice hidden, content visible; reload with JS disabled shows no flash of the notice → AC-10
- [ ] Footer shows "Best starter bottles" after Privacy Policy; Learn index shows the link after the quiz card; `/starter-kit` shows "See the best bottles from scratch" in bar mode and not when the Mocktails only toggle is on → AC-11
- [ ] Personal `/starter-kit` still loads for a fresh guest and signed in user, same as before → AC-12
- [ ] Parity: on `/starter-kit` with an empty pantry and size 12, the bottle order and counts match the public page → AC-2
- [ ] Keyboard: Tab reaches each `<details>` summary, Enter/Space opens it, then the hidden links are reachable; screen reader reads the summary with its count → AC-15
- [ ] Switch to every locale (es, fr, pt, ru, hi, ja, ko, zh) → no missing key fallbacks on the page, footer, Learn, or `/starter-kit` link → AC-14

## Commands
- [ ] `supabase/tests/starter_kit_catalog_check.sql` in the SQL editor → checks 1, 2, 4 `match = true`, 3 no rows (done 2026-12-15) → AC-12
- [ ] `pnpm vitest run apps/web/src/starter-bottles packages/shared/src/starterKit.test.ts packages/shared/src/analytics.test.ts apps/web/src/i18n` → all pass → AC-4, AC-6, AC-9, AC-13, AC-14
- [ ] `pnpm --filter web build` → `/[locale]/best-starter-bottles` listed as prerendered (●) for all 9 locales, and `.next/prerender-manifest.json` shows `initialRevalidateSeconds: 86400` for `/en/best-starter-bottles` (done 2026-12-15) → AC-1, AC-13
- [ ] Unit: `loadStarterBottles` with a stub client that errors → rejects (no empty kit cached) → AC-13
- [ ] Empty state: temporarily stub `getStarterBottles` to return zero rows → `EmptyState` with both CTAs and intro, no JSON-LD, no method note → AC-13

## Value sourcing
- [ ] Locale: `/fr/best-starter-bottles` shows French bottle names and French metadata (from `params.locale`, not the browser language)
- [ ] Bottle rows: the public list equals `buildStarterKit` over the anon RPC with an empty pantry (the parity step above)
- [ ] Bottle display name: a bottle with no translation in a locale falls back to its English name, not blank
- [ ] Visible vs more split: 6 inline per row (`STARTER_BOTTLES_VISIBLE_DRINKS`), while the personal kit still shows 3
- [ ] Drink link href: a translated recipe's link uses the localized slug and opens the right recipe
- [ ] Pluralized counts: `/ru/best-starter-bottles` uses correct Russian forms (e.g. "+21 напиток", "+22 напитка", "+25 напитков")
- [ ] Canonical and alternates: `/ko/best-starter-bottles` canonical points at the `/ko/` URL
- [ ] JSON-LD `pageUrl` uses the production site URL in a production build, not localhost
- [ ] CTA `position` matches the button clicked; `platform` is always `web`
- [ ] Mocktails mode: driven only by `html[data-age]` and `html[data-drinks]`; the served HTML is identical in both modes

## Acceptance-criteria coverage
- AC-1 UI 1, 2, Commands 3 · AC-2 UI 1, 16 · AC-3 UI 2, 3 · AC-4 UI 4, 5 · AC-5 UI 6 · AC-6 UI 7 · AC-7 UI 8 · AC-8 UI 9 · AC-9 UI 10 · AC-10 UI 11 to 13 · AC-11 UI 11, 14 · AC-12 UI 15, Commands 1 · AC-13 Commands 3 to 5 · AC-14 UI 18, Commands 2 · AC-15 UI 1, 17
