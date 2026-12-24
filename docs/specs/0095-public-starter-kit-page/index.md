# 0095. Public starter kit page

**Date**: 2026-12-15
**Status**: In Progress

## Summary

A new public web page, `/best-starter-bottles`, lists the 12 bottles that unlock the most drinks when you start from an empty bar, in every locale. It is server rendered (built as HTML on the server), rebuilt once a day, listed in the sitemap with hreflang (the tags that point search engines at each language version), and links into the personal starter kit from spec 0077. The only database change is letting the existing catalog function answer calls that have no session. Visitors in mocktails mode see a notice that points them to the mocktail kit instead of the bottle list.

## Requirements

**User stories**:
- As someone searching for which bottles to buy for a home bar, I want a clear ranked list with the drinks each bottle unlocks, so that I can shop with confidence.
- As a visitor who likes the list, I want one click into the app's personal kit, so that I can build mine from what I already own.
- As a visitor in mocktails mode, I want no liquor list pushed at me, so that the page respects my setting.

**Acceptance criteria**:
- **AC-1**: A page exists at `/[locale]/best-starter-bottles` on web in every launched locale. It is server rendered with `export const revalidate = 86400` (a literal, rebuilt at most once a day) and reads no cookies or headers, so the route stays static. Mobile gets no new screen.
- **AC-2**: The list is the bar kit from spec 0077 (AC-2, AC-5, AC-6 rules unchanged), built by `buildStarterKit` over the full bar catalog (`mocktails_only` false) with an empty pantry, showing every row it returns: 12 rows, or fewer if the catalog is fully covered sooner.
- **AC-3**: Each row shows its rank, the localized bottle name, "+N drinks" (or, for a zero gain row, the spec 0077 AC-6 "closer to N drinks" line), and the running total of makeable drinks. Counts are pluralized and use the locale's number formatting, reusing the existing `starterKit` message keys for those three lines (read with `getTranslations("starterKit")`), not copies.
- **AC-4**: Each row with completed drinks lists them in the spec 0077 AC-8 order (fame descending, nulls last, then localized name, then id), each linking to its localized recipe page. The first 6 show inline. When there are more, a native `<details>` element holds the rest, also as links, so every link is in the server HTML; its summary is `starterBottles.moreDrinks`, an ICU plural ("and 1 more drink" / "and 14 more"). Rows with 6 or fewer completed drinks have no `<details>`.
- **AC-5**: The page reads, in order: a `BackButton` (fallback `/`, as on `/seasonal`), one `h1` title, a short intro, the top CTA, the ranked list, a short method note, the bottom CTA. The method note says, in plain words: each bottle is the one that completes the most new drinks at that step, ties go to the more famous drinks, mixers, juices, and syrups are assumed on hand, and pantry staples are ignored.
- **AC-6**: Both CTAs read "Build yours from your bar" (localized) and link to `/starter-kit` in the same locale. A click fires `starter_bottles_cta_clicked` with `position` (`top` or `bottom`) and `platform` (`web`), and nothing else.
- **AC-7**: Metadata: a localized title and description, a canonical URL, hreflang alternates for every launched locale (`hreflangAlternates`), and Open Graph data via `buildOpenGraph` (default site image). The page is indexable (no `robots` noindex).
- **AC-8**: The sitemap lists the page once per launched locale, each entry carrying hreflang alternates for all launched locales (the existing `localizedEntries` helper).
- **AC-9**: The page emits one schema.org `ItemList` JSON-LD block: `name` (the localized page title), `url` (the absolute page URL), `numberOfItems`, and one `ListItem` per bottle with `position` and the localized `name`. Bottles have no page, so items carry no `url`. It is serialized with `serializeJsonLd`. It is omitted when the list is empty (AC-13).
- **AC-10**: Under either mocktails switch from spec 0063, the age gate mode (`html[data-age="mocktails"]`) or the adult "Mocktails only" toggle (`html[data-drinks="mocktails"]`), all page content is hidden and a notice shows instead: an `h2` title, one sentence, and a link to `/starter-kit` reading "Build a mocktail kit" (keys `starterBottles.noticeTitle`, `noticeText`, `noticeLink`). The content wrapper carries both `data-mocktails="hide"` and `data-drink-list="full"`. The notice carries `data-starter-bottles-notice` and one page specific rule in `globals.css` hides it by default and shows it when either switch is `mocktails`. The content wrapper and the notice are siblings inside one `<main>`. This is pure CSS, with no flash before hydration and no client JavaScript.
- **AC-11**: Three entry links lead to the page, each marked `data-mocktails="hide"`: a footer link after the Privacy link in the same label style (`footer.bestStarterBottles`), a link on the Learn index after the quiz link (`learn.bestBottlesLink`), and a "See the best bottles from scratch" link on the personal `/starter-kit` page (`starterKit.seeBestBottles`), rendered only when `mode === "bar"` and also carrying the attribute.
- **AC-12**: `public.starter_kit_catalog` no longer requires a session: called with the anon key and no session it returns the same payload a session gets. The personal kit page (spec 0077) behaves exactly as before.
- **AC-13**: Failure and empty: a Supabase error during the data read throws. The `[locale]` layout's `generateStaticParams` makes `next build` prerender the page, so an error at build time fails the build (the same exposure `/seasonal` accepts), and an error in a background rebuild keeps the last good page. A kit with zero rows (`rows.length === 0`, the only trigger) renders an `EmptyState` (`starterBottles.emptyTitle`, `emptyDescription`) in place of the list, with no JSON-LD and no method note. Both CTAs and the intro still render.
- **AC-14**: Every new string exists in all nine web locales under a new `starterBottles` namespace (plus the footer, Learn, and `starterKit` keys for AC-11), and the existing key coverage tests pass.
- **AC-15**: Accessibility and markup: the list is an ordered list (`<ol>` with `list-none`, so the visible rank is plain text and nothing is numbered twice). Each `<li>` holds an `h2` with the rank and bottle name, then the +N or closer line, the running total, and a nested `<ul>` of drink links. Each `<details>` summary is keyboard operable with a localized label that includes the count, every link has a descriptive name, and the page has exactly one `h1` (the notice title is an `h2`).

## Decision

**Chosen option**: Option 1: A separate static page fed by the existing catalog function with its session guard removed.

Add `/[locale]/best-starter-bottles` as its own server rendered, daily revalidated page that runs the shared `buildStarterKit` on an empty pantry, and drop the `auth.uid()` guard from `starter_kit_catalog` so the server can read with the public client.

**Implementation skills**: `nextjs-app-router-patterns` (`wshobson/agents`, `.agents/skills/nextjs-app-router-patterns/`) · `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`) · `posthog-instrumentation` (`posthog/posthog-for-claude`, `.agents/skills/posthog-instrumentation/`) · `vitest` (`antfu/skills`, `.agents/skills/vitest/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch**:
No new table, column, view, or index. One function changes:

| Object | Change |
|---|---|
| `public.starter_kit_catalog(locale text, mocktails_only boolean)` | `create or replace` with the same signature, body, `security invoker`, `stable`, and `set search_path = ''`, minus the `if auth.uid() is null then raise ... '28000'` block. Grants unchanged (`anon`, `authenticated`, `service_role`). |

It still reads `recipes`, `recipe_ingredients`, `ingredients`, and their translation tables under RLS. Their select policies already allow `anon` (`recipes_select` keeps `deleted_at is null`), and `public.resolve_locale` and `public.is_alcoholic_category` are already executable by `anon`. Rollback file restores the guard. The SQL check gains a no session call that must return a recipe count equal to the session call.

**State transitions**: none.

**API surface**:
| Surface | Kind | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `starter_kit_catalog` (changed) | Supabase RPC (POST) | `locale: text` (opt), `mocktails_only: boolean` (opt) | the spec 0077 `jsonb` catalog | none required (anon key), RLS applies | Postgres error → thrown by `fetchStarterKitCatalog` |
| `getStarterBottles(locale)` (new, `apps/web/src/starter-bottles/starter-bottles-data.ts`, server only, wrapped in React `cache`) | function | `Locale` | `StarterKit` from `buildStarterKit({ catalog: await fetchStarterKitCatalog(supabasePublic, { locale }), pantryIngredientIds: [], locale })` | none | throws on Supabase error (AC-13) |
| `GET /[locale]/best-starter-bottles` (new route, `apps/web/src/app/[locale]/best-starter-bottles/page.tsx`) | Next.js page | `params.locale` | HTML page, metadata, JSON-LD | public | Next error page on first render failure (no cached page yet) |
| `buildStarterBottlesItemListJsonLd({ name, pageUrl, rows })` (new, `apps/web/src/starter-bottles/starter-bottles-json-ld.ts`) | pure function | localized title, absolute URL, `StarterKitRow[]` | the AC-9 object | none | none |
| `buildStarterBottlesCtaClickedEvent({ position, platform })` (new, `packages/shared/src/analytics.ts`, plus `starterBottlesCtaClicked: "starter_bottles_cta_clicked"` in `ANALYTICS_EVENT_NAMES`) | pure function | `position: "top" \| "bottom"`, `platform: "web"` (reuse `StarterKitPlatform`) | `{ name: "starter_bottles_cta_clicked", properties: { position, platform } }` | none | none |
| `StarterBottlesCtaLink` (new client component) | component | `position` | a `Link` to `/starter-kit` that calls `track` on click, like `SeasonalCollectionLink` | none | none |
| `splitStarterKitPreview(row, count?)` (changed, shared) | pure function | adds an optional `count`, default `STARTER_KIT_PREVIEW_COUNT`, so personal kit behavior and tests are unchanged; update the `completedRecipes` doc comment ("the UI shows the first 3") to name both callers | `{ shown, remaining }` | none | none |
| `sitemap()` (changed) | Next.js sitemap | none | adds `localizedEntries(() => "/best-starter-bottles")`, with no `lastModified` | public | existing behavior |

The page component calls `setRequestLocale(locale)` before any translation read, as `/seasonal` does.

**Value sourcing**:
| Action | Value produced / displayed | Source |
|---|---|---|
| Page render | Locale | `params.locale` (route segment) |
| Page render | Bottle rows (rank, name, addedCount, runningTotal, closerCount) | `getStarterBottles(locale)` → `buildStarterKit` with `pantryIngredientIds: []` |
| Page render | Bottle display name | `StarterKitRow.name` (RPC translation, English fallback, spec 0077) |
| Page render | Completed drinks and their order | `StarterKitRow.completedRecipes`, sorted per spec 0077 AC-8 |
| Page render | Visible vs "and N more" split | `splitStarterKitPreview(row, STARTER_BOTTLES_VISIBLE_DRINKS)`, constant `6` in `apps/web/src/starter-bottles/` |
| Page render | Drink link href | `/recipes/${buildRecipeSlugPath(id, name, baseName)}` via the locale aware `Link` |
| Page render | Pluralized counts, number formatting | existing `starterKit` message strings and ICU plural rules per locale |
| Page render | Intro, method note, CTA, notice, empty state copy | new `starterBottles` messages, all nine locales |
| Metadata | Title, description | `starterBottles.metaTitle`, `starterBottles.metaDescription` |
| Metadata | Canonical, alternates | `localizedPath(locale, "/best-starter-bottles")`, `hreflangAlternates` |
| JSON-LD | `pageUrl` | `siteAbsoluteUrl(localizedPath(locale, "/best-starter-bottles"))` |
| JSON-LD | `name` | `starterBottles.title` (the `h1` text) |
| Sitemap | Per locale URLs and alternates | `localizedEntries`, `LAUNCHED_LOCALES`, `LOCALE_HREFLANG` |
| CTA click | `position` | the component prop (`top` / `bottom`) |
| CTA click | `platform` | the literal `"web"` |
| Mocktails mode | Whether content or notice shows | `html[data-age]` (set by `useAgeGateDomSync`) and `html[data-drinks]` (set by the head script from the adult toggle), both spec 0063, read by the CSS in `globals.css` |
| Personal kit link (AC-11) | Whether to show it | the mode the personal page already computes for its kit (bar kit only) |

**Key invariants**:
- The public page never reads cookies, headers, or the session. Any such read would make the route dynamic and break the daily cache.
- The public list and the personal kit for an empty pantry are the same list, because both call the same `buildStarterKit` over the same RPC. No second ranking implementation exists.
- The page shows the bar kit only. The server never knows the visitor's mode; mocktails handling is CSS only (AC-10).
- Every completed drink link is present in the server HTML, whether inline or inside `<details>`.

**Security model**:
- The page and the RPC expose only public catalog data (recipe and ingredient names, ids, fame scores) that `anon` can already select from the tables under RLS. No PII, no user data, no regulated scope.
- Removing the guard changes who may call the function, not what it can see: it stays `security invoker`, so RLS still filters deleted recipes.
- Abuse: a direct anon RPC call costs about as much as the table reads `anon` can already make, and Supabase's API limits apply. The page itself hits the database at most once per locale per day (plus one rebuild per deploy), so it adds no load.
- The analytics event carries no PII, only `position` and `platform`.

**Configuration required**: none. It uses the existing `SUPABASE_URL`, `SUPABASE_ANON_KEY`, site URL, and PostHog settings.

**Critical test scenarios**:
- Happy path: `/en/best-starter-bottles` and `/ja/best-starter-bottles` render 12 ranked rows with localized names, counts, and drink links in the raw HTML (no JS), verifies **AC-1**, **AC-2**, **AC-3**, **AC-4**
- Parity: `getStarterBottles("en")` rows equal the personal kit built for an empty pantry (same ids, order, counts), verifies **AC-2**
- No session read: the SQL check calls `starter_kit_catalog` as `anon` with no JWT and gets the same recipe count as an authenticated call; the personal page still loads for a guest, verifies **AC-12**
- Long row: a row with 20 completed drinks shows 6 links inline and 14 inside a `<details>` labeled "and 14 more"; a row with 6 has no `<details>`, verifies **AC-4**, **AC-15**
- SEO: page head has canonical, all hreflang alternates, and OG; `sitemap.xml` holds one entry per launched locale with alternates; the JSON-LD parses and has 12 `ListItem`s with positions 1 to 12, verifies **AC-7**, **AC-8**, **AC-9**
- Failure: the data read rejects → the function throws (unit test with a stub client); a zero row kit renders the `EmptyState` with both CTAs and no JSON-LD, verifies **AC-13**
- Mocktails mode: with `html[data-age="mocktails"]`, and separately with only `html[data-drinks="mocktails"]`, the list, intro, and CTAs are hidden and the notice and its `/starter-kit` link show; with neither, the notice is hidden. Under the age gate mode the footer and Learn links are hidden, verifies **AC-10**, **AC-11**
- Analytics: `buildStarterBottlesCtaClickedEvent` returns exactly `position` and `platform`; clicking each CTA fires once with the right position, verifies **AC-6**
- Strings: key coverage tests pass for all nine locales, verifies **AC-14**

## Build plan

Tracer Bullet: the first slice proves the whole pipe (database change, public read on the server, static page, metadata) with plain rows, then each later slice thickens one segment.

1. Thread: migration `starter_kit_catalog_public_read` (`create or replace` without the guard, header comment, rollback file restoring the guard, and a no session case added to `supabase/tests/starter_kit_catalog_check.sql`), applied by hand in the dashboard SQL editor. Then `apps/web/src/starter-bottles/starter-bottles-data.ts` (`getStarterBottles`, with a vitest test for the throw and the empty pantry call), and the `best-starter-bottles` route with `revalidate = 86400`, the `h1`, and the 12 rows (rank, name, +N or closer line, running total) inside an `<ol>`, plus localized title, description, canonical, hreflang, and OG metadata, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-7**, **AC-12**
2. Content: the optional `count` on `splitStarterKitPreview` (tests), the drink links with the 6 plus `<details>` split, the intro, method note, `EmptyState`, `buildStarterBottlesCtaClickedEvent` in shared (tests), and `StarterBottlesCtaLink` at top and bottom, satisfies **AC-4**, **AC-5**, **AC-6**, **AC-13**
3. Discoverability: the sitemap entries and `buildStarterBottlesItemListJsonLd` (tests for the shape and the empty case) rendered through `serializeJsonLd`, satisfies **AC-8**, **AC-9**
4. Mocktails and entry links: mark the content wrapper `data-mocktails="hide"` and `data-drink-list="full"`, add the notice with `data-starter-bottles-notice` and its `globals.css` rule (shown under either switch), then add the footer link, the Learn index link, and the bar kit only link on the personal starter kit page, all marked `data-mocktails="hide"`, satisfies **AC-10**, **AC-11**
5. Finish: strings in all nine web locales with key coverage passing, and an accessibility pass (one `h1`, `<ol>`, labeled summaries, keyboard check), satisfies **AC-14**, **AC-15**

## Consequences

**Positive**:
- A real, indexable landing page for "best starter bottles" searches, with about 100+ internal links into recipe pages.
- No new ranking code: the public list stays identical to the personal kit's empty pantry result.
- Nearly free to run: one RPC call per locale per day.

**Negative / tradeoffs**:
- `starter_kit_catalog` is now callable with no session, unlike its sibling `rank_unlock_ingredients`. The catalog is already public, but this breaks the "catalog RPCs need a session" habit, and the migration comment must say why.
- `next build` prerenders the page in every locale, so a Supabase outage during a deploy fails the build. This is the same exposure `/seasonal` already accepts.
- Mocktails handling adds one page specific CSS rule, because the shared `data-mocktails="notice"` rule reacts only to the age gate switch, not the adult toggle.
- The page can be up to a day behind a catalog edit.
- Mocktails mode visitors get no public mocktail list, only a pointer to the personal kit.
- About 15 new strings in nine locales to translate and keep current.

**Neutral**:
- Spec 0077 AC-16 is unchanged: the personal `/starter-kit` stays `noindex` and out of the sitemap.
- The footer gains its first content link beside Privacy.

## Follow-up

- [ ] After a few weeks, compare `starter_bottles_cta_clicked` volume with page views in PostHog to decide whether the page earns more investment, such as a public mocktail kit page.
- [ ] Spec 0077's Follow-up item "Consider a public, server rendered 'best starter bottles' page" is answered by this spec.
