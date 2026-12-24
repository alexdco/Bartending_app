# Verify: Guided make it mode · spec 0103 · updated 2026-12-21
_Steps derived from spec 0103 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._
_Milestone 1 (thread on web) only. Timer, keep awake, keys, resume, versions, mocktails, mobile, and submissions get their steps as those milestones land._

## UI / manual
- [x] Open the Cosmopolitan recipe page → a primary "Make it step by step" button sits directly above the ingredient list (under the mocktail switch when there is one), and it does not print → AC-1
- [x] Pick ml, type 4 in the batch panel's Servings, then tap the button → the URL is `/en/recipes/cosmopolitan-…/make?unit=ml&servings=4` → AC-1
- [x] Type 1, or an invalid value like `abc`, in Servings → the link carries no `servings` → AC-1
- [x] Guided mode covers the whole viewport, above the site header, with Close in the top corner and the drink name beside it → AC-3
- [x] View source on the guided page → `<meta name="robots" content="noindex">`; the sitemap has no `/make` URLs → AC-3
- [x] Close after opening from the recipe page → back on the recipe page with its same query → AC-3
- [x] Open `/en/recipes/cosmopolitan-…/make?unit=cl` in a new tab, press Close → lands on the recipe page; with `&version=<id>` or `&mocktail=1` in the guided URL, the recipe URL gets them back → AC-3
- [x] The first screen is headed "Get ready" and focus lands on that heading → AC-4, AC-18
- [x] At 4 servings in ml every line is 4 times the page's ml amount with the unit code (37 ml vodka → 147.9 ml) and the heading adds "Scaled for 4 servings, no dilution" → AC-4
- [x] At 1 serving in oz each line reads exactly as the recipe page's list (an oz line keeps its original text, e.g. "1 1/2 oz") → AC-4
- [x] A recipe with dashes at 3 servings reads "6 dashes" with no "≈" volume; a recipe in parts keeps its part text unscaled; an unparsed measure ("a handful") stays as written in every unit → AC-4
- [x] A Glass row ("Glass: Cocktail glass") follows the ingredients; every row is a real checkbox; Next works with nothing checked; the counter reads "{checked} of {total} ready" → AC-4
- [x] Switching oz, ml, cl on the checklist changes every amount at once; a recipe with no volume line shows no toggle → AC-4
- [x] Cosmopolitan shows 3 steps cut from its one paragraph, the text unchanged → AC-5
- [x] A recipe whose text is one short sentence (e.g. "Mix it as a ordinary drink.") shows composed steps: "Add the ingredients to your shaker", the method, the straining, "Serve in a {glass}", each only when it has a value → AC-5
- [x] Each step shows "Step n of total", a progress bar, the text in display type, Back and Next; the last step's button reads "Finish"; Back is hidden on the checklist → AC-6
- [x] With ml, servings above 1, or a non oz unit, each step shows "Ingredients and amounts follow your checklist"; in oz at 1 serving it does not → AC-6
- [x] Finish shows "Ready to serve" and the drink name; Log it logs a make; the button turns into "Logged {drink}", disabled; the entry shows on the recipe page's made it panel and in Made it history, dated today → AC-13
- [x] Start over goes back to the checklist with nothing checked and Log it active again → AC-13
- [ ] Go offline, tap Log it → "Couldn't log {drink}, try again", button still active → AC-13, AC-15
- [x] Log the same drink 20 times today, then once more from guided mode → the spec 0079 limit message → AC-13
- [x] Throttle the network: while loading, a checklist skeleton shows → AC-15
- [x] `/en/recipes/not-a-recipe/make` and a well formed slug with an unknown id → "We couldn't find this recipe" with a link → AC-15
- [x] Block the `fetch_recipe_detail` request → "Couldn't load this recipe" with Retry, and Retry loads it → AC-15
- [x] In mocktails only mode, open guided mode for an alcoholic recipe → the same unavailable notice the recipe page shows → AC-15
- [x] Once loaded, go offline: the checklist, every step, Back, Next, and Finish still work → AC-15

## Value sourcing
- [x] Unit: pick cl on the page, then open → checklist in cl; edit the URL to `unit=l` or `unit=parts` → checklist in oz → Value sourcing (current unit, unit options)
- [x] Servings: the page's batch panel value; `servings=501` or `servings=2.5` in the URL → treated as 1 → Value sourcing (servings)
- [ ] Amounts: compare the guided checklist at 4 servings with the page's batch panel at scope Everything, dilution None, same unit → identical amounts → Value sourcing (converted, scaled amounts, scaling rule)
- [x] Glass: the Glass row matches `recipes.glass` → Value sourcing (glass)
- [ ] Straining: a composed fallback step shows `recipes.straining` as stored → Value sourcing (straining)
- [ ] Step text: switch the site to es or ja → steps come from that locale's served instructions; a ja or zh paragraph splits at `。` → Value sourcing (step text, text language)
- [ ] Method label: the composed method step uses the translated method label in each locale → Value sourcing (method label)
- [x] Log it date: set the device timezone ahead of UTC late in the evening → the entry's date is the device's local today → Value sourcing (madeOn)
- [x] Log it source: PostHog `drink_logged` has `source: guided_mode` → Value sourcing (Log it), AC-17

## Commands
- [x] `npx vitest run packages/shared/src/guidedMode.test.ts` → all pass → AC-4, AC-5
- [x] `pnpm --filter web typecheck` and `pnpm --filter web lint` → clean
- [x] `pnpm vitest run apps/web/src/app/route-metadata.test.ts apps/web/src/i18n/messages.test.ts` → pass → AC-3, AC-18

## Acceptance-criteria coverage
- AC-1 (unit, servings part): recipe page button steps · version, mocktail, and "Continue making" come in milestone 2
- AC-3: full screen, Close, fallback, noindex steps
- AC-4: checklist steps and the amount comparison
- AC-5: splitting and composed fallback steps
- AC-6: step screen and hint steps
- AC-13: finish, log, failure, and limit steps (version and submission rules come later)
- AC-15: loading, not found, error, unavailable, and offline steps
- AC-2, AC-7 to AC-12, AC-14, AC-16 to AC-18: later milestones

---

# Milestone 2 (web timer, keep awake, keys, resume, versions, mocktails) · added 2026-12-21
_Recipes used: New York Sour (`374d5a6c-11e4-406b-9a4d-beea8e839655`, shake, "Shake vigorously for 10–15 seconds" on step 5, "cocktail shaker" on step 1) and Gimlet (`8aa3678a-720a-4873-a06b-d49d8db5c70e`, has mocktail swaps)._

## UI / manual
- [x] New York Sour → Make it → walk the steps → step 1 ("Fill a cocktail shaker with ice") has no timer; step 5 shows "Start 15 s timer"; no other step has one → AC-8, AC-9
- [x] A catalog recipe with method null whose text says shake → no timer on any step → AC-8
- [x] A shake recipe whose text has fewer than 2 pieces (composed fallback) → the timer sits on the method step ("Shake"), 12 s → AC-8, AC-9
- [x] A shake recipe with no shake word but a "Strain" step → the timer sits on the step before it; with no strain or pour word either → on step `ceil(total / 2)` → AC-8
- [x] `/ja/` and `/zh/` New York Sour or any recipe whose text says `15～20秒` or `20 至 30 秒` → the timer reads 20 or 30 s; `/hi/` text with `20 से 30 सेकंड` → 30 s → AC-9
- [ ] Tap Start → the button counts down; tap pauses ("paused"), tap again resumes; Reset returns to "Start 15 s timer"; a long press (about 0.6 s) also resets → AC-10
- [x] Start the timer, go to the next step → a "Timer n s" pill shows on every other step (the checklist too); tap it → back on the timer step → AC-10
- [ ] Let it run out with the tab visible on Android Chrome → full green "Done" screen, a short vibration, and a screen reader hears "Timer done"; tap anywhere dismisses → AC-10
- [x] Start the timer, switch tabs for 20 s, come back → Done shows at once with no vibration → AC-10
- [x] Turn on reduced motion in the OS → the Done screen is a still color change, no pulse → AC-10
- [ ] On iOS Safari → Done shows and is announced, no vibration, no error → AC-10
- [ ] Open guided mode on Chrome (Android or desktop) and leave it 2 minutes → the screen stays on; close it → the screen dims on its normal schedule again → AC-11
- [x] In a browser without the Screen Wake Lock API (or with it refused) → the header shows "Your screen may turn off on its own" → AC-11
- [ ] Quick Build: the keep awake toggle still turns on, off, and is disabled with its note where unsupported → AC-11 (shared hook)
- [x] Keys: Right arrow or N goes next, Left arrow or P goes back, T starts and pauses the timer on its step (nothing on other steps), Escape closes; with Ctrl or Cmd held nothing happens; Space and Enter still press the focused button → AC-7
- [x] Escape while the recipe is still loading, or on the error state → closes → AC-7
- [x] Check 2 rows, go to step 5, Close → the recipe page button reads "Continue making (step 5)" → tap it → lands on step 5; go back to the checklist → the same 2 rows are checked → AC-1, AC-12
- [x] On the checklist, switch oz to ml → place and checks kept; reopen → still resumes → AC-12
- [x] Reach Finish → the recipe page button reads "Make it step by step" again (entry deleted) → AC-12
- [x] Type 4 in Servings, or turn the mocktail switch on → the button says "Make it step by step" (a separate key); each keeps its own place → AC-12
- [x] In devtools, set a saved entry's `savedAt` to 3 hours ago, reload → no "Continue making", and the key is gone from `sessionStorage` → AC-12
- [x] Open the same guided URL in a second tab → it starts fresh (per tab) → AC-12
- [x] Save a version of New York Sour that edits its instructions, start guided mode on it, leave at step 3, edit the version's instructions again, reopen → starts at the checklist with "This recipe changed, so we started over" → AC-12
- [x] Select a saved version on the recipe page → the button's URL carries `version=<id>`; guided mode shows the version's lines and instructions, the original's Glass row, and the timer from the original's method → AC-1, AC-14
- [x] `…/make?version=<another user's id or a made up id>` → the original recipe shows → AC-14
- [ ] Log it on a version → the made it entry is on the original recipe; a version whose original is gone shows no Log it → AC-13, AC-14
- [x] Gimlet with "Make it a mocktail" on → the URL has `mocktail=1` (and `picks=` when you chose another swap); the checklist reads "Mocktail version" and lists "Non alcoholic gin"; each step shows "Ingredients and amounts follow your checklist" → AC-1, AC-6, AC-14
- [x] A recipe whose mocktail still has alcohol → "Lower alcohol version" with "Still contains …", and the unswapped line says "No good swap" or "Not checked yet" → AC-14
- [ ] Choose a different swap under "Other options", then open guided mode → that swap is listed; `picks=garbage:xyz` in the URL → the default swap, no error → AC-14
- [x] `…/make?mocktail=1` on a recipe with no swaps (New York Sour) → original lines, no label → AC-14
- [x] Log it with the mocktail on → the entry is on the original recipe → AC-14

## Value sourcing
- [ ] Timer method: same instructions, catalog method shake vs stir vs null → shake list, stir list, no timer → Value sourcing "Timer · method"
- [ ] Timer seconds: text "10–15 seconds" → 15; text with no seconds → 12 (shake) or 30 (stir); "1 minute" → the default → Value sourcing "Timer · seconds"
- [ ] Timer end time: start a 30 s stir timer, lock the phone 20 s, unlock → about 10 s left, not 30 → Value sourcing "Timer · end time"
- [x] Resume saved state: the `guided:v1:recipe:{id}:{version or none}:{0 or 1}:{servings}` key in `sessionStorage` holds `stepIndex`, `checked`, `fingerprint`, `savedAt` and nothing else → Value sourcing "Resume · saved state"
- [x] "Continue making (step n)": n equals the step you left on, for the same version, mocktail, and servings; changing any one of them changes the label → Value sourcing "Continue making · n"
- [ ] Log it recipeId on a version: the entry lands on `RecipeVersionDetail.recipeId`, hidden when the original is not visible → Value sourcing "Log it · recipeId"

## Commands
- [x] `npx vitest run packages/shared/src/guidedTimerResume.test.ts packages/shared/src/guidedMode.test.ts` → all pass (keyword tables in 9 locales, timer placement and length, timer state, fingerprint, resume) → AC-8, AC-9, AC-10, AC-12, AC-14
- [x] `pnpm --filter web typecheck` and `pnpm --filter web lint` → clean

## Acceptance-criteria coverage (milestone 2)
- AC-1 (version, mocktail, picks, "Continue making"): recipe page button steps
- AC-7: key steps
- AC-8, AC-9: timer placement and length steps, keyword table tests
- AC-10: timer behavior, pill, done, hidden tab, reduced motion steps
- AC-11: keep awake and unsupported note steps
- AC-12: resume, unit, finish, separate keys, expiry, per tab, changed note steps
- AC-14: version and mocktail steps
- Still later: AC-2, AC-1 to AC-15 on mobile, AC-16 to AC-18

# Verify: guided make it mode, milestone 3 (mobile parity and submissions) · spec 0103 · updated 2026-12-21
_Steps derived from spec 0103 acceptance criteria, for the mobile `recipe/[id]/make` and `my-recipes/[id]/make` screens and web `/my-recipes/[id]/make`. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual (mobile, on a device or emulator)
- [x] Open a shake recipe, set the toggle to ml, type 4 in the batch panel servings, tap "Make it step by step" (above the ingredient list) → the checklist shows ml amounts scaled for 4, with "Scaled for 4 servings, no dilution" → AC-1, AC-4
- [ ] On a step, swipe left from the middle of the screen → next step; swipe right → previous step; a swipe starting at the very left edge (within 24 points) does not change the step (iOS: it pops back to the recipe) → AC-7
- [ ] Tap Close, Android hardware back, and the iOS edge swipe each return to the recipe screen with its version and mocktail state unchanged; cold start a `recipe/<id>/make?version=<id>` link and tap Close → the recipe screen opens with that version selected → AC-3
- [ ] On the timer step, tap Start, send the app to the background for 20 seconds, come back → the countdown is right (or shows Done at once, with no vibration, if it ran out); let it run out in front of you → full color change, "Done", a short vibration, and the "Timer done" announcement with a screen reader on → AC-10
- [ ] Leave guided mode open 2 minutes without touching it → the screen never dims or locks; close it → the screen locks normally again → AC-11
- [ ] Tick 2 rows, go to step 3, close, reopen the recipe → the button reads "Continue making (step 3)" and opens on step 3 with the same 2 rows ticked; change the unit inside guided mode → the place is kept; reach Finish → the entry is gone and the button reads "Make it step by step" again → AC-1, AC-12
- [ ] Force close the app, set the device clock 3 hours ahead, reopen → the saved guided entry was deleted at app start (the button reads "Make it step by step") → AC-12
- [ ] Finish a catalog recipe, tap Log it → "Logged {drink}" and the entry shows in Saved → Made it, and PostHog `drink_logged` carries `source: guided_mode`; turn on airplane mode and tap Log it on another run → "Couldn't log {drink}, try again" with the button still active → AC-13, AC-15
- [ ] Select a saved version, open guided mode → the version's lines and instructions; turn "Make it a mocktail" on with a non default pick, open guided mode → the picked swap in the checklist, and "Lower alcohol version" when alcohol remains → AC-14
- [ ] Load a recipe in guided mode, turn on airplane mode → every step, the checklist, the timer, and resume still work → AC-15
- [ ] In mocktails only mode, open `recipe/<alcoholic id>/make` → the mocktails unavailable state → AC-15

## UI / manual (submissions, web and mobile)
- [x] Signed in with a pending and a rejected submission, open My recipes → each row has "Make it"; an approved row keeps its link to the live recipe → AC-2
- [x] Tap "Make it" → the checklist uses the submission's lines (the unit toggle converts parsed measures), no step has a timer, the finish screen has no Log it and offers "Back to My recipes" and "Start over" → AC-2, AC-8, AC-13
- [ ] Open `/my-recipes/<another user's id>/make` (web) or the same id on mobile → "We couldn't find this recipe" with "Back to My recipes"; as a guest → the same not found state → AC-2, AC-15
- [x] Web `/my-recipes/<id>/make` has `robots: noindex` and the title "Make your recipe step by step" → AC-3

## Commands
- [x] `pnpm --filter mobile typecheck` and `pnpm --filter mobile lint` → no errors
- [x] `pnpm --filter web typecheck` and `pnpm vitest run apps/web/src/app/route-metadata.test.ts apps/mobile/src/i18n` → pass → AC-3, AC-18 (strings in every locale)

## Acceptance-criteria coverage (milestone 3)
- AC-1, AC-3, AC-4, AC-7, AC-10 to AC-15 on mobile: the mobile steps above
- AC-2: the submission steps, on both apps
- Still later: AC-17 analytics builders (beyond the log source), the AC-18 accessibility pass, AC-16 glossary

# Verify: guided make it mode, milestone 4 (finish) · spec 0103 · updated 2026-12-21
_Steps for the Finish milestone. Analytics steps need an environment with `NEXT_PUBLIC_POSTHOG_KEY` and `NEXT_PUBLIC_POSTHOG_HOST` set (and the mobile equivalents), with analytics consent accepted on a normal page first: the guided layer sits above the consent banner._

## UI / manual (analytics, web and mobile)
- [ ] Open the Negroni guided page from the recipe page in ml with 2 servings → PostHog gets one `guided_mode_opened` with `kind: recipe`, `variant: original`, `resumed: false`, `step_count` equal to the step total, `recipe_id` the Negroni id, and nothing else → AC-17
- [x] Reload on step 2 within 2 hours → a new `guided_mode_opened` with `resumed: true` → AC-17
- [ ] Open with the mocktail switch on → `variant: mocktail`; open a saved version → `kind: version` with the original's `recipe_id`; open a version whose original is gone → no `recipe_id` property at all → AC-17
- [x] Open your own pending submission → `kind: submission`, no `recipe_id`, and no name, step text, or ingredient in any property → AC-17
- [ ] Tap "Start 30 s timer" on the stir step → one `guided_timer_started` with `method: stir`, `seconds: 30`; pause and resume send nothing more → AC-17
- [ ] Reach the finish screen → `guided_mode_completed` with `kind`, `step_count`, `seconds_taken` (roughly the wall time since the guided page opened), and `recipe_id`; Start over and finish again → a second one → AC-17
- [x] Tap Log it → `drink_logged` with `source: guided_mode` → AC-17

## UI / manual (access and states, web and mobile)
- [x] Visit `/en/recipes/nope-00000000-0000-4000-8000-000000000000/make` → guided mode's own "We couldn't find this recipe" with "Browse recipes", not the site's "Page not found" → AC-15
- [x] Visit `/en/recipes/nope-00000000-0000-4000-8000-000000000000` → still the site 404, and the real Negroni page still has its `og:image` card → AC-15 (no regression to spec 0071)
- [x] Open `?version=<another user's version id>` → the original recipe shows, Log it logs the original → AC-14
- [x] Open `/my-recipes/<another user's submission id>/make` signed in, and any submission id as a guest → not found → AC-2, AC-15
- [x] Turn on mocktails only mode and open an alcoholic recipe's guided page, with and without an ignored `version` → the unavailable state both times → AC-15

## UI / manual (accessibility)
- [ ] Web, with a screen reader: each Next moves focus to the step heading, which reads "Step n of total" and the step text once → AC-18
- [ ] Mobile, with VoiceOver or TalkBack: each step change announces "Step n of total" and the step text; checklist rows read as checkboxes with their labels → AC-18
- [ ] The timer button reads its remaining seconds and running or paused state; Back, Next, Start, and Close measure at least 48 by 48 → AC-18
- [ ] Switch the UI through all 9 locales on both apps → no raw key or English fallback on any guided screen (Russian "scaled for" reads correctly for 2, 5, and 21 servings) → AC-18

## Commands
- [x] `pnpm vitest run packages/shared/src/guidedLoad.test.ts packages/shared/src/analytics.test.ts` → all pass → AC-2, AC-14, AC-15, AC-17
- [x] `pnpm vitest run apps/web/src/i18n/messages.test.ts` → every guided key in every locale → AC-18

## Acceptance-criteria coverage (milestone 4)
- AC-17: the analytics steps, plus the builder tests
- AC-14, AC-15, AC-2: the access steps, plus `guidedLoad.test.ts` (the shared resolver both apps use)
- AC-18: the accessibility and locale steps
- Still later: AC-16 glossary terms (waits on spec 0084)
