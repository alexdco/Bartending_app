# 0104 verify: modal capture flows on mobile

Run on the Android emulator with Expo started from `apps/mobile` (`npx expo start -c`). If the app sits on the splash screen, open it through `exp://127.0.0.1:8081` (adb reverse on port 8081). Pass the age gate with "Yes, I am" unless a step says otherwise. Rows marked **(iOS)** wait for the feature 118 iPhone or EAS development build run.

## Opens as a modal

For each entry: the screen slides up from the bottom, shows a close X at top left, and no tab bar or badge bar. **AC-1**, **AC-3**

- [x] Pantry → Scan your shelf
- [x] Service (signed in, Bartender Mode on) → Add house recipe
- [x] Account menu → Submit a recipe
- [ ] My Recipes → Submit a recipe (both the empty state and the list button)
- [x] Search with no results → the submission prompt
- [x] A recipe → My version → submit this version
- [ ] **(iOS)** Each of the above shows as a page sheet with the screen behind peeking at the top, and the close X is not crowded or doubled by the top safe area. **AC-1**, **AC-3**
- [x] A recipe, Account, Saved, and the edit submission screen still push from the side with a back chevron. **AC-2**

## Closing an untouched modal

For each of the three screens, open it and change nothing. **AC-3**, **AC-4**

- [x] Close X → back where you started, scroll and input kept
- [x] Android system back → same
- [ ] **(iOS)** Swipe down → same
- [x] Open `/pantry-scan` by cold start deep link, press the close X → Home in one tab bar. **AC-3**

## Unsaved work

- [x] New recipe: type a name, press the close X → "Discard your changes?" → Keep editing keeps the name → close X again → Discard closes. **AC-5**
- [x] New recipe: same with Android back. **AC-5**
- [x] New recipe from a saved version (prefilled): close without changing anything → closes with no prompt; change one line → prompt shows. **AC-5**
- [x] New recipe: add only a photo → prompt shows. Type only spaces in the name → no prompt. **AC-5**
- [x] Edit an existing submission, change its name, press Android back → it leaves with no prompt (edit stays unguarded). **AC-2**, **AC-5**
- [x] House recipe: add one ingredient only → close X → prompt shows; Discard closes. **AC-5**
- [ ] **(iOS)** Swipe down on a dirty form → the sheet snaps back and the prompt shows. **AC-5**
- [x] Scan a shelf photo until the review list shows → close X → "Discard scan results?" → Keep reviewing keeps the list. **AC-6**
- [x] Same with the Cancel button and with Android back. **AC-6**
- [x] Scan with no results, a scan error, and Done after adding: each closes with no prompt. **AC-6**

## Busy

- [x] Start a scan; while "Reading your shelf" shows, press Android back → nothing happens, the close X is hidden. **AC-7**
- [ ] On the review list, tap Add; while adding, press Android back and the close X → nothing happens. **AC-7**
- [ ] Throttle the emulator network so saves are slow, save a new recipe; while "Saving" shows, press Android back, then the close X → nothing happens. **AC-7**
- [x] New recipe: tap submit and press Android back right away, during the duplicate check → nothing happens. **AC-7**
- [ ] **(iOS)** Swipe down while busy → the sheet snaps back, no prompt. **AC-7**

## After saving

- [x] Account menu → Submit a recipe → save → My Recipes shows your submission; Back → the screen you started on. **AC-8**
- [x] My Recipes → Submit a recipe → save → My Recipes, and Back leaves My Recipes (only one My Recipes in history). **AC-8**
- [ ] My Recipes → a recipe → My version → submit → save → a fresh My Recipes on top, showing the new submission; Back → the version screen. **AC-8**
- [x] New recipe save that fails (airplane mode) → the modal stays open with your edits and the error. **AC-8**
- [x] Service → Add house recipe (with an ingredient not yet in the 86 list) → save → the modal closes to Service with no prompt, and once the background refetch settles (a moment, no pull to refresh) that ingredient shows in the 86 list. **AC-9**
- [x] House recipe save that fails → the modal stays open with your edits and the error. **AC-9**

## Links inside the modal

- [x] New recipe: type a name that matches a catalog drink → tap the duplicate link → the recipe opens; Back → the form with every edit kept. **AC-10**
- [x] Signed out, Pantry → Scan your shelf → Sign in → the modal closes and Account opens; Back → Pantry. **AC-10**
- [x] New recipe opened from a version that was then deleted → My versions → the modal closes and My versions opens; Back → where you started. **AC-10**

## Gating

- [x] Mocktails only mode: open Submit a recipe → the mocktails unavailable notice shows in the modal; its back control closes it. **AC-11**
- [x] Signed in with Bartender Mode off, open `/bar-recipe-form` by link → you land on Home in one tab bar. **AC-11**

## Strings

- [x] Switch the app language to Spanish and one other locale; the close label and both prompts show translated. **AC-12**
