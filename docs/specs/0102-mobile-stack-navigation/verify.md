# 0102 verify: mobile stack navigation

Run on the Android emulator with Expo started from `apps/mobile` (`npx expo start -c`). If the app sits on the splash screen, open it through `exp://127.0.0.1:8081` (adb reverse on port 8081). Pass the age gate with "Yes, I am" unless a step says otherwise.

## Launch and tab bar

- [ ] App launches with no red error screen. **AC-1**
- [ ] Tab bar shows exactly six tabs: Home, Search, Pantry, Shopping list, Drink ideas, Popular. **AC-1**
- [ ] Repeat the two checks signed in with Bartender Mode on, then off, and in mocktails only mode. **AC-1**
- [ ] Every tab shows the account badge bar and no back button. **AC-7**

## Stack screens open, back returns

For each row: open it, check the tab bar and badge bar are hidden and an in screen back button shows, press it, check you are back where you started with scroll and input kept. Repeat once with the Android system back. **AC-2**, **AC-3**, **AC-4**

- [ ] Home recipe card → recipe
- [ ] Search result (after typing a query) → recipe, back keeps the query
- [ ] Popular recipe → recipe
- [ ] Home "Learn the bar" → Learn → a category → an article
- [ ] Learn → Quizzes → a quiz
- [ ] Recipe → More like this; Recipe → My version
- [ ] Account badge as guest → Account
- [ ] Signed in: menu → Account, Submit a recipe, My recipes, Service (Bartender Mode on)
- [ ] Home → Saved, Saved → a collection, Saved → versions → a version → edit
- [ ] Party list → a party; Starter kit; Taste profile; Pantry → scan

## Back behavior on tabs

- [ ] On Search, system back → Home. On Home, system back → app exits. **AC-5**

## Tab destinations from stack screens

- [ ] From a stack screen, follow each action that goes to a tab (Home, Search, Pantry, Shopping list, Popular by region). You land on that tab; system back goes to Home, then exits; no second tab bar ever appears. **AC-9**
- [ ] From a recipe, go to Popular by region: Popular opens with that region selected. **AC-9**
- [ ] Open a stack screen by deep link (no history), press its back button: you land on Home in the one tab bar. **AC-9**
- [ ] Mocktails only mode: open Quizzes, tap "go to Search": Search shows in the one tab bar; the back button on the hidden screen also works. **AC-8**, **AC-9**
- [ ] With the account menu open, Android system back closes the menu and stays on the same tab. **AC-5**

## Tab to tab

Start each row on the named tab, with no stack screen open. Each must switch tabs in the same tab bar; none may do nothing. **AC-12**

- [ ] Home hero "Search recipes" → Search
- [ ] Home drink ideas "Go to pantry" (with an empty pantry) → Pantry; "See more" → Drink ideas
- [ ] Home Popular by region "See more" → Popular on that region; a region shortcut → Popular on that region
- [ ] Drink ideas "Go to pantry" (both empty states) → Pantry
- [ ] Popular "browse all" → Search
- [ ] On Home, an action that goes to Home: nothing changes, no error
- [ ] Tap one Home region shortcut, come back to Home, tap a different one: Popular shows the second region
- [ ] Signed in with Bartender Mode off, open `/service` by link: the guard lands on Home in one tab bar **AC-9**
- [ ] Open a stack screen with nothing behind it (cold start deep link without the anchor taking effect, if reproducible) and press back: Home in one tab bar, nothing beneath **AC-9**

## Deep links (cold start)

- [ ] Close the app. Run `adb shell am start -a android.intent.action.VIEW -d "exp://127.0.0.1:8081/--/auth/reset-password" host.exp.exponent`. Reset password shows; back lands on Home. **AC-6**
- [ ] Same for a bar invite path. **AC-6**
- [ ] Clear app data (age gate unconfirmed), then cold start on the reset password link: the age gate covers the screen; after confirming, reset password shows. **AC-11**
- [ ] Warm: with the app open on a recipe, fire the reset password link: it opens, and back eventually lands on Home in one tab bar. **AC-6**, **AC-9**

## Gating

- [ ] Signed in, Bartender Mode off: menu has no Service item. **AC-8**
- [ ] Mocktails only mode: no account menu; opening `/service` or `/quizzes` shows the hidden state. **AC-8**

## Automated

- [ ] `pnpm test` passes, including `src/navigation/route-paths.test.ts` and its negative fixtures (a missing path, a `push("/pantry")`, a `dismissTo("/pantry")`, and a `goToTab("/recipe/1")` are rejected, and `TAB_PATHS` matches `(tabs)/`) and `src/navigation/go-to-tab.test.ts`. **AC-10**, **AC-12**
- [ ] `npx tsc --noEmit -p apps/mobile` passes (after starting the dev server once, so typed routes exist), and no navigation call carries `as never`. **AC-10**
