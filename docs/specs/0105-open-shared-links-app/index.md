# 0105. Open shared recipe links in the mobile app

**Date**: 2026-12-24
**Status**: In Progress
**Amended**: 2026-12-29, by [spec 0110](../0110-community-creator-pages/index.md): creator pages (`/<locale>/creators/<publicId>`) are claimed beside recipe pages (AC-4, AC-5, AC-12).

## Summary

When someone taps a shared recipe or creator link and has Cocktailist installed, the link should open the app on that recipe or creator page instead of the browser. We do this with the platform's own link claiming: iOS universal links and Android App Links (the phone checks a small file on our website to prove the app and the site belong together). The app claims recipe pages and, since spec 0110, creator pages, on all three hosts that serve the site, and rewrites each web path into its own recipe or creator screen. When the app is not installed, nothing changes: the web page opens as it does today.

## Requirements

**User stories**:
- As someone who received a recipe link, I want it to open in the Cocktailist app I already have, so I get the app's pantry, favorites, and make mode instead of a browser tab.
- As someone without the app, I want the same link to keep opening the web recipe page.
- As the product owner, I want to know how often shared links bring people into the app.

**Acceptance criteria**:
- **AC-1**: On Android 12 or later (API 31+), with a build that carries this config installed (signed by a key listed in `assetlinks.json`), tapping `https://<host>/<locale>/recipes/<slug>-<uuid>` in another app (Messages, Gmail, Chrome's address bar does not count) opens the Cocktailist app on that recipe, for each of the three hosts `cocktailist.bar`, `www.cocktailist.bar`, and `cocktailist-five.vercel.app`. `adb shell pm get-app-links com.cocktailist.app` shows all three hosts as `verified`.
- **AC-2**: On iOS, the same link opens the app on that recipe (a creator link, on that creator's screen). Until the feature 118 iPhone (or EAS development build) pass, this is checked by the iOS config test (AC-12) and the live file check (AC-4); the on device row in `verify.md` is marked **(iOS)**.
- **AC-3**: With the app not installed, the link opens the web recipe or creator page exactly as today. No web page, redirect, or banner changes.
- **AC-4**: On each of the three hosts, `GET /.well-known/apple-app-site-association` and `GET /.well-known/assetlinks.json` return `200`, `Content-Type: application/json`, with no redirect. The Apple file lists `appIDs: ["<APPLE_TEAM_ID>.com.cocktailist.app"]` with one `/<locale>/recipes/*` and one `/<locale>/creators/*` component per supported locale; the Android file lists package `com.cocktailist.app` with every fingerprint in `ANDROID_CERT_FINGERPRINTS`. While the Team ID is unset (or the fingerprint list is empty), that file returns `404` rather than a broken body.
- **AC-5**: Only recipe pages and creator pages (spec 0110 AC-16) are claimed. On the same hosts, `/<locale>` (home), `/<locale>/learn/...`, `/<locale>/quizzes/...`, `/<locale>/c/...`, `/<locale>/service/invite...`, a nested path such as `/<locale>/learn/recipes/...` or `/<locale>/learn/creators/...`, and every other path keep opening in the browser. The claim is an exact `/<locale>/recipes/` prefix and an exact `/<locale>/creators/` prefix for each of the nine `SUPPORTED_LOCALES`, never a wildcard first segment.
- **AC-6**: The link's locale segment is ignored for display. The app keeps its own language: a `/fr/recipes/...` link opened in an app set to English shows the recipe in English.
- **AC-7**: A link ending in `?mocktail=1` opens the recipe with the mocktail version on (spec 0076). Any other query parameter is dropped.
- **AC-8**: A claimed link whose last segment ends in a valid uuid (any letter case, lowercased before routing) opens `/recipe/{uuid}`, so the screen's existing states apply: not found, the hidden duplicate redirect (spec 0036), and the mocktails only notice (spec 0063). A claimed link with no trailing uuid, or whose first segment is not a supported locale, opens Home, including when the app was already open on another screen (it jumps to Home). The app never hands the link back to the browser. Spec 0110: a claimed creator link with a supported locale and a last segment matching `CREATOR_PUBLIC_ID_PATTERN` (`packages/shared/src/creatorPublicId.ts`) opens `/creator/{publicId}`. The id is matched exactly and never lowercased, as on web, so an uppercase id opens Home. Any other creator shaped link opens Home. An unknown or hidden id gets the creator screen's own not found state (spec 0110 AC-3).
- **AC-9**: Cold start (app closed): the recipe shows with Home beneath, and back lands on Home (spec 0102 anchor). Warm start (app open on any screen): the recipe is pushed over that screen, and back returns to it. This holds even when that screen is another recipe: with recipe A open, a link to recipe B pushes B, and back returns to A. On an install that has not confirmed age, the age gate covers the recipe first, then the recipe shows once the user confirms. A creator link behaves the same way: `/creator/{publicId}` with Home beneath on a cold start, pushed over the open screen on a warm start, and under the age gate until it is confirmed.
- **AC-10**: Every existing deep link still works unchanged: `cocktailist://auth/callback` (password reset, spec 0037), the bar invite links, `cocktailist://recipe/<id>`, and the `exp://` development links. The app's own creator route passes through too: a bare `/creator/<id>` path and `cocktailist://creator/<id>` (spec 0110).
- **AC-11**: Each opened shared recipe link sends one PostHog event `recipe_link_opened` with `recipe_id` (the lowercased uuid from the link, even if the screen then redirects to a kept duplicate) and `platform` (`ios` or `android`). It is sent only once age is confirmed (spec 0037 AC-15): on a fresh install it goes out right after the user taps Yes. It is never sent in builds with analytics disabled (spec 0060), and never for links that land on Home. Creator links send no link opened event under this spec; a creator link event would be a spec 0110 decision.
- **AC-12**: A vitest test fails when the hosts in `app.json` (`ios.associatedDomains` and the Android intent filter) differ from `SHARED_LINK_HOSTS`, when the Android `pathPrefix` list differs from `sharedAppLinkPathPrefixes(SUPPORTED_LOCALES)` (the recipe prefixes, then the creator prefixes; the Apple file's components are built from the same list), or when any EAS profile's `EXPO_PUBLIC_SITE_URL` host is not in `SHARED_LINK_HOSTS`.

## Decision

**Chosen option**: Option 1: Platform app links on the existing web hosts, with a native intent rewrite.

The app claims `/<locale>/recipes/*` and (spec 0110) `/<locale>/creators/*` on `cocktailist.bar`, `www.cocktailist.bar`, and `cocktailist-five.vercel.app` through iOS `associatedDomains` and an Android `autoVerify` intent filter. The web serves both association files from route handlers built from pure, tested builders in `packages/shared`. The mobile `src/app/+native-intent.tsx` file rewrites each incoming web URL to `/recipe/{id}` or `/creator/{publicId}` through one shared parser.

**Implementation skills**: `react-native-best-practices` (`callstackincubator/agent-skills`, `.agents/skills/react-native-best-practices/`) · `nextjs-app-router-patterns` (`wshobson/agents`, `.agents/skills/nextjs-app-router-patterns/`) · `vitest` (`antfu/skills`, `.agents/skills/vitest/`) · `posthog-instrumentation` (`posthog/posthog-for-claude`, `.agents/skills/posthog-instrumentation/`)

Decisions made while writing (the pick, why, and the runner up):
- **Association files come from route handlers, not static files in `public/`.** The Apple file has no extension, so a static copy would need a `next.config` header rule to get `application/json`, and its content would be untested JSON. Route handlers return JSON from the tested builders and can return `404` while the IDs are unset (AC-4). Runner up: static files plus a header rule.
- **The IDs are constants in `packages/shared`, not env vars** (your pick). They are public by design (both files publish them). Unset values make the file `404`, not a failing test, so CI stays green until you paste them. A format test checks them once they are set.
- **Keep `app.json` static.** Don't convert to `app.config.ts`; the hosts are fixed literals, and the AC-12 drift test catches a mismatch. Runner up: `app.config.ts` importing `SHARED_LINK_HOSTS`. It is more correct, but it moves the whole Expo config into code for three strings.
- **The Apple file uses the modern `components` format only** (iOS 13 and later; Expo 57's iOS minimum is well above that). No legacy `paths` key.
- **The parser avoids React Native's `URL`.** It splits the string by hand, like `withMocktailQuery` already does, because React Native's `URL` support is partial.
- **The analytics event goes through a pending link store that the root layout sends.** `redirectSystemPath` calls `notePendingLinkOpen(id)` in `apps/mobile/src/analytics/pending-link-open.ts` (one module slot, at the I/O edge beside the PostHog client's own module state). The root layout runs `flushPendingLinkOpen()` in its existing age confirmed effect, right after `initAnalytics()`, and also on each new note while age is already confirmed. The flush sends the event and clears the slot. So the event fires once per link open, keyed to the link's own id, on cold, warm, and fresh install starts. It is unaffected by the duplicate redirect, and needs no route parameter. Runner up: a `via=link` parameter plus an effect in the recipe screen. That fails because `useAgeGate()` holds its own state in each component that calls it, so a copy in the screen never sees the user tap Yes. It also double fires after the duplicate redirect.
- **The claims are an exact prefix per locale, never a wildcard.** Apple `components` `*` and Android `pathPattern` `.*` both cross slashes, so `/*/recipes/*` would also claim `/en/learn/recipes/x`. `sharedRecipePathPrefixes(SUPPORTED_LOCALES)` gives `/en/recipes/` and so on, for all nine supported locales (not just the launched ones, so launching a locale needs no native build). The Apple file builds its components from it, and `app.json` repeats it as literals, guarded by the AC-12 test. Spec 0110 adds `sharedCreatorPathPrefixes(SUPPORTED_LOCALES)` (`/en/creators/` and so on) the same way, and `sharedAppLinkPathPrefixes` joins the two lists for the Apple file and the AC-12 test. Runner up: the single wildcard pattern, which is shorter but over claims.

## Feature design

**Data model sketch**: No schema change. The only new data is code constants in `packages/shared/src/appLinks.ts`:

| Constant | Type | Value |
|---|---|---|
| `SHARED_LINK_HOSTS` | `readonly string[]` | `["cocktailist.bar", "www.cocktailist.bar", "cocktailist-five.vercel.app"]` |
| `APPLE_TEAM_ID` | `string \| null` | `null` until you paste the 10 character Team ID |
| `ANDROID_CERT_FINGERPRINTS` | `readonly string[]` | `[]` until you paste the SHA-256 of the Play App Signing key and of the EAS upload keystore |
| `sharedRecipePathPrefixes(locales)` | pure function, `readonly string[]` | `"/<locale>/recipes/"` for each locale in `SUPPORTED_LOCALES` (Apple components append `*`) |
| `sharedCreatorPathPrefixes(locales)` | pure function, `readonly string[]` | `"/<locale>/creators/"` for each locale (spec 0110) |
| `sharedAppLinkPathPrefixes(locales)` | pure function, `readonly string[]` | the recipe prefixes, then the creator prefixes: every path the app claims |

The bundle id and package come from the existing `BRAND_BUNDLE_ID` (`com.cocktailist.app`, spec 0037).

**State transitions**: None.

**API surface**:

| Surface | Where | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `GET /.well-known/apple-app-site-association` | `apps/web/src/app/.well-known/apple-app-site-association/route.ts` (`dynamic = "force-static"`) | none | `{ applinks: { details: [{ appIDs: ["<TEAM>.com.cocktailist.app"], components: [{ "/": "/en/recipes/*" }, ...one per supported locale, then { "/": "/en/creators/*" }, ...one per supported locale] }] } }`, `application/json` | public | `404` while `APPLE_TEAM_ID` is null |
| `GET /.well-known/assetlinks.json` | `apps/web/src/app/.well-known/assetlinks.json/route.ts` (`dynamic = "force-static"`) | none | `[{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: "com.cocktailist.app", sha256_cert_fingerprints: [...] } }]` | public | `404` while the list is empty |
| `buildAppleAppSiteAssociation(teamId, bundleId, prefixes)` | `packages/shared/src/appLinks.ts` (pure) | strings, `sharedAppLinkPathPrefixes(SUPPORTED_LOCALES)` | the Apple object above | none | none (pure) |
| `buildAssetLinks(packageName, fingerprints)` | same (pure) | string, `readonly string[]` | the Android array above | none | none (pure) |
| `parseSharedRecipeLink(url, hosts)` | same (pure, total, never throws) | incoming string, `SHARED_LINK_HOSTS` | `null` (not ours, pass through) · `{ kind: "home" }` · `{ kind: "recipe", id, mocktail }` · `{ kind: "creator", publicId }` (spec 0110) | none | none |
| `toAppPath(target)` | same (pure) | a parser result | `"/"`, `"/recipe/{id}"` plus `?mocktail=1` when set, or `"/creator/{publicId}"` | none | none |
| `redirectSystemPath({ path, initial })` | `apps/mobile/src/app/+native-intent.tsx` | the system URL (a full URL, or a bare path) | parser `null` → `path` unchanged; `recipe` → `notePendingLinkOpen(id)`, then `toAppPath(result)`; `creator` → `toAppPath(result)`, no event; `home` → `"/"` | none | none: the parser is total |
| `notePendingLinkOpen(id)` / `flushPendingLinkOpen()` | `apps/mobile/src/analytics/pending-link-open.ts` | a lowercased uuid | flush: one `track(recipe_link_opened)` when the client is started, then the slot clears; a newer note replaces an unsent one | none | flush with no client keeps the slot for the next flush |
| iOS claim | `apps/mobile/app.json` `ios.associatedDomains` | none | `["applinks:cocktailist.bar", "applinks:www.cocktailist.bar", "applinks:cocktailist-five.vercel.app"]` | none | none |
| Android claim | `apps/mobile/app.json` `android.intentFilters` | none | one filter: `action: "VIEW"`, `autoVerify: true`, `category: ["BROWSABLE", "DEFAULT"]`, `data` with `scheme: "https"`, each host, and a `pathPrefix` for each entry of `sharedAppLinkPathPrefixes(SUPPORTED_LOCALES)` | none | an unverified host opens the browser or a chooser |
| `recipe_link_opened` event | `packages/shared/src/analytics.ts` (`AnalyticsEvents.recipeLinkOpened`, `buildRecipeLinkOpenedEvent`), sent by `flushPendingLinkOpen()`, which the root layout `apps/mobile/src/app/_layout.tsx` calls | `recipe_id`, `platform` | one PostHog capture | none | dropped silently when analytics is off |

**Parser rules** (`parseSharedRecipeLink`; the name is kept from before creator links, on purpose, to avoid churn for its callers):
1. A full URL that isn't `https://` → `null`. Lowercase the host and drop any port. Host not in `hosts` → `null`. This keeps `cocktailist://` and `exp://` untouched (AC-10). A bare path (starting with `/`, in case Expo hands over the path without the host) goes straight to step 2, but only a match there counts. A bare path that fails step 2, or that matches the shape but lands on Home, returns `null`, so the app's own deep link paths (`/auth/callback`, `/recipe/<id>`, `/creator/<id>`) pass through.
2. Split the path on `/`, ignoring empty segments. It must be exactly three segments; the second picks the rule (`recipes` or, since spec 0110, `creators`), and any other shape is not matched (Home for a full URL, `null` for a bare path). A recipe path must be `[locale, "recipes", slug]` with `isSupportedLocale(locale)`; otherwise `{ kind: "home" }` (AC-5 is enforced by the platform claim; this is the backstop, AC-8). Spec 0110: exactly `[locale, "creators", publicId]` with a supported locale and `publicId` matching `CREATOR_PUBLIC_ID_PATTERN` gives `{ kind: "creator", publicId }`, the query ignored; that shape with a bad locale or id gives `{ kind: "home" }`. Steps 3 and 4 apply to recipe links only.
3. `extractIdFromRecipeSlug(slug.toLowerCase())` (the existing trailing uuid match) → no match gives `{ kind: "home" }`; a match gives `{ kind: "recipe", id }` with the id lowercased (AC-8).
4. `mocktail` is true only when the query string has `mocktail=1`; every other parameter and any `#fragment` is dropped (AC-7).
5. The locale is read only for validity, never returned (AC-6).

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Apple file | Team ID | `APPLE_TEAM_ID` constant (you paste it from your Apple Developer Membership page) |
| Apple file | bundle id | `BRAND_BUNDLE_ID` (spec 0037) |
| Apple file, Android claim | path prefixes | `sharedAppLinkPathPrefixes(SUPPORTED_LOCALES)` (`SUPPORTED_LOCALES` from `packages/shared/src/locale.ts`) |
| Android file | package | `BRAND_BUNDLE_ID` |
| Android file | fingerprints | `ANDROID_CERT_FINGERPRINTS` (Play Console, Test and release, App integrity, App signing key SHA-256; plus `eas credentials -p android` upload keystore SHA-256, which also signs the development and preview APKs) |
| App claim | hosts | `SHARED_LINK_HOSTS`, copied as literals into `app.json`, held equal by the AC-12 test |
| Rewrite | recipe id | the trailing uuid of the link's last segment (`extractIdFromRecipeSlug`) |
| Rewrite | mocktail flag | the link's `mocktail=1` query parameter |
| Rewrite | creator page id | the creator link's last segment, matched exactly (no lowercasing) against `CREATOR_PUBLIC_ID_PATTERN` in `packages/shared/src/creatorPublicId.ts` (spec 0110 AC-16) |
| Recipe screen | display language | the app's own active locale (`useActiveLocale`), not the link (AC-6) |
| Recipe screen | screen beneath on cold start | `unstable_settings.anchor = "(tabs)"` (spec 0102) |
| Event | `recipe_id` | the parser's lowercased id, stored by `notePendingLinkOpen` (the link's uuid, before any duplicate redirect) |
| Event | `platform` | `Platform.OS`, mapped to `ios` or `android` like `recipe_shared` |
| Event | send once | the pending slot clears on a successful send, so one link open is one event |
| Event | age confirmed | the root layout's existing `ageConfirmed` (`useAgeGate()` in `_layout.tsx`, the only instance), whose effect calls `initAnalytics()` and then `flushPendingLinkOpen()` |
| Event | a link that arrives while the app is already confirmed | `redirectSystemPath` calls `flushPendingLinkOpen()` right after the note. The client already exists then, so it sends at once |

**Key invariants**:
- The hosts in `app.json` and `SHARED_LINK_HOSTS` are the same set, the Android prefixes equal `sharedAppLinkPathPrefixes(SUPPORTED_LOCALES)`, and every EAS profile's share host is in the host set (AC-12).
- No claim pattern has a wildcard first segment; each one starts with a literal supported locale.
- `useAgeGate()` stays called only in the root layout. Nothing else reads age state for analytics.
- The association files never publish a partial body: either the full valid file, or `404`.
- `redirectSystemPath` never throws and never returns a path the app has no route for: anything not ours passes through unchanged, anything ours becomes `/`, `/recipe/{id}`, or `/creator/{publicId}`.
- The app never opens a shared link's URL in the browser itself, because on Android that would loop straight back into the app.
- The `/.well-known/*` paths are never locale redirected: the proxy matcher already skips any path containing a dot. Keep it that way.

**Security model**: Everything here is public and read only. The association files expose only the Team ID, bundle id, and signing certificate fingerprints, all public by design. The parser accepts only the three exact hosts over `https` and only routes to `/recipe/{uuid}`, `/creator/{publicId}` (a 10 character id from a fixed alphabet), or `/`, so a crafted link cannot reach any other screen or carry other parameters (no open redirect, no parameter injection). Recipes are already public to guests, so opening one needs no session beyond the existing guest bootstrap.

**Configuration required**:
- No new env vars and no secrets.
- Manual prerequisites before the live proof: an Apple Developer Program enrollment and its Team ID (the Associated Domains capability on App ID `com.cocktailist.app`, which EAS managed credentials turn on from the entitlement, checked in the feature 118 pass); plain `applinks:` entries only, no `?mode=developer`; the Play App Signing key SHA-256 (it exists once the Play Console app is created, spec 0040); the EAS upload keystore SHA-256.
- A fresh native build. The `app.json` change alters the fingerprint runtime version, so an OTA update cannot deliver it.
- A web redeploy after pasting the IDs: both route handlers are `force-static`, so their `404` or `200` is fixed at build time.
- An Android 12 or later (API 31+) emulator image for the proof. After a failed verification, run `adb shell pm verify-app-links --re-verify com.cocktailist.app`, because Android caches the result.

**Critical test scenarios**:
- Happy path, Android: on an emulator with a preview or development APK installed and the web deployed, `adb shell am start -a android.intent.action.VIEW -d "https://cocktailist.bar/fr/recipes/negroni-<uuid>"` opens the app on the Negroni in the app's language, verifies **AC-1**, **AC-6**
- Parser table: each host, `www`, uppercase host, a port, the locale check, a nested `/en/learn/recipes/x` path, an uppercase uuid, a bare `/fr/recipes/<slug>-<uuid>` path, a bare `/auth/callback` path (passes through), a missing uuid, a non canonical slug with a valid uuid, `mocktail=1`, `mocktail=0`, extra parameters, a fragment, `http://`, a foreign host, `cocktailist://auth/callback`, and `exp://127.0.0.1:8081/--/recipe/x`. Verifies **AC-5**, **AC-6**, **AC-7**, **AC-8**, **AC-10**
- Builders: the Apple and Android objects match the documented shapes exactly; the route handlers return `404` with an unset Team ID or an empty fingerprint list; a format test checks a set Team ID (`/^[A-Z0-9]{10}$/`) and each fingerprint (32 colon separated uppercase hex pairs), verifies **AC-4**
- Drift: the `app.json` and `eas.json` test, verifies **AC-12**
- Failure case: a link to a deleted recipe shows the screen's not found state, and a link with no uuid lands on Home; neither opens the browser, verifies **AC-8**
- Navigation: cold link, then back to Home; warm link over Saved, then back to Saved; recipe A open, link to B, then back to A; unconfirmed age gate covers first, verifies **AC-9**
- Pass through: a password reset email still opens `auth/callback`, verifies **AC-10**
- Analytics (vitest on `pending-link-open.ts` with `track` mocked): note then flush sends once and clears; a flush with no client keeps the slot until a later flush; a second flush sends nothing; a newer note replaces an unsent one; nothing is noted for a Home landing; on the device, a fresh install sends only after Yes, verifies **AC-11**

## Build plan

Tracer Bullet: one recipe link on one Android host, through every layer (shared parser, web file, app claim, native rewrite, live device), then thicken.

1. **Tracer thread (Android, cocktailist.bar)**: `packages/shared/src/appLinks.ts` with `SHARED_LINK_HOSTS`, the ID constants, `sharedRecipePathPrefixes`, `buildAssetLinks`, `parseSharedRecipeLink`, and `toAppPath`, with tests beside them, exported from the barrel. The `assetlinks.json` route handler. In `app.json`, the Android intent filter for all three hosts and the nine prefixes. `src/app/+native-intent.tsx`, with a temporary `console.log` of `path` and `initial`. Paste the two fingerprints, deploy web, check `curl -i https://cocktailist.bar/.well-known/assetlinks.json`, build a preview or development APK, then prove on an API 31+ emulator that the `adb` link opens the recipe and `pm get-app-links` shows `verified`. Record what `path` holds on a cold and a warm start, then remove the log. Satisfies **AC-1**, **AC-3**, **AC-4** · code built 2026-12-24, live proof pending
2. **iOS claim**: `buildAppleAppSiteAssociation` with tests, the Apple route handler, `ios.associatedDomains` in `app.json`, paste the Team ID, and check all six file URLs on the three hosts with `curl -i` (200, JSON, no redirect). Satisfies **AC-2**, **AC-4** · code built 2026-12-24, curl checks pending
3. **Edges**: the full parser table (only recipe paths, locale ignored, mocktail kept, bad links to Home, pass through of every other scheme), then prove on the emulator: the cold and warm back behavior (including recipe A to link B; if Expo Router reuses the open recipe screen instead of pushing, `redirectSystemPath` or the navigation layer must force a push so AC-9 holds), the age gate on top, a deleted recipe, `www` and the vercel.app host, and a password reset link still working. Satisfies **AC-5**, **AC-6**, **AC-7**, **AC-8**, **AC-9**, **AC-10** · parser built and tested 2026-12-24, emulator proof pending
4. **Analytics and the drift guard**: `recipeLinkOpened` and `buildRecipeLinkOpenedEvent` in `analytics.ts` with tests; `pending-link-open.ts` with its tests; the note and flush calls in `+native-intent.tsx`; and the flush in the root layout's age confirmed effect after `initAnalytics()`. Then the `app.json` and `eas.json` vitest test in `apps/mobile`. Satisfies **AC-11**, **AC-12** · built 2026-12-24
5. **Verify run**: `verify.md` on the Android emulator; the **(iOS)** rows join the feature 118 pass. Satisfies **AC-1** to **AC-12**

## Consequences

**Positive**:
- Shared links land people in the app they already have, with no new vendor and no change to the web pages.
- Links already shared on any of the three hosts open the app, and they keep working when shares later move to `cocktailist.bar`.
- One tested parser in `packages/shared` owns the web to app path mapping, so adding learn articles or collections later is one rule plus one claim.

**Negative / tradeoffs**:
- Live behavior depends on files the phone fetches and caches. Apple fetches through its own CDN and can take hours to pick up a change; Android verifies at install. A wrong file means links quietly open the browser, with no error anywhere.
- On Android 11 and older, one unverified host fails verification for the whole filter, so all three hosts must serve a valid file before those phones verify any of them.
- A user who has not confirmed age on a first launch from a link is counted only once they confirm, by design (spec 0037).
- Typing or pasting a link into Chrome's address bar, or tapping it on a page of the same site, stays in the browser. That is platform behavior and can't be changed.
- iOS stays unproven on a device until the feature 118 pass.
- Adding a tenth supported locale needs a new native build before Android claims its links (the Apple file updates on the next web deploy).
- Changing the IDs needs a web redeploy, because the files are static.

**Neutral**:
- A new native build is required. Older installs keep opening links in the browser until they update.
- The development and preview APKs verify only because the EAS upload keystore fingerprint is listed; a locally signed debug build (`expo run:android`) won't verify unless you add its fingerprint too.
- Vercel preview deployment hosts are not claimed, so links there always open the browser.

## Follow-up

- [ ] Paste `APPLE_TEAM_ID` and both `ANDROID_CERT_FINGERPRINTS` before build plan step 1's live proof (the files stay `404` until then).
- [ ] iOS on device check of this spec's **(iOS)** `verify.md` rows, during feature 118's iPhone or EAS development build pass.
- [ ] Web promotion when the app isn't installed (an iOS Smart App Banner via `apple-itunes-app`, or an Open in app button), once the store listings exist and the App Store app id is known. Separate decision.
- [ ] Move the share host to `cocktailist.bar` (`EXPO_PUBLIC_SITE_URL` in every EAS profile, `NEXT_PUBLIC_SITE_URL` on Vercel). This also moves canonical URLs, the sitemap, and OG images, so it needs its own SEO decision. Both hosts open the app either way.
- [x] Claim creator pages: done by spec 0110 (2026-12-29), the pattern below applied once. Existing installs keep opening creator links in the browser until they update to the store build that carries the new claim.
- [ ] Claim more paths (learn articles, quizzes, shared collections at `/<locale>/c/...`) if usage shows people sharing them. Each needs a parser rule, a claim pattern, and a mobile screen.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).
