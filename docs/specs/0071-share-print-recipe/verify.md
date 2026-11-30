# Verify: Share and print a recipe · spec 0071 · updated 2026-11-30
_Steps derived from spec 0071 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual

### Web share (run in a Chromium desktop browser with no `navigator.share`, and on a phone or Safari with it)
- [x] Open `/en/recipes/<any recipe>` → a Share icon and a Print icon sit on the hero photo, left of the heart → AC-1, AC-6
- [ ] Phone or Safari: tap Share → the system share sheet opens with the recipe name as title and `https://<site>/en/recipes/<canonical slug>` as the link → AC-1
- [x] Open the page through a non canonical slug (`/en/recipes/wrong-name-<id>`), it redirects, then share → the link is the canonical slug → AC-1 (Key invariants)
- [x] Desktop Chromium: click Share → the clipboard holds the canonical URL and "Link copied" shows, then disappears after about 3 seconds; a screen reader announces it politely → AC-2
- [x] Block clipboard access (site settings → Clipboard → Block), click Share → "Couldn't copy, here's the link" with a read only field holding the URL, already selected → AC-3
- [ ] Phone: open the share sheet and dismiss it → no message, no `recipe_shared` event in PostHog → AC-4
- [x] Switch to `/fr/...` and `/zh/...`, share → the URL has the `fr` or `zh` segment, and the zh slug uses the English name → AC-1 (value source: locale from next-intl, slug from `buildRecipeSlugPath`)
- [x] Hover each icon with a screen reader or inspect: labels read "Share <name>" and "Print <name>", translated in every locale (try `ru`: "Поделиться: <name>") → AC-13

### Print (Chrome print preview, with the site in dark theme)
- [x] Click Print → the print dialog opens → AC-6
- [x] In the preview: name, a small photo (about 6 cm wide), alcoholic status and glass chips, the credit line, ingredients with measures, instructions, notes sections, allergens → AC-7
- [x] In the preview none of these show: site header and nav, footer, back button, heart/share/print icons, rating, flavor profile, unit chips, Add to pantry and shopping list buttons, recommendations, comments, the consent banner → AC-7
- [x] Switch the unit to ml, then press Ctrl+P → the printed measures are in ml (value source: the live `RecipeMeasures` state) → AC-7
- [x] Enter 8 servings in the batch panel, print → the batch heading and its scaled lines print, its controls don't; clear servings and print again → no batch panel at all → AC-7
- [x] With the dark theme on screen, the preview shows dark text on white → AC-7 (value source: the `@media print` block in `theme.generated.css`)

### Recipe preview card
- [x] `curl -I /en/recipes/<slug>/opengraph-image/card` → 200, `image/png`; the image is 1200x630, photo left, name and brand on charcoal → AC-8
- [x] View the page source → `og:image` is that card URL with width 1200, height 630, and `og:image:alt` = the card name → AC-8
- [x] A recipe with no photo (e.g. Picasso Martini, `108817aa-dec4-419e-ae45-7f27594fd416`) → 200 with the placeholder glass → AC-9
- [x] A recipe whose photo is in our bucket (WebP, e.g. Alchimia Cocktail `1534b5e8-3119-425d-ab1f-c1c5fd67a8b0`) → the photo shows (converted from WebP) → AC-9 (value source: photo bytes)
- [x] `/ja/recipes/<negroni slug>/opengraph-image/card` → the English name in Fraunces; `/ru/...` → the Russian name in Lora → AC-10 (value source: `recipeCardName`, font from `SHARE_IMAGE_LOCALE`)
- [ ] On a production build, request a card twice → the second is served from cache (`x-nextjs-cache: HIT`), and it regenerates after a day → AC-11
- [x] `/en/recipes/x-00000000-0000-4000-8000-000000000000/opengraph-image/card` → 404 → AC-14
- [ ] After a Vercel deploy, request a card for a locale never built before → 200 (the fonts shipped with the function through `outputFileTracingIncludes`) → AC-8

### Analytics (PostHog live events)
- [ ] Web: share through the sheet → `recipe_shared` `{ recipe_id, method: "native_sheet", platform: "web" }`; through copy → `method: "copy_link"`; Print icon → `recipe_printed` `{ recipe_id }`; Ctrl+P → nothing → AC-12
- [ ] iOS: share and complete → one `recipe_shared` with `platform: "ios"`; dismiss → no event → AC-12
- [ ] Android: share → `recipe_shared` with `platform: "android"` (Android also reports a dismissal as shared, a known over count) → AC-12

### Mobile share
- [ ] Open a recipe in the app → a Share icon sits left of the heart on the hero → AC-5
- [ ] iOS: tap it → the share sheet carries the link `https://cocktailist-five.vercel.app/<app locale>/recipes/<canonical slug>` → AC-5 (value source: `EXPO_PUBLIC_SITE_URL`)
- [ ] Android: tap it → the shared text is "<name>" then the link on the next line → AC-5 (value source: per OS payload)
- [ ] Switch the app to Español, share → the link has `/es/` → AC-5 (value source: the app's i18next language)
- [ ] Start a dev build with `EXPO_PUBLIC_SITE_URL` empty → no Share icon → AC-5
- [ ] Screen reader: the icon reads "Share <name>" in the app language → AC-13

## Commands
- [x] `pnpm exec vitest run packages/shared/src/recipeShare.test.ts packages/shared/src/analytics.test.ts` → all pass → AC-1, AC-2, AC-4, AC-5, AC-12
- [x] `pnpm exec vitest run apps/web/src/recipes/recipe-card-photo.test.ts apps/web/src/lib/remote-image-patterns.test.ts apps/web/src/lib/open-graph.test.ts apps/web/src/app/route-metadata.test.ts` → all pass → AC-8, AC-9, AC-10, Key invariants (SSRF allowlist)
- [x] `pnpm exec vitest run apps/web/src/app/theme.generated.test.ts apps/web/src/i18n apps/mobile/src/i18n` → all pass → AC-7, AC-13
- [x] `pnpm --filter web typecheck && pnpm --filter mobile typecheck` → clean

## Acceptance-criteria coverage
- AC-1 web share sheet, canonical URL, locales · AC-2 copy and "Link copied" · AC-3 manual copy field · AC-4 dismiss is silent · AC-5 mobile share, env, locale, per OS payload · AC-6 Print icon · AC-7 print preview steps · AC-8 card and og:image · AC-9 placeholder and WebP · AC-10 ja and ru cards · AC-11 cache · AC-12 analytics events · AC-13 labels in every locale · AC-14 unknown id 404
