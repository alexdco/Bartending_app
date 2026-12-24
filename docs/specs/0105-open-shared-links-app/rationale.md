# 0105 rationale: open shared recipe links in the mobile app

## Context

Spec 0071 added a Share button on web and mobile. Every shared link is a web URL, `https://cocktailist-five.vercel.app/<locale>/recipes/<slug>-<uuid>`, sometimes with `?mocktail=1` (spec 0076). Today that link always opens a browser, even on a phone with Cocktailist installed. Spec 0071 left opening links in the app out of scope, and feature 120 picks it up. Its done line: a shared recipe link opens the installed app on iOS and Android, and still opens the web page when the app is not installed.

The forces: the web and app paths differ (`/<locale>/recipes/<slug>-<uuid>` on web, `/recipe/[id]` in Expo Router), so something must translate. Three hosts serve the same Vercel deployment: `cocktailist-five.vercel.app` (what every build shares today), plus `cocktailist.bar` and `www.cocktailist.bar` (owned by you, live, neither redirecting to the other). Links already sent on the vercel.app host must keep working after a future domain move. Every build profile uses the same bundle id, `com.cocktailist.app`. The setup is Windows only, so iOS can't be checked on a device locally (the same constraint as specs 0102 and 0104). The app already handles custom scheme deep links (`cocktailist://auth/callback`, bar invites), which must not break. Analytics must not send anything before the age gate is confirmed (spec 0037).

Without a decision, a share from one user to another lands the recipient in a browser tab, where they have no pantry match, no favorites, and no make mode, even though the app is one tap away.

## Options considered

### Option 1: Platform app links with a native intent rewrite

iOS universal links and Android App Links on the three existing hosts. The web serves `apple-app-site-association` and `assetlinks.json`. The app declares the hosts and a recipe path pattern, and Expo Router's `+native-intent.tsx` rewrites the incoming web URL to `/recipe/{id}`.

**Pros**:
- Built into both platforms, with no vendor and no new service. When the app isn't installed, it falls back to the existing web page with no extra work.
- The links people already share become app links, with nothing to change in the share flow.
- The rewrite is one pure function, testable in vitest.

**Cons**:
- Verification fails silently: a wrong or stale file just opens the browser. Apple's CDN caching makes fixes slow to show.
- It needs a native build and manual credentials (Team ID, fingerprints).

### Option 2: Platform app links with mirror routes in the app

The same platform claims, but instead of `+native-intent`, the app adds a route file shaped like the web path (`src/app/[locale]/recipes/[slug].tsx`) that redirects to `/recipe/{id}`.

**Pros**:
- It uses ordinary route files that the team already knows, with no special file.

**Cons**:
- It adds a fake screen to typed routes and the spec 0102 route test, and a dynamic `[locale]` segment at the root can swallow other paths.
- It flashes a redirect screen before the recipe, and it puts an extra entry in the history, so back behaves oddly.

### Option 3: Custom scheme links or a link service

Share `cocktailist://recipe/<id>` directly, or route shares through a hosted deep link service that detects the app.

**Pros**:
- A custom scheme needs no domain verification and already works in the app.
- A link service adds deferred deep linking (opening the recipe after a fresh install).

**Cons**:
- Custom scheme links aren't clickable in many apps, show nothing useful without the app, and break the web fallback and the OG previews from spec 0071.
- A link service is a new vendor, with its own cost, privacy surface, and shutdown risk (Firebase Dynamic Links already shut down). It also changes every shared URL.

## Rationale

Option 1 meets the done line with the fewest moving parts. The links people already share become app links, the web fallback is the existing page (AC-3 costs nothing), and no vendor joins the stack. Its main risk, silent verification failure, is answered in the build: the files come from tested builders, they return `404` instead of a partial body, a drift test keeps `app.json` in step with the shared host list, and the tracer step proves one host live on a device before thickening.

Option 2 gets the same platform behavior but pays for it in the navigation work specs 0102 and 0104 just settled (route tests, back behavior). `+native-intent` is the place Expo Router provides for exactly this rewrite. Option 3 trades the web fallback and link previews for capabilities (deferred deep linking) that nobody has asked for.

Choices made in the conversation: claim all three hosts, so links already sent on vercel.app keep working after a domain move; recipe pages only, matching the one page with a Share button; keep the app's own language rather than the link's; send one `recipe_link_opened` event; keep moving the share host to `cocktailist.bar` out of this feature, because it is an SEO decision; hold the IDs as constants in `packages/shared`; prove Android live now and iOS in the feature 118 pass; reuse the recipe screen's existing states for bad links, with Home as the backstop and never a bounce to the browser; leave web promotion (Smart App Banner) as a follow up until the store listings exist.

One adjustment from the conversation: you picked constants with "a placeholder that fails a test until you paste the real values". A test that fails on main would turn every CI run and every teammate's `pnpm test` red, for a value only you can supply. So the spec makes the unset state safe instead: the file returns `404`, a format test checks the values once they are set, and pasting them is a Follow-up gating build step 1's live proof. Say so if you would rather have the failing test.

## Cross check (2026-12-24)

A read only review on a second model found nine gaps, and you chose to apply every recommended fix. The main one: the first draft sent the analytics event from the recipe screen, gated on a second `useAgeGate()` call. That hook keeps its own state in each component that calls it, so the screen would never see the user tap Yes, and the event would never fire on a fresh install. The fix is a pending link store that the root layout sends. The other fixes: an exact path prefix per locale instead of a wildcard that crossed slashes; Home on a bad link even on a warm start; a push from recipe A to recipe B; an Android 12+ emulator and the re-verify step; Apple enrollment and plain `applinks:` entries; uuids accepted in any case; bare paths accepted by the parser; and a redeploy after pasting the IDs.

## Evidence from the repo

- `packages/shared/src/recipeShare.ts`: `buildRecipeShareUrl` always writes `/<locale>/recipes/<slug>-<uuid>` (`localizedPath` always prefixes the locale).
- `packages/shared/src/seo.ts`: `extractIdFromRecipeSlug` matches the trailing uuid, so non canonical slugs resolve.
- `apps/mobile/src/recipes/recipe-share-button.tsx`: appends `?mocktail=1`, and notes that mobile avoids React Native's partial `URL` support.
- `apps/web/src/proxy.ts`: the matcher `"/((?!api|_next|_vercel|.*\\..*).*)"` skips dotted paths, so `/.well-known/*` is never locale redirected.
- `apps/mobile/app.json`: scheme `cocktailist`, bundle id and package `com.cocktailist.app`, no `associatedDomains` or `intentFilters` yet. `src/app/+native-intent.tsx` does not exist.
- `apps/mobile/src/analytics/posthog-client.ts`: `track` is a no op until `initAnalytics()` runs, which the root layout calls only once age is confirmed. `initAnalytics` is idempotent.
- Live check on 2026-12-24: `https://cocktailist.bar/` and `https://www.cocktailist.bar/` both answer `307` to `/en` through the app's proxy (same deployment), and `/.well-known/apple-app-site-association` on vercel.app returns `404`.
