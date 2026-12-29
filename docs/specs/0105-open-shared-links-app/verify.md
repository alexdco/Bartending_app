# 0105 verify: open shared links in the app

Run on an Android 12 or later (API 31+) emulator with a **preview or development APK** built after this change (Expo Go can't claim links). The web has to be deployed with the real IDs pasted. Replace `<uuid>` with a live recipe id (for example the Negroni). Rows marked **(iOS)** wait for the feature 118 iPhone or EAS development build pass.

## Association files

For each host `cocktailist.bar`, `www.cocktailist.bar`, `cocktailist-five.vercel.app`: **AC-4**

- [ ] `curl -i https://<host>/.well-known/assetlinks.json` → `200`, `content-type: application/json`, no `Location` header, package `com.cocktailist.app`, both fingerprints
- [ ] `curl -i https://<host>/.well-known/apple-app-site-association` → `200`, `application/json`, no redirect, `appIDs` `<TEAM>.com.cocktailist.app`, one `/<locale>/recipes/*` and one `/<locale>/creators/*` component for each of the nine supported locales (spec 0110) and no wildcard first segment

## Android opens the app

- [ ] `adb shell pm get-app-links com.cocktailist.app` → all three hosts `verified` (if not, fix the file, redeploy, then `adb shell pm verify-app-links --re-verify com.cocktailist.app`) **AC-1**
- [ ] `adb shell am start -a android.intent.action.VIEW -d "https://cocktailist.bar/en/recipes/negroni-<uuid>"` → the app opens on the Negroni **AC-1**
- [ ] Same with the `www.cocktailist.bar` and the `cocktailist-five.vercel.app` host **AC-1**
- [ ] Send the link in Messages and tap it → the app, not Chrome **AC-1**
- [ ] Uninstall the app, tap the same link → the web recipe page, unchanged **AC-3**

## Only recipe and creator pages

- [ ] `https://cocktailist.bar/en`, `/en/learn/<any article>`, `/en/quizzes/<any quiz>`, `/en/service/invite`, `/en/learn/recipes/x`, `/en/learn/creators/x` → each opens in the browser **AC-5**
- [ ] `adb shell am start -a android.intent.action.VIEW -d "https://cocktailist.bar/en/creators/<publicId>"` (a live creator page) → the app opens on that creator's screen; a malformed id lands on Home **AC-5**, **AC-8** (spec 0110 AC-16)
- [ ] The same creator link with a trailing slash → the creator screen; with an uppercase id → Home **AC-8**
- [ ] `/en/creators` (no id) and `/xx/creators/<publicId>` → each opens in the browser (neither matches a claimed prefix) **AC-5**
- [ ] Cold creator link, then back → Home; warm creator link over Saved, then back → Saved **AC-9**

## Locale, mocktail, bad links

- [ ] App set to English, open `/fr/recipes/negroni-<uuid>` → the recipe in English, the app language unchanged **AC-6**
- [ ] Open `/en/recipes/<a recipe with a mocktail version>-<uuid>?mocktail=1` → the mocktail version is on **AC-7**
- [ ] Open `/en/recipes/wrong-name-<uuid>` → the right recipe **AC-8**
- [ ] Open a link whose uuid is valid but not a recipe → the not found state, the app stays open **AC-8**
- [ ] Open the Negroni link with its uuid in uppercase → the Negroni **AC-8**
- [ ] Open `/en/recipes/negroni` (no uuid) → Home, cold and with the app open on Saved **AC-8**
- [ ] Mocktails only mode on, open an alcoholic recipe link → the mocktails only notice **AC-8**

## Navigation

- [ ] App closed, open a link → the recipe; back → Home in one tab bar **AC-9**
- [ ] App open on Saved, open a link → the recipe over Saved; back → Saved **AC-9**
- [ ] App open on recipe A, open a link to recipe B → B; back → A **AC-9**
- [ ] Fresh install (age not confirmed), open a link → the age gate first; Yes → the recipe **AC-9**

## Existing links

- [ ] Request a password reset, tap the email link → the reset screen (`cocktailist://auth/callback`) **AC-10**
- [ ] Open a bar invite link → the invite screen as before **AC-10**

## Analytics

- [ ] Open a link (age already confirmed) → exactly one `recipe_link_opened` in PostHog, with `recipe_id` and `platform: android`; rotating the screen sends nothing more **AC-11**
- [ ] Fresh install, open a link, confirm age → one event after confirming, none before **AC-11**
- [ ] Open a link with no uuid → no event **AC-11**
- [ ] Open a link to a hidden duplicate → one event, with the link's id, not the kept recipe's **AC-11**

## iOS

- [ ] **(iOS)** Tap a shared link in Messages → the app opens on the recipe; repeat the navigation and age gate rows **AC-2**, **AC-9**
- [ ] **(iOS)** Event sent with `platform: ios` **AC-11**

## Tests

- [ ] `pnpm test` green: parser table, builders, `404` when unset, the ID format test, the event builder, the `app.json`/`eas.json` drift test **AC-4**, **AC-5** to **AC-8**, **AC-10** to **AC-12**
