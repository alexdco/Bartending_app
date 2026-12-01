# Verify: Snap your bottles · spec 0074 · updated 2026-11-30

_Steps derived from spec 0074 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

Milestone covered so far: **Thread** (web). The web review states, mobile, and finish milestones add their own steps when they land.

## UI / manual (web, signed in as the test account)

- [ ] Open `/pantry` → a "Scan your shelf" button shows under the ingredient search, disabled until the pantry list has loaded → AC-1
- [ ] Tap it → a file picker opens that accepts JPEG, PNG, WebP, and HEIC (on a phone it offers the camera) → AC-1
- [ ] Pick a shelf photo with three known bottles, one of them already in the pantry → the dialog shows "Preparing your photo", then "Reading your bottles", then a list → AC-1, AC-3
- [ ] In the list, each row shows the catalog name with the label text under it. Confident rows start checked → AC-3
- [ ] The bottle already in the pantry shows "In your pantry" and its checkbox is disabled → AC-4
- [ ] Close the dialog with Cancel or Escape → the pantry is unchanged → AC-6
- [ ] Scan again, tap "Add 2 to pantry" → the dialog closes, "2 bottles added to your pantry" is announced, and both rows appear in the pantry list → AC-6
- [ ] Double tap the scan button or pick a second photo while scanning → only one request goes out (Network tab) → AC-7
- [ ] Pick a photo while signed out of a real account (guest session) → the dialog shows the "Sign in to scan your shelf" prompt and no request is sent → AC-2
- [ ] Pick a corrupt image or a non image file renamed `.jpg` → "Couldn't process this photo, try another" and no request is sent (state `process_failed`) → AC-1
- [ ] Switch the site to `fr` and scan → ingredient names show in French, the label text stays as printed → AC-3

## Commands

- [x] `curl -X POST $URL/functions/v1/scan-shelf` with no session → 401 (run 2026-11-30 against the live deploy) → AC-2
- [x] The same with a fresh anonymous session token and body `{"image":"x"}` → 403 `{"reason":"sign_in_required"}` (run 2026-11-30) → AC-2
- [ ] Anonymous request → `ai_generation_quota` row for that user unchanged → AC-2
- [ ] Signed in, body `{"image":"<base64 PNG>"}` → 400 `not_jpeg`, the user's quota count unchanged → AC-12
- [ ] Signed in, a 6 MB JPEG payload → 400 (`too_large`, or the 7.5 MB `content-length` guard), quota unchanged → AC-12
- [ ] Signed in, `{"image":"not base64!!"}` → 400 `not_base64`, quota unchanged → AC-12
- [ ] Signed in, a valid shelf JPEG → 200 with `matches`, `unmatched`, `hiddenCount`; the user's daily count goes up by exactly 1 → AC-7
- [ ] Use up the remaining slots (drink ideas and scans share them), then scan → 429 `{ reason: "user_limit", resetsAt, signInHelps: false }` and no model call in the function logs; the dialog says when scanning is available again → AC-7
- [ ] Set `SHELF_SCAN_MODEL` to a model id that does not exist, scan → 502 after one retry, "Couldn't read the photo, try again" shown, and the user's daily count is back where it was. Unset the variable afterwards → AC-8
- [ ] A photo of an empty wall → 200 with empty lists, the count still goes up by 1, and the dialog shows "No bottles found in this photo" → AC-9
- [ ] After any scan, check Storage, the `ingredients`/`pantry_items` tables, the function logs, and the Sentry event → no image data anywhere; Sentry events from `scan-shelf` have no `request` → AC-11
- [ ] Every returned `ingredientId` exists in `ingredients` with `is_staple = false`, and no response has more than 30 rows → AC-13
- [ ] `pnpm test -- supabase/functions/scan-shelf packages/shared/src/shelfScan.test.ts` → all pass (matching, image checks, model output parsing, client error mapping, review rows, batch add) → AC-6, AC-8, AC-10, AC-12, AC-13

## Value sourcing

- [ ] Caller identity: a guest token is refused (403) and a signed in token is accepted; the function never takes a user id from the body → `auth.getUser()` row
- [ ] Quota and `resetsAt`: `resetsAt` is the next midnight UTC, whatever your local time zone; the limit is 10 for drink ideas and scans together → `_shared/ai-quota.ts` row
- [ ] Catalog in the prompt: add a breadcrumb check in Sentry, `cacheReadInputTokens` above 0 on the second scan within 5 minutes (or 0 if the prefix is below the model's cache minimum, which is accepted) → catalog row
- [ ] `ingredientId`: a model pick of "gin " or "GIN" maps to the Gin row; a pick with a non breaking space comes back unmatched → normalized name row
- [ ] Localized `name`: the same photo in `en` and `ja` returns the same ids with different names; an ingredient with no `ja` translation falls back to English → translations row
- [ ] `seen`: label text over 80 characters is cut to 80 and renders as plain text (no HTML) → `seen` row
- [ ] `confident`: two picks of the same gin, one unsure, give one confident row → merge row
- [ ] `hiddenCount`: with mocktails mode on, a vodka bottle is left out and `hiddenCount` is 1 → mocktails row (the note itself ships with the web review states milestone)
- [ ] "In your pantry": remove an ingredient from the pantry, scan again → its row is now a normal checked match → `usePantry` row
- [ ] Add: only the checked ids are written, in one `pantry_items` request (Network tab) → checked rows row

## Acceptance criteria coverage

- AC-1 (web): UI steps 1 to 3, process failed step · AC-2: guest UI step, both curl steps, quota unchanged step
- AC-3: UI steps 3, 4, 11 · AC-4: UI step 5 · AC-6: UI steps 6, 7, Add value sourcing step
- AC-7: double tap step, count +1 step, 429 step · AC-8: bad model step, unit tests · AC-9: empty wall step (tips come with the next milestone)
- AC-11: privacy step · AC-12: the three 400 steps · AC-13: catalog ids step, unit tests
- Not yet covered (later milestones): AC-5 unmatched mapping, AC-10 mocktails note, AC-14 strings review and analytics, AC-15 full accessibility pass, AC-1 to AC-10 on mobile

# Verify: Snap your bottles, web review states · spec 0074 · updated 2026-11-30
_Steps for the second milestone (web review states). `/check verify` runs these; `/test` locks the durable ones._

## UI / manual
- [ ] Scan a photo where one bottle is hard to read (turned label) → its row starts unchecked with a "Not sure" badge under the label text, and confident rows sit above it → AC-3
- [ ] Scan a bottle you already own → its row shows "In your pantry", its checkbox is disabled, and Add's count does not include it → AC-4
- [ ] Scan a bottle not in the catalog (an obscure amaro) → the row reads "Not in our catalog: <label>" with a search box prefilled with the label and results below; leave it alone and Add → nothing is added for it → AC-5
- [ ] On that row, shorten the search, pick a result → the row becomes a checked match with the label text underneath, the Add count goes up by 1, and Add writes that ingredient → AC-5, AC-6
- [ ] Map an unmatched row to an ingredient already in your pantry → it shows "In your pantry" and is not added; map one to an ingredient already listed → the row merges into the listed one, which becomes checked → AC-4, AC-5
- [ ] Type nonsense into an unmatched search → "No ingredient found, try a shorter name" → AC-5
- [ ] Turn on mocktails mode and scan a shelf with a spirit → the spirit is left off and "1 bottle not shown in mocktails mode" appears above the list (or in the empty state when it was the only bottle) → AC-10
- [ ] Scan a photo of an empty wall → "No bottles found in this photo" plus the three tips (good light, labels toward the camera, one shelf at a time) → AC-9
- [ ] Use up the day's AI limit, scan again → the limit message names the reset time in your locale, with no Try again button → AC-7
- [ ] As a guest, tap Scan your shelf → the sign in prompt with a link to Account, and no request in the Network tab → AC-2
- [ ] Switch to `ru` and `ja`, repeat the unmatched and mocktails steps → translated copy with correct plural forms → AC-3, AC-5, AC-10

## Commands
- [ ] `pnpm exec vitest run packages/shared/src/shelfScan.test.ts apps/web/src/i18n` → all pass (mapping into new, owned, and listed ingredients; locale parity; placeholder review) → AC-4, AC-5

## Value sourcing
- [ ] Mapped ingredient: the picked result comes from `searchIngredients` in the current locale and mode; with mocktails mode on, a spirit never appears in an unmatched row's results → mapped ingredient row
- [ ] `hiddenCount` display: the note's number matches the response's `hiddenCount` in the Network tab → `hiddenCount` row

## Acceptance criteria coverage
- AC-2: guest step · AC-3: Not sure step, locale step · AC-4: in pantry step, owned mapping step
- AC-5: the three unmatched steps, unit tests · AC-7: limit step · AC-9: empty wall step · AC-10: mocktails step, value sourcing step
- Still owed by later milestones: AC-1 to AC-10 on mobile, AC-14 analytics, AC-15 full accessibility pass

# Verify: Snap your bottles, mobile · spec 0074 · updated 2026-11-30

_Needs a fresh native build (EAS or `pnpm --filter mobile ios` / `android`), because `app.json` permission text changed. Sign in as the test account unless a step says guest._

## UI / manual (mobile)
- [ ] Open the pantry tab → "Scan your shelf" is greyed out until the pantry list loads, then opens the "Bottles on your shelf" screen with tips, "Take a photo", and "Choose a photo" → AC-1
- [ ] Tap "Take a photo" on a fresh install → the system prompt shows the new general text (comments or scan your shelf), not the recipe comment text → AC-1
- [ ] Deny camera access, tap "Take a photo" again → "Allow camera access in Settings to take a photo." and no request → AC-1
- [ ] "Choose a photo" with a shelf photo → "Preparing your photo..." then "Reading your bottles..." with no back button; in the dev network log one `scan-shelf` POST whose image is a JPEG at most 1600 px on its long edge → AC-1, AC-7
- [ ] Double tap "Choose a photo" quickly → one picker and at most one `scan-shelf` request → AC-7
- [ ] Review: confident rows checked, unsure rows unchecked with a "Not sure" badge, each row shows the localized name and the label text underneath → AC-3
- [ ] A bottle you already own shows "In your pantry", its checkbox is dimmed and does nothing → AC-4
- [ ] An unmatched row reads "Not in our catalog: <label>" with the search prefilled; pick a result → it becomes a checked match; map one to an owned ingredient → it shows "In your pantry" → AC-4, AC-5
- [ ] Tap "Cancel" from the review → back on the pantry, nothing added → AC-6
- [ ] Tap "Add N to pantry" → "N bottles added to your pantry", tap "Done" → the pantry list shows the new rows, existing rows untouched → AC-6
- [ ] A photo with no bottles (a wall) → "No bottles found in this photo." with tips and the two pick buttons → AC-9
- [ ] Mocktails only mode on, scan a shelf with spirits → spirits are left off and "N bottles not shown in mocktails mode" shows → AC-10
- [ ] Use up the day's 10 AI slots, then scan → "You've reached today's AI limit. Scan again after <local time>." and only a Close button → AC-7
- [ ] Airplane mode during the scan (or a forced 502) → "Couldn't read the photo, try again." and "Try another photo" returns to the pick buttons → AC-8
- [ ] Sign out to a guest, open the pantry, tap "Scan your shelf" → "Sign in to scan your shelf." with a Sign in button that opens Account, and no `scan-shelf` request → AC-2
- [ ] Switch the app language to Spanish and Russian → every scan string is translated, Russian counts read «2 бутылки», «5 бутылок» → AC-3, AC-14
- [ ] VoiceOver / TalkBack: each review row reads "Add <ingredient>, checkbox, checked/unchecked", and status changes (preparing, reading, empty, errors, added) are announced → AC-15 (partial, full pass in Finish)

## Commands
- [ ] `pnpm --filter mobile typecheck` and `pnpm --filter mobile lint` → no errors → AC-1
- [ ] `pnpm exec vitest run apps/mobile/src/i18n` → locale parity, plural forms, and placeholder review pass with the new `pantry.scan` keys → AC-14

## Value sourcing
- [ ] `locale`: with the app in Japanese, the request body's `locale` is `ja` and matched names are Japanese → `locale` row
- [ ] `mocktailsOnly`: the request body carries the age gate state; toggling mocktails mode changes it → `mocktailsOnly` row
- [ ] "In your pantry" mark: add an ingredient by hand, rescan the same shelf → that bottle now shows "In your pantry" → pantry mark row
- [ ] Initial checked state: only confident, not owned rows start checked; the Add count matches → initial checked row

## Acceptance criteria coverage
- AC-1: pantry button, permission, camera denied, shrink steps · AC-2: guest step · AC-3: review and locale steps · AC-4: in pantry steps
- AC-5: unmatched step · AC-6: cancel and add steps · AC-7: double tap and limit steps · AC-8: failure step · AC-9: empty step · AC-10: mocktails step
- Still owed by Finish: AC-14 analytics events, AC-15 full accessibility pass, the privacy policy line, integration checks

# Verify: Snap your bottles, finish · spec 0074 · updated 2026-11-30

_Steps for the last milestone (analytics, strings, accessibility, privacy line, integration checks). `/check verify` runs these; `/test` locks the durable ones. Signed in steps use the test account; ask for its password when you run them._

## UI / manual
- [ ] Web, PostHog live events: scan a shelf with 2 new bottles, 1 owned, 1 unmatched, mocktails off → one `shelf_scan_completed` with `{ matched: 2, unmatched: 1, in_pantry: 1, hidden: 0 }`, and no label text or ingredient names in the properties → AC-14
- [ ] Map the unmatched row, tap Add → one `shelf_scan_items_added` with `{ added: 3, mapped_from_unmatched: 1 }`; double click Add fast → still one event and one `pantry_items` request → AC-6, AC-14
- [ ] Scan an empty wall → `shelf_scan_completed` with all counts 0 (the empty state counts as completed) → AC-9, AC-14
- [ ] Trigger each failure once: the AI limit, a corrupt file, a 502 (bad `SHELF_SCAN_MODEL`) → one `shelf_scan_failed` each with `reason` `limit`, `process_failed`, `error` → AC-14
- [ ] Close the review without adding → no event fires → AC-14
- [ ] Repeat the completed, added, and failed steps on mobile → the same events and counts → AC-14
- [ ] Web keyboard only: Tab to "Scan your shelf", Enter, pick a file, then Tab through every checkbox, the unmatched search box and its results, Cancel, and Add; Space toggles a checkbox; Escape closes the review (but not while scanning) → AC-15
- [ ] Web screen reader (NVDA or VoiceOver): "Preparing your photo" and "Reading your bottles" are announced, the list is announced under the dialog title, each checkbox reads "Add <ingredient>", the empty state and every error are announced → AC-15
- [ ] Mobile VoiceOver and TalkBack: each row reads "Add <ingredient>, checkbox, checked/unchecked"; preparing, reading, empty, errors, and "N bottles added" are announced → AC-15
- [ ] Open `/privacy` in each of the nine locales → the AI data bullet has the shelf scan line (photo sent to Anthropic, not kept), and the effective date reads 30 November 2026 → privacy follow up
- [ ] Switch web and mobile through all nine locales and open each scan state → no raw keys or English left over; `ru` shows the few/many plural forms, `ja`, `ko`, `zh` show one form → AC-14

## Commands
- [x] No session: `curl -X POST $URL/functions/v1/scan-shelf -d '{"image":"x"}'` → 401 (run 2026-11-30 on the live deploy) → AC-2
- [x] Fresh anonymous session sending a PNG → 403 `{"reason":"sign_in_required"}`, and `ai_generation_quota` has no row for that user (run 2026-11-30) → AC-2, AC-7
- [ ] Signed in, a PNG → 400 `not_jpeg`; the user's `ai_generation_quota` count unchanged → AC-12
- [ ] Signed in, a real shelf JPEG → 200, and the count goes up by exactly 1 → AC-7
- [ ] `pnpm exec vitest run packages/shared/src/shelfScanAnalytics.test.ts packages/shared/src/analytics.test.ts apps/web/src/i18n apps/mobile/src/i18n` → all pass → AC-14
- [ ] `pnpm --filter web typecheck`, `pnpm --filter mobile typecheck`, `pnpm --filter @bartendingapp/shared typecheck` → no errors

## Value sourcing
- [ ] Analytics counts: the `shelf_scan_completed` numbers equal the rows the review shows (count them on screen), not the raw response, so a match already owned counts as `in_pantry` → analytics row
- [ ] `mapped_from_unmatched`: map a bottle, then uncheck it before Add → `mapped_from_unmatched` is 0 → analytics row

## Acceptance criteria coverage
- AC-14: the PostHog steps on web and mobile, the locale sweep, unit tests
- AC-15: the keyboard step, the two screen reader steps
- Re-checked here: AC-2 (both curl steps), AC-7 (anonymous quota and the signed in count), AC-12 (signed in PNG)
