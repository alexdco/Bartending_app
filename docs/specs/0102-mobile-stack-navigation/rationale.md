# 0102. Root stack over native tabs: rationale

## Context

The mobile app (`apps/mobile`, Expo Router 57) renders every route in `src/app/` as a child of one native tab bar (`NativeTabs` in `src/components/app-tabs.tsx`); there is no stack layout anywhere. Forty screen files exist and code pushes to about 25 of them, and 21 screens draw their own back button, so they were written assuming a stack.

Two failures follow on Android, both confirmed on the emulator on 2026-12-21:
- **Launch crash.** Android's bottom navigation holds at most 6 items. The bar declared 7 (8 with Service, which showed for guests too because Bartender Mode defaults on), so the app crashed at launch with `[RNScreens] Attempt to insert TabsScreen at index 6`.
- **Unreachable screens.** Routes outside the bar never open: tapping a recipe card on Home or Search does nothing, and so does the Home Learn card. Marking a tab `hidden` does not help: Expo Router's own types state a hidden tab "cannot be navigated to in any way", so Quizzes (hidden since it shipped) has never been reachable on mobile.

The forces: Android's hard 6 tab cap; shared screens (a recipe opens from Home, Search, Popular, Saved, and more) that should exist once; the existing in screen `BackButton` pattern; deep links (auth email callback, password reset, bar invites) that land on non tab screens; and a Windows only dev setup, so iOS cannot be checked locally.

## Options considered

### Option 1: Fix in place, hidden tabs for everything off the bar
Keep the single tabs layout and mark every non tab route `hidden`.
**Pros**: smallest diff.
**Cons**: does not work; hidden native tabs cannot be navigated to at all (proven on the emulator with Learn).

### Option 2: Root stack over a `(tabs)` group (chosen)
A header hidden native stack at the root; the six tabs in a `(tabs)` group; all other screens on the stack above.
**Pros**: each screen file exists once; matches the screens already written with their own back button; deep links get a sensible screen beneath; the standard Expo Router structure.
**Cons**: the tab bar is hidden on detail screens; tab destinations reached from stack screens need `navigate` rather than `push` to avoid a duplicate tabs route.

### Option 3: A stack inside each tab
Each tab folder gets its own stack, so the tab bar stays visible and each tab keeps its own history.
**Pros**: the tab bar is always one tap away; per tab history like many large apps.
**Cons**: shared screens must be declared in several tab groups (or via shared group syntax), multiplying files and route ambiguity; more native screens alive at once; the biggest change for a team of one.

### Option 4: Root stack, plus stacks in some tabs
Option 2, with tab stacks only where a tab has a deep flow of its own.
**Pros**: flexibility where it matters.
**Cons**: two navigation patterns to reason about; no tab has a proven need for it today.

## Rationale

Option 1 is ruled out by the framework itself. Between the working options, the deciding force is that most detail screens are shared across many entry points: Option 2 keeps each one as a single file on a single stack, while Option 3 would duplicate them per tab for the benefit of keeping the tab bar visible, which nobody has asked for. Option 2 also fits what the code already assumes (21 screens with their own back button, `router.push` everywhere) and keeps deep links simple with `initialRouteName`.

Choices made in the conversation, each the recommended pick: keep today's six tabs; keep in screen back buttons and hide the native header (avoids touching 21 screens and adding per route translated titles); show the badge bar on tab screens only; push everything for now (modals deferred); Android back goes to Home then exits (the common bottom tab pattern); deep links get Home beneath; remove back buttons from tab screens; verify with a manual `verify.md` plus a route matching vitest test (no new e2e tool); Android now, iOS as a follow up before store release.

Calls made while writing (runner up in brackets): `router.dismissTo` for every tab destination, because in Expo Router 57 the root stack's `NAVIGATE` reuses a route only when it is the one showing, so `push`, `navigate`, and `replace` from a stack screen each add a second tabs route, while `dismissTo` pops back to the existing one [`navigate`, which the first draft chose and the cross check disproved in `StackRouter.js`]; a route test built on the TypeScript parser that also forbids raw router calls to tab paths (revised below), because typed routes only check locally after the dev server generates gitignored types [rely on `tsc` and typed routes alone]; remove the `as never` casts [keep them]; `anchor` rather than the older `initialRouteName` [`initialRouteName`, still read as a fallback]; big bang on one branch, since the change is client only with no data and reverts cleanly [feature flag, which cannot gate a file system route layout].

A same model cross check of the first draft found the `navigate` and `replace` mistake, the missing feature folder call sites, the gitignored typed routes, the overlay order risk, and the route test gaps; all were fixed in this version.

### Revision 2026-12-21: tab destinations go through `goToTab`

On the emulator the tab to tab buttons on Home, Popular, and Drink ideas did nothing. The `dismissTo` everywhere rule rested on one wrong claim, that from a tab screen `dismissTo` "simply switches tabs". In Expo Router 57 `getNavigateAction` sends each action to the deepest navigator where the target and current state diverge (`findDivergentState`). From a tab, that is the tab navigator. The action becomes `JUMP_TO` only when that navigator's type is `expo-tab`, and `NativeTabs` reports `tab`, so a `POP_TO` reaches `TabRouter`, which has no case for it and returns `null`. React Navigation treats a `null` from the targeted navigator as handled and keeps the state, so nothing happens and no error shows. From a stack screen the divergent navigator is the root stack, where `POP_TO` works, which is why AC-9 passed.

Options weighed for shared components that render on tabs:
- **`goToTab` helper choosing by `router.canDismiss()` at press time (chosen).** One call for every tab destination, decided when tapped, so a component does not need to know where it renders. `canDismiss()` is true exactly when a stack screen sits above `(tabs)`, given the invariant that tabs hold no nested stack. Works in handlers and effects (the guards), and the choice is a pure, testable function.
- A `useGoToTab()` hook reading `useSegments()` [runner up]. Also public API, but it decides at render time rather than press time, a hook cannot be called from the plain `goBackOrHome` helper, and whether the Home index reports a `(tabs)` segment is a detail we would be relying on.
- Pick the method per call site by where it renders. Breaks for the hero, carousels, and `BackButton`, which is the original reason for one rule.
- `router.navigate` everywhere. Rejected again: from a stack screen it stacks a second tab bar (AC-9).

A cross check of this revision confirmed the `canDismiss` and `navigate` paths in the source, and found one edge: a stack screen with nothing behind it (where `goBackOrHome` falls back to Home) gives `canDismiss()` false, so `goToTab` would put the tabs on top of it. `dismissToTab`, always `dismissTo`, covers that one caller. It also named `TAB_PATHS` as the single list of tab paths and pinned how the route test spots the helpers.

The route test changes with it: raw `push`, `navigate`, `replace`, and `dismissTo` to a tab path all fail, and `goToTab` or `dismissToTab` to a non tab path fails. New AC-12 covers tab to tab navigation.
