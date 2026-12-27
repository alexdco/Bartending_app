# 0102. Root stack over native tabs for mobile navigation

**Date**: 2026-12-21
**Status**: In Progress (the six tab set in AC-1, AC-7, AC-9 and AC-12 is replaced by the four tabs of [spec 0106](../0106-mobile-bolder-look/index.md))

## Summary

On Android the mobile app could not open any screen outside the tab bar (recipes, Learn, Account, Service), and with more than 6 tabs it crashed at launch. This spec puts one stack (a pile of screens you push on and go back from) above the tab bar: the 6 tabs live in a `(tabs)` route group, and every other screen opens on the stack above them, full screen, with its own back button. Nothing changes in the database, API, or URLs; it is a reshuffle of files under `apps/mobile/src/app/` plus a few behavior fixes.

## Requirements

**User stories**:
- As a mobile user, I want tapping a recipe, Learn, Account, or any other link to open that screen, so the app is usable on Android.
- As a mobile user, I want back (on screen or the Android system button) to take me where I came from, so I never get stuck or thrown out of the app.
- As a bartender, I want to reach Service from the account menu, so it no longer costs a tab.

**Acceptance criteria**:
- **AC-1**: On Android the app launches without the `[RNScreens] ... supports at most 6 items` crash, and the tab bar shows exactly six tabs in this order: Home, Search, Pantry, Shopping list, Drink ideas, Popular. This holds for a guest, a signed in user with Bartender Mode on and off, and mocktails only mode.
- **AC-2**: Every screen outside the tab bar opens when navigated to in app. At minimum: a recipe card on Home, Search, and Popular opens the recipe; the Home "Learn the bar" card opens Learn; Learn opens a category, an article, Quizzes, and a quiz; the account badge opens Account (guest) or the account menu (signed in); the menu items Account, Submit a recipe, My recipes, and Service open their screens.
- **AC-3**: A stack screen opens full screen above the tabs with the default push (slide in) animation: the tab bar and the account badge bar are not visible, no native header is drawn, and the screen shows its own in screen back button. The screens that lack one today get one (list in Build plan task 4); `auth/callback` is exempt because it only redirects.
- **AC-4**: Back from a stack screen (the in screen button or the Android system back) returns to the previous screen, and finally to the tab it was opened from, with that tab's state kept (scroll position, search text, filters).
- **AC-5**: On Android, system back on a tab other than Home switches to Home; system back on Home exits the app.
- **AC-6**: Opening the app from a link straight onto a stack screen (`auth/callback`, `auth/reset-password`, `bar-invite-accept`) shows that screen with the tabs (Home) beneath it, so back lands on Home instead of exiting.
- **AC-7**: The six tab screens show no back button, and the account badge bar shows on every tab screen.
- **AC-8**: Learn, Quizzes, and Service are stack screens, not tabs. Learn is reached from the Home card; Service appears in the account menu only while Bartender Mode is on (signed in users only, since the menu is theirs); in mocktails only mode the account menu stays absent and the Service and Quizzes screens stay hidden by `withMocktailsHidden`, with a working back button and a "go to Search" action that lands on the existing Search tab.
- **AC-9**: Going from a stack screen to a tab destination (for example `/`, `/search`, `/pantry`, `/shopping-list`, `/drink-ideas`, `/popular`), by any action including the back button's home fallback and guard redirects, lands on that tab in the one existing tab bar, with any params applied (for example the Popular region): no second tab bar is stacked, and back from there does not reveal a duplicate.
- **AC-10**: A vitest test fails when code under `apps/mobile/src` navigates to a path that matches no route file, calls any router method (`push`, `navigate`, `replace`, or `dismissTo`) with a tab path, or calls `goToTab` or `dismissToTab` with a path that is not a tab (tab paths go only through those two helpers, see Navigation rules); no navigation call carries an `as never` cast.
- **AC-11**: On a cold start from a link, the age gate (when not yet confirmed) and the splash overlay draw above the linked stack screen, never beneath it.
- **AC-12**: Going from a tab screen to another tab, by any action, switches to that tab in the same tab bar with any params applied. At minimum: the Home hero "Search recipes", the Home drink ideas "Go to pantry" and "See more", the Home Popular by region "See more" and the region shortcuts (Popular opens on that region), the Drink ideas "Go to pantry" buttons, and the Popular "browse all" action. No button that targets a tab does nothing.

## Decision

**Chosen option**: Option 2: Root stack over a `(tabs)` group.

The root layout becomes a native stack with header hidden; the six tab screens move into `src/app/(tabs)/` whose layout renders the native tab bar; every other route stays where it is and opens on the root stack.

**Implementation skills**: `react-native-best-practices` (`callstackincubator/agent-skills`, `.agents/skills/react-native-best-practices/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Route layout (target)**:

| Path | Role |
|---|---|
| `src/app/_layout.tsx` | Providers unchanged. Inside them, in this order: `AnimatedSplashOverlay`, then `<Stack screenOptions={{ headerShown: false }} />`, then `AgeGateOverlay`; both overlays absolutely positioned and mounted outside the `Stack`, so they draw above any stack screen (AC-11). Exports `unstable_settings = { anchor: "(tabs)" }` so a deep link puts the tabs beneath (AC-6). The default export is renamed from `TabLayout` to `RootLayout`, and it no longer imports `AppTabs`. |
| `src/app/(tabs)/_layout.tsx` | The only place that renders `AppTabs` (header badge bar plus `NativeTabs`). `NativeTabs` gets `backBehavior="initialRoute"` written out explicitly; it is already the library default, kept visible as documentation (AC-5). The account menu `Modal` stays inside `HeaderBadge` here. |
| `src/app/(tabs)/index.tsx`, `search.tsx`, `pantry.tsx`, `shopping-list.tsx`, `drink-ideas.tsx`, `popular.tsx` | The six tabs, moved from `src/app/`. URLs do not change (a `(group)` folder adds no path segment). |
| everything else under `src/app/` | Stack screens, unmoved: `account`, `auth/*`, `bar-invite*`, `bar-recipe-form`, `bartender-build/*`, `bartender-search`, `favorites`, `learn/*`, `my-recipes/*`, `pantry-scan`, `party/*`, `quizzes/*`, `recipe/*`, `saved/*`, `seasonal/*`, `service`, `starter-kit`, `taste-profile`. |

`AppTabs` (`src/components/app-tabs.tsx`) keeps the six `NativeTabs.Trigger`s only; the `hidden` triggers for `learn`, `quizzes`, and `service` are removed, since those routes are no longer children of the tabs. The badge bar stays inside `AppTabs`, which is what limits it to tab screens (AC-7). `app-tabs.web.tsx` (stale starter, per spec 0018) is left alone.

**Navigation rules**:
- Into a stack screen: `router.push` (unchanged call sites).
- **To any tab path (`/`, `/search`, `/pantry`, `/shopping-list`, `/drink-ideas`, `/popular`), from anywhere: `goToTab(href)` from `src/navigation/go-to-tab.ts`.** No single router method works from both places in Expo Router 57:
  - From a stack screen, `push`, `navigate`, and `replace` all add a second `(tabs)` route (the root stack's `NAVIGATE` reuses a route only if it is the one showing). `dismissTo` (a `POP_TO`) is right: it closes stack screens down to the existing `(tabs)` and switches tab with nested params (AC-9).
  - From a tab screen, `dismissTo` does nothing. Expo Router aims each action at the deepest navigator where the target and current state diverge, which here is the tab navigator itself (`findDivergentState`, called from `getNavigationAction.js`). It turns the action into `JUMP_TO` only for `expo-tab` navigators, but `NativeTabs` reports type `tab`, so the `POP_TO` reaches `TabRouter`, which has no case for it; React Navigation then counts the action handled and keeps the state unchanged. `navigate` is right here: `NativeBottomTabsRouter` handles `NAVIGATE` and switches tab with params (AC-12).
  - `goToTab` decides at press time: `router.canDismiss() ? router.dismissTo(href) : router.navigate(href)`, using the `router` singleton imported from `expo-router` (not the `useRouter` hook), so it works in handlers and effects and mocks cleanly in tests. `canDismiss()` is true only when some stack in the focused branch holds more than one route; the tabs hold no nested stack, so it is true exactly when a stack screen sits above `(tabs)` (Key invariants). The choice is a pure function, `tabMethod(canDismiss: boolean): "dismissTo" | "navigate"`, unit tested; `goToTab` is the thin side effect wrapper. Its parameter is typed to the six tab paths so a stack path does not compile. The same module exports `TAB_PATHS` (`as const` tuple of the six literal paths, the one source for the helper's types and the route test), `TabPath` (`(typeof TAB_PATHS)[number]`), and `TabHref` (`TabPath | { readonly pathname: TabPath; readonly params?: Readonly<Record<string, string>> }`), written by hand because typed routes exist only after the dev server generates them.
  - `dismissToTab(href: TabHref)` always calls `router.dismissTo`. It is for a caller that knows it is on a stack screen with nothing behind it, which today is only the `goBackOrHome` fallback: there the root stack holds one route, so `canDismiss()` is false and `goToTab` would `navigate`, putting the tabs on top of the screen, while a `POP_TO` that finds no `(tabs)` replaces the screen with it.
  - `goToTab` to the tab already showing (for example `/` on Home) is a harmless tab router no op.
  - Shared components (the hero, carousels, region shortcuts, the mocktails and Bartender Mode guards) call `goToTab` and need not know where they render. It is a plain function, not a hook, so it works inside event handlers and effects alike.
- Call sites to convert (find all with the route test in Build plan task 6): every tab destination, written as `router.dismissTo(<tab path>)` after the first build, becomes `goToTab(<tab path>)`. That is `(tabs)/drink-ideas.tsx` (two), `(tabs)/popular.tsx`, `favorites.tsx`, `seasonal/[slug].tsx`, `homepage/hero.tsx`, `homepage/drink-ideas-carousel.tsx` (two), `homepage/popular-by-region-carousel.tsx`, `homepage/region-shortcut-row.tsx`, `party/party-plan-screen.tsx`, `starter-kit/starter-kit-screen.tsx`, `taste-profile/taste-profile-screen.tsx` (two), and two former `replace`s: `src/service/use-bartender-mode-guard.ts` and `src/mocktails/mocktails-unavailable.tsx`. The third, `goBackOrHome` in `src/components/back-button.tsx`, falls back to `dismissToTab("/")` and drops its `router` parameter (it uses the `expo-router` singleton); update both callers, `back-button.tsx` and `src/app/bartender-build/[kind]/[id].tsx`.
- `router.replace` between two stack screens stays (for example `auth/callback` to `auth/reset-password` or `/account`).

**Value sourcing**:
| Action | Value produced / displayed | Source |
|---|---|---|
| Render tab bar | Which six tabs, and their order | Fixed list in `AppTabs` (this spec, AC-1) |
| Render account menu | Whether the Service item shows | `profile.bartenderModeEnabled` from `useProfile()`, default `true` (spec 0023) |
| Render account menu | Whether the menu exists | `isLinked` from `useSession()` and `useMocktailsOnly()` (specs 0018, 0063) |
| Guard Service, Quizzes | Hidden in mocktails only mode | `withMocktailsHidden` on those screens (spec 0063), unchanged |
| Deep link cold start | Screen beneath the linked one | `unstable_settings.anchor = "(tabs)"`, so Home |
| Android back on a tab | Where it goes | `backBehavior="initialRoute"` on `NativeTabs`, so Home |
| Any tab destination | Which router method runs | `router.canDismiss()` at press time, mapped by `tabMethod` (true: `dismissTo`, false: `navigate`); `dismissToTab` always `dismissTo` |
| Route test, helper types | The six tab paths | `TAB_PATHS` in `src/navigation/go-to-tab.ts`, asserted equal to the files in `src/app/(tabs)/` |

**Key invariants**:
- No more than 6 visible tab triggers, ever (Android hard limit). A new top level destination goes on the stack or replaces a tab; it never becomes a 7th tab.
- Never mark a route `hidden` to make it reachable off the bar: a hidden native tab "cannot be navigated to in any way" (Expo Router types). Off bar screens belong on the root stack.
- Exactly one tabs route on the root stack at any time, at index 0. Tab paths are reached only through `goToTab` (or `dismissToTab` from the back fallback).
- No tab screen nests its own stack. `goToTab` relies on `canDismiss()` being false on a tab; if a tab ever gains a nested stack, revisit `tabMethod` (it would need the root stack index instead).

**Security model**: no change. Service stays gated by Bartender Mode in the menu and by `withMocktailsHidden` on the screen; Account and the menu keep their current session checks.

**Configuration required**: none.

**Critical test scenarios**:
- Happy path: guest launches on Android, sees 6 tabs, taps a Home recipe card, the recipe opens without the tab bar, back returns to Home at the same scroll position. Verifies **AC-1**, **AC-2**, **AC-3**, **AC-4**.
- Navigation to a tab from a stack screen: from a recipe, an action that goes to Pantry lands on the Pantry tab; system back then goes to Home and then exits, never to a second tab bar. Verifies **AC-5**, **AC-9**.
- Tab to tab: on Home tap a region shortcut; Popular opens on that region in the same tab bar. On Drink ideas tap "Go to pantry"; Pantry shows. Unit: `tabMethod(true)` is `dismissTo`, `tabMethod(false)` is `navigate`; with `router` mocked, `goToTab` and `dismissToTab` call the expected method with the href unchanged, string and object form. Verifies **AC-12**.
- Lone stack screen: open a stack screen with nothing behind it and press its back button; Home shows in one tab bar with nothing beneath. Verifies **AC-9**.
- Cold start deep link: with the app closed and the age gate not yet confirmed, open a password reset link; the age gate covers it, then reset password shows, and back lands on Home. Verifies **AC-6**, **AC-11**.
- Redirect to a tab: in mocktails only mode open Quizzes, tap "go to Search"; Search shows in the one tab bar. Verifies **AC-8**, **AC-9**.
- Gating: signed in with Bartender Mode off, the menu has no Service item; in mocktails only mode there is no menu and `/service` shows its hidden state. Verifies **AC-8**.
- Bad path: the test's negative fixtures (a path with no route file, a `push("/pantry")`, a `dismissTo("/pantry")`, and a `goToTab("/recipe/1")`) each make it fail. Verifies **AC-10**.

## Build plan

Tracer Bullet: task 1 proves the whole new shape with one thread (Home, a recipe, back) before the rest is moved and polished.

Revised 2026-12-21: the first build turned every tab destination into `router.dismissTo`, which works from stack screens but does nothing from a tab (AC-12). Tasks 5 and 6 now send every tab destination through `goToTab` (and the back fallback through `dismissToTab`); the existing `dismissTo` calls are the ones to convert.

Already in the working tree (uncommitted, from the session that found this bug): the Home "Learn the bar" card (`src/homepage/learn-card.tsx`, strings in all 9 locales), the Service item in the account menu, and `learn`/`service` marked `hidden` in `AppTabs`. Task 2 replaces the `hidden` triggers; the card and menu item are kept.

1. Tracer thread: create `src/app/(tabs)/_layout.tsx` rendering `AppTabs`; move the six tab screens into `src/app/(tabs)/` (they use only `@/` imports and nothing imports them, so the move is safe); change the root `_layout.tsx` per the Route layout table (overlay order, header hidden `Stack`, `anchor: "(tabs)"`, `RootLayout` name, no `AppTabs`). Prove on the Android emulator: 6 tabs, Home recipe card opens the recipe full screen, back returns to Home. Satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-11**.
2. In `AppTabs`, delete the `hidden` triggers for `learn`, `quizzes`, `service` and write `backBehavior="initialRoute"` on `NativeTabs`. Confirm the Learn card, Learn to Quizzes, and the Service menu item open their screens, and that Android back with the account menu open closes the menu. Satisfies **AC-2**, **AC-5**, **AC-8**.
3. Remove the in screen back button from the five tab screens that draw one (`search`, `pantry`, `shopping-list`, `drink-ideas`, `popular`). Satisfies **AC-7**.
4. Add the existing `BackButton` component to the stack screens that lack one: `auth/reset-password`, `my-recipes/new`, `my-recipes/[id]/edit`, `pantry-scan`, `party/index`, `party/[id]`, `recipe/[id]/my-version`, `saved/index`, `saved/[id]`, `saved/made-it`, `saved/versions/index`, `saved/versions/[id]/index`, `saved/versions/[id]/edit`, `service`, `starter-kit`, `taste-profile` (not `auth/callback`). Satisfies **AC-3**.
5. Add `src/navigation/route-paths.test.ts`, written before the conversion so it lists every offending call site:
   - Parse each `.ts`/`.tsx` file under `src/` (excluding `*.test.*` and `src/components/app-tabs.web.tsx`, the stale web starter) with the TypeScript compiler API (`ts.createSourceFile`), not regex.
   - Collect paths from the first argument of `push`, `navigate`, `replace`, and `dismissTo` calls, and of `goToTab` and `dismissToTab` calls (matched by name, only where imported from `@/navigation/go-to-tab`; `go-to-tab.ts` itself is excluded). Ignore `canDismiss`, `canGoBack`, and `back`. Paths also come from `href` JSX props, and from `pathname:` properties in object literals. Handle string literals, template literals (each `${...}` stands for one dynamic segment), and both branches of a conditional expression. Skip values that are not paths (external URLs such as `PRIVACY_POLICY_URL`, identifiers that cannot be resolved).
   - Build the route set from files under `src/app/` (excluding `_layout`, `+` files, and `.web` variants): strip `(group)` segments and a trailing `/index`; `[x]` matches any one segment, `[...x]` matches the rest.
   - Fail when a path matches no route, when `push`, `navigate`, `replace`, or `dismissTo` targets a tab path, or when `goToTab` or `dismissToTab` targets a path that is not a tab. Assert `TAB_PATHS` equals the paths derived from `src/app/(tabs)/`. Rewrite the existing cases that accept `dismissTo` to a tab.
   - Include negative fixtures (a missing path, a `push("/pantry")`, a `dismissTo("/pantry")`, and a `goToTab("/recipe/1")`) that the checker must reject, and a positive one (`goToTab({ pathname: "/popular", params: { region } })`).
   Satisfies **AC-10**.
6. Add `src/navigation/go-to-tab.ts` (`TAB_PATHS`, `TabPath`, `TabHref`, pure `tabMethod`, `goToTab`, `dismissToTab`) with `go-to-tab.test.ts` beside it (both `tabMethod` branches; with `expo-router` mocked as `{ router: { canDismiss, dismissTo, navigate } }`, each helper calls the right method with the href unchanged, string and object form). Convert every tab destination the test flags to `goToTab` (see Navigation rules), including the former `replace` sites and the `goBackOrHome` change; check each on the emulator from a tab screen and from a stack screen. Remove every `as never` cast on navigation calls (`learn/index.tsx`, `learn/[category]/*`, `quizzes/*`, `popular.tsx`, `service.tsx`, `bartender-search.tsx`, the bartender build push). Note that `tsc` only checks typed routes after the dev server has generated `.expo/types/router.d.ts`, which is gitignored, so on a clean checkout and in CI the route test is the real guard. Satisfies **AC-8**, **AC-9**, **AC-10**, **AC-12**.
7. Deep link check: cold start the app on `exp://127.0.0.1:8081/--/auth/reset-password` (and the bar invite path) with the age gate unconfirmed, and again warm (the app already open on a stack screen); confirm the gate covers the screen and Home is beneath. Satisfies **AC-6**, **AC-11**.
8. Run [verify.md](verify.md) end to end on the Android emulator. Satisfies **AC-1** through **AC-9**, **AC-11**, **AC-12**.

## Migration plan

**Strategy**: big bang within one branch (small, client only, no data).
**Phases**:
1. Tasks 1 to 2 land together; the app is unusable on Android until both are in.
2. Tasks 3 to 7 follow on the same branch before merge.
**Rollback**: revert the branch; no data, URLs, or server contracts change.
**Risks**: a raw router call to a tab path left unconverted either stacks a second tab bar (`push`, `navigate`, `replace` from a stack screen) or does nothing (`dismissTo` from a tab); the route test forbids both. It cannot catch `canDismiss()` giving a wrong answer at runtime (for example in an effect before navigation state settles); the AC-9 and AC-12 emulator rows are the guard for that (the route test and verify.md catch it); overlays drawn in the wrong order hide the age gate behind a native screen (AC-11 check); iOS behaves differently in a way not seen on Android (follow up below).

## Consequences

**Positive**:
- Every existing screen becomes reachable on Android, which was broken for all non tab screens.
- The 6 tab limit is now a stated invariant, so a future destination cannot crash the app at launch.
- The route test catches dead links and duplicate tab bar mistakes in CI, not just on a device.

**Negative / tradeoffs**:
- Stack screens hide the tab bar, so switching tabs from a recipe takes a back tap first.
- Guests lose Service (it was only visible to them through the Bartender Mode default, not through a real bar).
- Six files move, so their git history shows as a rename.
- Everyone writing mobile code must use `goToTab` for tab paths; the route test enforces it.
- `goToTab` leans on Expo Router internals (`canDismiss`, how an action picks its target navigator) that a later major could change; the AC-9 and AC-12 verify steps recheck it on each upgrade.

**Neutral**:
- Modal presentation for capture flows (pantry scan, forms) is deferred; it can be added per screen later without restructuring.
- Web (`app-tabs.web.tsx`) is untouched.

## Follow-up

- [ ] Verify the new navigation on iOS (device or EAS development build) before the first App Store submission.
- [ ] Consider modal presentation for `pantry-scan`, `bar-recipe-form`, and `my-recipes/new` if the push feels wrong in use.
- [ ] `apps/mobile/AGENTS.md` key files row for `app-tabs.tsx` says "hidden routes are declared here with `hidden`", which is now wrong; /sync should update it to point at the root stack and the 6 tab invariant.
