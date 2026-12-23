# 0104 rationale: modal capture flows on mobile

## Context

Spec 0102 put every non tab screen on one root native stack, pushed. It deferred modal presentation for the capture flows (pantry scan, the house recipe form, and new recipe) "if the push feels wrong in use", and feature 119 picked that up. This is the mobile app only (`apps/mobile`, Expo SDK 57, Expo Router 57, react-native-screens 4.26), built Android first, with iOS checked before the first store release (feature 118).

The three screens end in three different ways today. The shelf scan closes with `router.back()` and hides its back button while a photo is read, but Android back still works mid scan. The new recipe form replaces itself with My Recipes after a save. The house recipe form never leaves after a save and shows nothing to confirm it worked. None of them guards unsaved work: a back press on a half filled form drops it silently. The version editor is the one screen that already asks "Discard your changes?", using `usePreventRemove` and `Alert`.

A modal adds new ways to close: swipe down on iOS, plus Android back and an on screen control. Each one has to make the same call about unsaved work and running requests, or the screens will behave differently depending on how you closed them. Some links inside these screens also open other screens (a duplicate recipe, Sign in, My versions), and a modal makes "where does that open" a real question.

## Options considered

### Option 1: Native stack modal presentation per route, with one shared close guard

Keep the single root stack from spec 0102 and give the three routes `presentation: "modal"` through `Stack.Screen` options, listed in one readonly array. One hook built on `usePreventRemove` decides block, confirm, or allow for every close path.

**Pros**:
- No restructuring: spec 0102 called this out as addable per screen later.
- `usePreventRemove` already covers the swipe, Android back, and programmatic closes together, and the project already uses it.
- Real native sheet behavior on iOS for free.

**Cons**:
- iOS swipe behavior can't be checked on the Android emulator.
- Screens pushed from inside a modal follow the native stack's rules, which differ a little by platform.

### Option 2: A modal route group with its own nested stack

Move the three routes into a `(modals)` group with its own `_layout.tsx` stack, presented as a modal from the root.

**Pros**:
- Screens opened from inside a modal stay inside that modal's own stack, a clean mental model.
- Groups modal only options in one layout file.

**Cons**:
- Moves route files, which changes the route parser test, any route lists, and every `router.push` path's typed route.
- A nested stack per modal adds a navigator for three screens that each have one or two steps.
- More ways to get the "one tab bar" and deep link anchor rules from spec 0102 wrong.

### Option 3: An in screen React Native `Modal` overlay

Open each flow as a React Native `Modal` component on top of the calling screen instead of as a route.

**Pros**:
- Full control of the animation and dismissal with no navigation involvement.

**Cons**:
- The flows stop being routes: deep links, typed routes, and the route parser test from spec 0102 no longer cover them.
- Every entry point (six of them for new recipe) would need to host the overlay.
- Android back and iOS swipe handling would have to be rebuilt by hand.

## Rationale

Option 1 is the smallest change that meets every criterion. Spec 0102 chose one flat root stack and explicitly left modals as a per screen option, so changing presentation on three routes keeps every 0102 invariant (one tab bar, the `(tabs)` anchor for deep links, `goBackOrHome`) intact. Option 2 buys a cleaner inner stack for links that open from inside a modal, but only one such link (the duplicate recipe) needs to stay on top, and the native stack already handles that. It isn't worth moving route files and changing typed routes. Option 3 throws away routing, which breaks deep links and the route test for no gain.

The shared guard is the core of the decision. Swipe, Android back, the close X, the scan's Cancel button, and a screen's own navigation all go through `usePreventRemove`, so one pure `closeDecision({ busy, dirty })` decides every path the same way. "Busy" beats "dirty" because a prompt that lets you discard a running save leaves an unknown result behind. A `leaving` flag set before a screen's own navigation after a save is the same pattern the version editor already uses, which keeps the guard from asking about work that was just saved.

For the new recipe landing, the route beneath the modal comes from the root stack's navigation state rather than an entry param. Six call sites open new recipe, and only the two in My Recipes would need a param, so a param is easy to forget on the next entry point. Reading the stack covers every entry, today's and future ones, and stays a pure, tested function of one route name. The runner up (an entry param such as `from=my-recipes`) would work, but it puts the rule at every call site instead of in one place.

`presentation: "modal"` was picked over `fullScreenModal` and `formSheet` with the engineer. It gives the iOS page sheet with swipe to close, which is why the guard exists, and a plain full screen slide on Android. That fits long, keyboard heavy forms and the camera flow, where a resizable sheet would fight the keyboard. The close X goes where the chevron was, so no screen layout changes and the control reads as "dismiss" rather than "go back".

An independent cross check of the draft found that a `leaving` flag set in the same tick as the navigation would still trip the discard prompt, because `usePreventRemove` reads a render time value. The spec therefore routes every post save exit through a state change and an effect. It also considered `router.dismissTo("/my-recipes")` as a simpler landing rule, but rejected it: when no My Recipes is in history it replaces the modal in place, which risks keeping modal presentation for My Recipes. Opening Sign in from the scan after closing it means you return to Pantry rather than the scan after signing in, an accepted cost of keeping Account out of the modal.
