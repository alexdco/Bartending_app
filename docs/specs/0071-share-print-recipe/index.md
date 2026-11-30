# 0071. Share and print a recipe

**Date**: 2026-11-30
**Status**: In Progress

## Summary

People can share a recipe from the recipe page on web and mobile, and print a clean recipe card from web. On web the share icon opens the system share sheet where the browser has one, and copies the link otherwise. The mobile app opens the native share sheet with a link to the web page. Each recipe also gets its own generated preview image (the picture chat apps show under a link): the drink photo, its name, and the brand mark. Nothing in the database changes. The work is new UI on both apps, one image route on web, and one new mobile env var.

## Requirements

**User stories**:
- As someone looking at a recipe, I want to send it to a friend in one tap so they can make it too.
- As someone planning to make a drink, I want to print a clean card without the site chrome so I can keep it by the bar.
- As someone receiving a shared link, I want the preview to show the drink so I know what I'm opening.

**Acceptance criteria**:
- **AC-1**: On the web recipe page, a Share icon sits on the hero photo beside the favorite heart. Where `navigator.share` exists, tapping it opens the system share sheet with `title` = the recipe name (current locale) and `url` = the recipe's absolute canonical URL in the current locale.
- **AC-2**: Where `navigator.share` does not exist, tapping Share copies that same URL to the clipboard and announces "Link copied" in a polite live region (visible for about 3 seconds).
- **AC-3**: If the clipboard write fails, a note "Couldn't copy, here's the link" appears with the URL in a read only text field, already selected, so the user can copy it by hand.
- **AC-4**: Dismissing the share sheet (the `AbortError` rejection) shows no message and sends no analytics event. Any other `navigator.share` rejection falls back to the copy path (AC-2, AC-3).
- **AC-5**: On the mobile recipe screen, a Share icon sits on the hero photo beside the favorite heart and opens the native share sheet with the recipe name as title and the absolute web URL of the recipe in the app's current locale. If `EXPO_PUBLIC_SITE_URL` is unset or empty, the icon is not rendered.
- **AC-6**: On the web recipe page, a Print icon sits on the hero beside Share and calls `window.print()`. Mobile has no print action.
- **AC-7**: Printing the web recipe page (the Print icon, Ctrl+P, or the browser menu) produces a card with: the recipe name, the photo at a small size, the alcoholic status and glass chips, the credit line (submitted by, or the TheCocktailDB credit), the ingredients with measures exactly as currently shown on screen (unit and servings choice), the instructions, the notes sections, and the allergen section. It hides: the site header, nav and footer, the back button, the favorite, share and print icons, the rating, the flavor profile, the unit and servings controls, recommendations, comments, and any toast or banner. It prints dark text on a white background whatever the screen theme.
- **AC-8**: Every recipe page's `og:image` points to a generated 1200x630 PNG card for that recipe and locale: the drink photo on one side, the recipe name and the brand mark on the charcoal brand background, with the image `alt` set to the name shown on the card.
- **AC-9**: A recipe with no photo, or whose photo cannot be fetched or decoded, gets the same card with the placeholder glass in place of the photo. The card route still returns 200.
- **AC-10**: For locales whose `SHARE_IMAGE_LOCALE` maps to English (`hi`, `ja`, `ko`, `zh`), the card shows the recipe's `baseName` (English) in the English display font. Every other locale shows the localized name in that locale's display font.
- **AC-11**: A generated card is cached for one day per recipe and locale, then regenerated on the next request.
- **AC-12**: PostHog receives `recipe_shared` `{ recipe_id, method: "native_sheet" | "copy_link", platform: "web" | "ios" | "android" }` when a share completes (sheet resolved, or copy succeeded), and `recipe_printed` `{ recipe_id }` when the Print icon is pressed. Ctrl+P is not tracked.
- **AC-13**: Every new string is in every web locale file and every mobile locale file. The Share and Print icons have translated accessible labels ("Share {name}", "Print {name}").
- **AC-14**: The card route for an id that resolves to no live recipe returns 404. A hidden duplicate's page already redirects to its kept recipe (spec 0036), so shared links always point at a live recipe's card.

## Decision

**Chosen option**: Option 2: Feature detected share, a CSS print card, and a generated per recipe Open Graph card.

Web uses `navigator.share` when present, else the Clipboard API. Mobile uses React Native's built in `Share`. Print is a print stylesheet plus a Print icon. A `next/og` route renders one branded card per recipe and locale, cached for a day. No new database objects. One new mobile env var.

**Implementation skills**: `nextjs-app-router-patterns` (`wshobson/agents`, `.agents/skills/nextjs-app-router-patterns/`) · `tailwind-4-docs` (`lombiq/tailwind-agent-skills`, `.agents/skills/tailwind-4-docs/`) · `posthog-instrumentation` (`posthog/posthog-for-claude`, `.agents/skills/posthog-instrumentation/`) · `react-native-best-practices` (`callstackincubator/agent-skills`, `.agents/skills/react-native-best-practices/`)

## Feature design

**Data model sketch**: none. No tables, columns, or functions change. The card reads the existing recipe detail (`fetchRecipeDetail`: `id`, `name`, `baseName`, `imageUrl`).

**Surfaces**:

| Surface | Where | Inputs | Output | Auth | Key errors |
|---|---|---|---|---|---|
| `buildRecipeShareUrl(siteUrl, locale, recipe)` | `packages/shared/src/recipeShare.ts` (pure) | site URL, locale, `{ id, name, baseName }` | absolute URL `siteUrl + localizedPath(locale, "/recipes/" + buildRecipeSlugPath(...))` | none | none (pure) |
| Recipe card image | `apps/web/src/app/[locale]/recipes/[slug]/opengraph-image.tsx`, `generateImageMetadata` id `card` (type `params` as a Promise, per the installed Next docs), `revalidate = 86400`, Node runtime, no `generateStaticParams` (rendered on first request, then cached) | `locale`, `slug` route params; the id comes from `extractIdFromRecipeSlug(slug)` | 1200x630 PNG | public | 404 (`notFound()`) when the id is invalid or `fetchRecipeDetail` returns null. It never follows `fetchRecipeRedirect` |
| Card name helper | `recipeCardName(recipe, locale)` in `apps/web/src/lib/open-graph.ts` (beside `SHARE_IMAGE_LOCALE`), pure, tested | `{ name, baseName }`, locale | the name text for the card and its alt | n/a | n/a |
| Recipe page metadata | `recipes/[slug]/page.tsx` `generateMetadata` | existing | `openGraph.images` = `[{ url: "/{locale}/recipes/{canonical slug}/opengraph-image/card", width: 1200, height: 630, alt: recipeCardName(recipe, locale) }]` through `buildOpenGraph` overrides, replacing today's raw photo. The canonical slug comes from `buildRecipeSlugPath` | public | unchanged |
| Web share and print actions | `apps/web/src/recipes/recipe-share-actions.tsx` (client), rendered in `RecipeDetailHeader` beside `FavoriteToggle` | `recipe`, `shareUrl` (built on the server page and passed down) | share sheet, clipboard write, `window.print()` | none | `AbortError` (silent), other share error (copy fallback), clipboard error (manual copy note) |
| Mobile share action | `apps/mobile/src/recipes/recipe-share-button.tsx`, rendered in mobile `RecipeDetailHeader` beside the heart | `recipe`, app locale | `Share.share(...)` | none | share throws (log to Sentry, no UI) |
| Analytics builders | `packages/shared/src/analytics.ts` | see AC-12 | `buildRecipeSharedEvent`, `buildRecipePrintedEvent` | n/a | n/a |

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Web share | share `title` | `recipe.name` from the page's `RecipeDetail` (current locale) |
| Web share | share `url` | `buildRecipeShareUrl(SITE_URL, locale, recipe)`. `SITE_URL` comes from `apps/web/src/lib/site-url.ts` (`resolveSiteUrl(process.env)`) and `locale` from next-intl. The server page builds the URL and passes it to the client component as the `shareUrl` prop |
| Web share | which path (sheet vs copy) | `typeof navigator.share === "function"` at click time |
| Mobile share | site URL | `resolveMobileSiteUrl(process.env.EXPO_PUBLIC_SITE_URL)` in shared: trimmed, trailing slash removed, `null` when empty. The env var is read with that literal expression at the call site, because Expo only inlines literal `process.env.EXPO_PUBLIC_*` references |
| Mobile share | locale in the URL | the app's current i18next language, which is always a member of `SUPPORTED_LOCALES` (mobile ships all of them) |
| Mobile share | payload per OS | iOS: `{ url, title: name }`. Android: `{ message: "{name}\n{url}", title: name }` (Android ignores `url` and uses `title` only as the dialog title) |
| Card | recipe data | `fetchRecipeDetail(supabasePublic, id, locale)` with the requested locale. It returns both `name` (localized) and `baseName` (English) |
| Card | name text | `recipeCardName`: `recipe.baseName` when `SHARE_IMAGE_LOCALE[locale] === "en"` and `locale !== "en"`, else `recipe.name` |
| Card | font | `DISPLAY_FONT_FILES[DISPLAY_FONT_BY_LOCALE[SHARE_IMAGE_LOCALE[locale]]]` (same as the site card), read from `src/assets/fonts`. That folder is added to `outputFileTracingIncludes` for this route so the fonts ship with the on demand function on Vercel |
| Card | photo bytes | the hero `recipe.imageUrl`, fetched only when it passes the host allowlist (see Key invariants). `image/jpeg` and `image/png` are passed to `<img src>` as a base64 data URI. `image/webp` (our bucket, spec 0041) is converted with `sharp(...).jpeg()` first, because `ImageResponse` cannot draw WebP. Any other content type gets the placeholder |
| Card | layout | left: the photo at 630x630, `objectFit: "cover"`. Right: the charcoal panel (`colors.dark.bg`) with the name in `colors.dark.text`, display font, 72px for names up to 24 characters and 56px beyond that, at most 3 lines, then an ellipsis. Bottom right: the glass mark SVG (from the site card) at 56px plus `BRAND_NAME` in `colors.dark.textMuted` at 36px. A 16px `colors.dark.accent` bar along the bottom edge, as on the site card |
| Card | placeholder | the same layout with the left 630x630 area filled with `colors.dark.surface` (or the nearest surface token) and the glass mark SVG centered at 240px in `colors.dark.accent` |
| Card | alt | `recipeCardName(recipe, locale)` |
| Print | measures shown | the live DOM of `RecipeMeasures` (whatever the unit and servings state is when printing) |
| Print | colors | one global `@media print` block in the web global CSS that sets the theme's CSS color variables to the light theme tokens and the page background to white |
| Analytics | `platform` | web: the literal `"web"`; mobile: `Platform.OS` (`"ios"` or `"android"`) |
| Analytics | `method` | which path ran: `navigator.share` or RN `Share` is `native_sheet`, and a clipboard write is `copy_link` (including the fallback copy after a non abort share error). On iOS the event is sent only on `sharedAction` |

**Key invariants**:
- The card route fetches only the `imageUrl` stored on the recipe row, never a URL from the request. Because user submitted recipes can store hotlinks (spec 0064), it also fetches only `https:` URLs whose host matches an entry in `next.config.ts` `images.remotePatterns` (export that list once and reuse it), and stops reading after 5 MB. This blocks SSRF (making the server fetch an address an attacker picks). A URL that fails the check gets the placeholder.
- The card route never throws on a bad photo. A disallowed host, a fetch error, a non 2xx response, an unknown content type, an oversized body, or a decode error all fall through to the placeholder layout (AC-9).
- A photo fetch has a 3 second timeout (`AbortSignal.timeout(3000)`) so a slow image host can't stall a link preview.
- Shared URLs are always the canonical slug path (`buildRecipeSlugPath`), never the URL the user happened to land on.
- Print rules live only in CSS: `print:hidden` on each element in the AC-7 hide list (including the unit and servings controls inside `RecipeMeasures`), `print:` sizing that caps the photo at 6 cm wide, and the global `@media print` color block. No print specific React state.
- Share logic is a pure decision, `pickShareMethod(hasNativeShare: boolean): "native_sheet" | "copy_link"`, plus edge effects, so it can be unit tested without a browser.
- `navigator.share` and `navigator.clipboard.writeText` are called synchronously inside the click handler, with nothing awaited before them, because browsers only allow both during a user gesture. The share URL is a prop, not computed asynchronously on click.
- The "Link copied" and copy failure messages render in one `role="status"` element mounted inside `recipe-share-actions.tsx`. Its 3 second hide timer is cleared on unmount and restarted on each click.

**Security model**: everything here is public recipe data that the recipe page already serves to anonymous visitors. Share and print need no session, so guests can use them. The card route is public and read only, and the one day cache bounds how much image generation it can trigger. Its only outbound fetch is the allowlisted, size capped photo fetch (see Key invariants). Nothing personal is shared or logged: the analytics properties are a recipe id, a method, and a platform.

**Configuration required**:
- `EXPO_PUBLIC_SITE_URL`: the public web origin mobile builds share links to (for example the production domain). Set it per EAS profile in `apps/mobile/eas.json` and in `apps/mobile/.env` for dev. When it's empty, the mobile Share icon is hidden (AC-5).
- `sharp` becomes a direct dependency of `apps/web`, for the WebP to JPEG conversion in the card route. It's already used by `packages/import-job` and installed with Next.

**Critical test scenarios**:
- Happy path, web sheet: with `navigator.share` stubbed, clicking Share calls it with `{ title: name, url: canonical absolute URL }` and sends `recipe_shared` `native_sheet`, verifies **AC-1**, **AC-12**
- Copy fallback: without `navigator.share`, clicking copies the URL and shows "Link copied", verifies **AC-2**
- Clipboard denied: `writeText` rejects, so the manual copy field appears holding the URL, verifies **AC-3**
- Cancel: `navigator.share` rejects with `AbortError`, so there's no message and no event, verifies **AC-4**
- Share URL builder: `buildRecipeShareUrl` for `en` (no prefix per `localizedPath`), `fr`, and `zh`, and trailing slash trimming, verifies **AC-1**, **AC-5**
- Mobile: env empty means no icon. Env set means `Share.share` gets the per OS payload, verifies **AC-5**
- Print: in print emulation, nav, comments, recommendations, rating, flavor profile, and the icons are hidden. Measures match a scaled on screen state, verifies **AC-7**
- Card: a TheCocktailDB JPEG, a bucket WebP, a null `imageUrl`, a 404 photo, an `imageUrl` on a host outside the allowlist, and an unknown id each give the photo card, photo card, placeholder card, placeholder card, placeholder card (with no fetch made), and 404 respectively, verifies **AC-8**, **AC-9**, **AC-14**
- Card in `ja` shows `baseName` in the English font, verifies **AC-10**
- Metadata: the recipe page `og:image` is the card URL, not the raw photo (update `route-metadata.test.ts`), verifies **AC-8**

## Build plan

Ordered as a Tracer Bullet: one thin web thread from the shared URL builder to a working share, then thickened segment by segment, with mobile last because it reuses every shared piece.

1. **Thin thread (web share)**: `packages/shared/src/recipeShare.ts` with `buildRecipeShareUrl`, `resolveMobileSiteUrl`, and `pickShareMethod` (pure, with tests beside them), exported from the barrel. `recipe-share-actions.tsx` with the Share icon on the web hero beside the heart, `navigator.share` or clipboard copy, the "Link copied" live region, and `en` strings. `SITE_URL` passed from the page. Satisfies **AC-1**, **AC-2**
2. **Web share states and strings**: `AbortError` silence, other errors fall back to copy, the manual copy field, accessible labels, and the keys in every `apps/web/messages/*.json`. Satisfies **AC-3**, **AC-4**, **AC-13**
3. **Print**: the Print icon calling `window.print()`, `print:hidden` across the layout and recipe components (the AC-7 hide list), the 6 cm photo cap, the global `@media print` light color block, and strings. Satisfies **AC-6**, **AC-7**, **AC-13**
4. **Recipe card**: `recipeCardName` with tests, the exported remote image host allowlist, and `recipes/[slug]/opengraph-image.tsx` (Node runtime, `revalidate = 86400`, `generateImageMetadata` id `card`, no `generateStaticParams`). It includes the allowlisted photo fetch with the timeout and 5 MB cap, the WebP to JPEG step through `sharp`, the layout and placeholder from Value sourcing, and 404 for an unknown recipe. Add `src/assets/fonts` to `outputFileTracingIncludes`. Point the recipe page `openGraph.images` at the card URL with explicit size and alt, and update `route-metadata.test.ts`. Satisfies **AC-8**, **AC-9**, **AC-10**, **AC-11**, **AC-14**
5. **Analytics**: `recipeShared` and `recipePrinted` in `ANALYTICS_EVENT_NAMES`, builders with tests in `analytics.ts`, and the web call sites. Satisfies **AC-12**
6. **Mobile share**: `EXPO_PUBLIC_SITE_URL` in `eas.json` profiles and `.env`, `recipe-share-button.tsx` on the mobile hero beside the heart (hidden when the URL is null), RN `Share.share` with the per OS payload, `recipe_shared` with `Platform.OS` (Android reports `native_sheet` on any close, see Consequences), and strings in every `apps/mobile/src/i18n/locales/*.json`. Satisfies **AC-5**, **AC-12**, **AC-13**

## Consequences

**Positive**:
- Shared links look like the app in every chat (branded, correct crop) and keep working for recipes without a photo.
- No schema, RLS, or Edge Function changes, so the risk sits entirely in UI and one cached route.
- The pure share helpers live once in `packages/shared`, so both apps build the same URL.

**Negative / tradeoffs**:
- `recipe_shared` on Android over counts. RN `Share` on Android resolves `sharedAction` even when the user dismisses the sheet, so Android shares can't be told apart from cancels.
- The card route costs image generation on Vercel (one render per recipe, locale, and day, only when a link is previewed) plus a photo fetch. Chat apps cache previews on their side, so an edited recipe can show an old card in an old chat for a long time whatever our cache does.
- `hi`, `ja`, `ko`, and `zh` users share cards with English names, which matches the site card but not the page they shared.
- Print styles touch shared components (layout, header, comments), so later edits to those components need to keep the `print:` rules in mind.
- `sharp` is now a direct web dependency, a native binary that has to match Vercel's runtime.

**Neutral**:
- Mobile share links open the web page in a browser. Opening them in the app (universal links or app links) is out of scope.
- Desktop Safari and Edge get the system share sheet, not a copy, because detection is by capability and not by device.
- In mocktails only mode, a non mocktail recipe hides its whole body (spec 0063), Share and Print included, so no new rule is needed there.

## Follow-up

- [ ] Universal links / Android app links so a shared link opens the mobile app when it's installed (needs `associatedDomains`, `intentFilters`, and the well known files on web). Separate decision.
- [ ] Set the real `EXPO_PUBLIC_SITE_URL` value in each EAS profile before the mobile build ships (the value is the engineer's to supply).

## Rationale

Reasoning and options: see [rationale.md](rationale.md).
