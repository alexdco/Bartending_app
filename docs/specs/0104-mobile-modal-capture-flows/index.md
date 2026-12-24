# 0104. Modal capture flows on mobile

**Date**: 2026-12-23
**Status**: In Progress

## Summary

The three mobile screens where you capture something (the pantry shelf scan, the house recipe form, and the new recipe form) now open as modals (screens that slide up over where you were and close back down) instead of being pushed like every other screen. Each one gets a close X, asks before throwing away unsaved work, and cannot be closed while a scan or save is still running. After a save they close back to a sensible place: new recipes show you My Recipes, house recipes show you Service. Every other screen keeps pushing on the stack exactly as spec 0102 set up.

## Requirements

**User stories**:
- As a home bartender, I want scanning my shelf or writing a recipe to feel like a quick task I step into and out of, so I always land back where I started.
- As someone halfway through a form, I want the app to ask before a stray swipe or back press throws my work away.
- As a bar owner adding a house recipe, I want the form to close back to Service and Service to show the new recipe's ingredients in its 86 list, so I know the save worked.

**Acceptance criteria**:
- **AC-1**: `pantry-scan`, `bar-recipe-form`, and `my-recipes/new` open as modals from every entry point (Pantry "Scan your shelf", Service "Add house recipe", the account menu "Submit a recipe", My Recipes, the search submission prompt, and a recipe version's submit action). On iOS each shows as a page sheet (the screen behind peeks at the top); on Android each slides up from the bottom and covers the screen. No tab bar or badge bar shows on them.
- **AC-2**: Every other route keeps the push presentation from spec 0102, including the edit submission screen (`my-recipes/[id]`), the version editor, Account, and every screen opened from inside a modal.
- **AC-3**: On the three modal screens, a close X sits where the back chevron was (top left, 44 point touch target, accessibility label "Close", translated). Closing returns you to the screen you opened it from with its scroll position and input kept. A modal opened by a deep link with nothing beneath it closes to Home in the one tab bar.
- **AC-4**: An untouched modal closes right away from all three close paths: swipe down (iOS), Android system back, and the close X.
- **AC-5**: A form with unsaved edits asks "Discard your changes?" with **Keep editing** and **Discard** before closing, on all three close paths. Keep editing leaves every field exactly as it was; Discard closes. Unsaved edits mean: for a new recipe, any of name, ingredient lines, instructions, glass, alcoholic status, note, display name, or photo differs from the values the form opened with (blank defaults, or the prefill from a saved version), ignoring leading and trailing spaces; for a house recipe, any text field is not blank after trimming or at least one ingredient was added. Editing an existing submission (`my-recipes/[id]`) stays a pushed screen with no discard prompt, as today.
- **AC-6**: A shelf scan showing its review list (results found, not yet added) asks "Discard scan results?" with **Keep reviewing** and **Discard** before closing, on all three close paths and on its **Cancel** button. Every other scan state (picking a photo, no results, an error, the scan limit notice, done after adding) closes without asking.
- **AC-7**: While a scan is reading a photo, while scan results are being added to the pantry, or while a recipe or house recipe save request is in flight, swipe down, Android back, and the close X do nothing. On the scan the X is hidden while a photo is read (as today) and shown but inert while results are added; on the two forms the X stays shown but inert. "In flight" for a new recipe starts when you tap submit, including the duplicate check that runs before the save. Once the request finishes, AC-4 to AC-6 apply again.
- **AC-8**: Saving a new recipe successfully closes the modal with no discard prompt. If the screen beneath the modal is My Recipes, you land on it. Otherwise My Recipes opens on top of the screen you came from, and Back from My Recipes returns to that screen. This holds even when My Recipes sits further back in history (for example My Recipes → a recipe → submit): you get a fresh My Recipes on top, a known and accepted edge. A failed save keeps the modal open with your edits and the existing error message.
- **AC-9**: Saving a house recipe successfully closes the modal back to Service with no discard prompt, and Service shows the refreshed bar data: every ingredient of the new recipe is in the 86 list. Service has no list of house recipes by name, and this feature does not add one; a house recipe appears under Current menu only once it is put on the menu, which is unchanged. A failed save keeps the modal open with your edits and the existing error message.
- **AC-10**: Links inside the modals: the duplicate warning's recipe link (new recipe form) opens the recipe on top of the modal, and Back returns to the form with every edit kept. **Sign in** on the shelf scan and **My versions** on the new recipe form (when the source version is gone) close the modal first, then open that screen on top of where you came from.
- **AC-11**: Gating still works inside a modal. In mocktails only mode, the new recipe and house recipe modals show the mocktails unavailable notice with its existing back chevron (not swapped for the X), and its own controls close the modal. No guard runs in that state, so swipe down closes it freely. With Bartender Mode off, opening the house recipe form lands on Home in the one tab bar, as the guard does today.
- **AC-12**: Every new user facing string (the close label, both discard prompts and their buttons) has a key in all nine locales.

## Decision

**Chosen option**: Option 1: Native stack modal presentation per route, with one shared close guard.

The three routes get `presentation: "modal"` (plus, on Android only via `Platform.select`, `animation: "slide_from_bottom"` so it matches the "slides up" feel; iOS keeps its native page sheet transition, and `gestureEnabled` stays at its default) through `Stack.Screen` entries in the root layout, driven by one readonly list. A shared `CloseButton` replaces `BackButton` on those screens, and one hook, `useCloseGuard`, built on `usePreventRemove` (the same API the version editor already uses for its discard prompt), handles block, confirm, or allow for every close path at once.

**Implementation skills**: `react-native-best-practices` (`callstackincubator/agent-skills`, `.agents/skills/react-native-best-practices/`) · `i18next-localization` (`i18next/i18next-cli`, `.agents/skills/i18next-localization/`)

## Feature design

**Data model sketch**: none. No schema, query, or storage change. Everything here is navigation and screen state.

**State transitions** (close guard, per modal screen):
`allow` (nothing to lose) → `confirm` (unsaved edits or unadded results) → `allow` (after Discard, or after a successful save sets the leaving flag). Any state → `block` while a scan, add, or save request runs → back to the state the screen data implies when it finishes.

**Interface surface** (no network API changes; these are the new app modules):

| Module | Kind | Inputs | Output / effect |
|---|---|---|---|
| `src/navigation/modal-routes.ts` | readonly list | none | `MODAL_ROUTES = ["pantry-scan", "bar-recipe-form", "my-recipes/new"] as const`, the single source of which routes are modals |
| `src/app/_layout.tsx` | root stack | `MODAL_ROUTES` | one `<Stack.Screen name={route} options={MODAL_SCREEN_OPTIONS} />` per entry; every other route keeps the default push |
| `src/components/close-button.tsx` | component | none | X symbol (`xmark` on iOS, `close` on Android), label `t("common.close")`, same 44 point target as `BackButton`, calls `goBackOrHome` (the guard makes it inert while busy) |
| `src/submissions/submission-screen.tsx` | component prop | `closeControl?: "back" \| "close"` (default `"back"`) | renders `CloseButton` instead of `BackButton`; only `my-recipes/new.tsx` passes `"close"`, so the edit screen is unchanged |
| `src/submissions/submission-draft.ts` | pure function | two `SubmissionDraft` values (name, ingredient lines, instructions, glass, alcoholic status, note, display name, photo change) | `submissionDraftsEqual`: true when every field matches after trimming text and the photo change is `keep` |
| `src/navigation/close-guard.ts` | pure function | `{ busy: boolean; dirty: boolean }` | `closeDecision`: `"block"` when busy, else `"confirm"` when dirty, else `"allow"` |
| `src/navigation/use-close-guard.ts` | hook | `{ busy; dirty; leaving; prompt: { title; keep; discard } }` | `usePreventRemove(decision !== "allow" && !leaving, ...)`: on `block` it does nothing (the sheet snaps back, the back press is eaten); on `confirm` it shows the `Alert` with the given texts and dispatches the held action on Discard |
| `src/submissions/submit-landing.ts` | pure function | `belowRouteName: string \| undefined` | `submitLanding`: `"back"` when the route beneath is `my-recipes/index`, else `"back-then-my-recipes"` |

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Open a capture screen | modal vs push presentation | `MODAL_ROUTES` in `modal-routes.ts`, read by the root `Stack` |
| Close | where you land | the native stack's previous route (`router.back()` via `goBackOrHome`); with nothing beneath, `dismissToTab("/")` (spec 0102 AC-9) |
| Close guard, new recipe | `dirty` | `!submissionDraftsEqual(current, baseline)`, where `baseline` is a snapshot taken once when the form mounts (`useState(() => ...)`) from the exact same initial values its field state uses, including the empty ingredient line fallback; never rebuilt from `submissionValuesFromVersion` later. Always `false` when editing an existing submission (`existing !== undefined`), so the edit screen stays unguarded |
| Close guard, house recipe | `dirty` | the form's local state: any of name, method, straining, glass, ice, garnish not blank after trimming, or `ingredients.length > 0` |
| Close guard, shelf scan | `dirty` | `state.step === "review"` |
| Close guard, all | `busy` | scan: `state.step` is `"scanning"` or `"processing"`, or `addItems.isPending`; new recipe: a local `submitting` state set when submit is tapped (before the duplicate check) and cleared when the save settles; house recipe: `createBarRecipe.isPending` |
| Close guard, all | `leaving` | a React state (not a ref, because `usePreventRemove` reads a render time value) holding the pending exit, e.g. `{ kind: "my-recipes" }`. The screen sets it, and an effect runs the navigation on the next render, after the guard has re-registered with prevention off (AC-8 to AC-10) |
| New recipe save landing | `belowRouteName` | the root stack navigation state, read inside the exit effect (not at render): `navigation.getState().routes[index - 1]?.name`, compared with `"my-recipes/index"` |
| Leave then open (AC-8, AC-10) | order of actions | `router.back()` then `router.push(target)` in the same effect; the navigator applies dispatched actions in order, so the push lands on the stack after the pop |
| House recipe save (AC-9) | what Service shows after the close | `useCreateBarRecipe` invalidates `["bar-service-data", barId]` on success (existing, unchanged); Service stays mounted under the modal and refetches it in the background. The refetch is not awaited, so the 86 list updates when it lands, with no pull to refresh; a brief stale frame as the modal closes is accepted. The 86 list is built from every ingredient in `data.houseRecipes`; Current menu lists only `data.menu` items |
| Prompt texts | titles and buttons | i18n keys below |

**i18n keys** (new, all nine locales under `src/i18n/locales/`):
- `common.close`: "Close"
- `common.discardChanges`: "Discard your changes?"
- `common.keepEditing`: "Keep editing"
- `common.discard`: "Discard"
- `pantry.scan.discardResults`: "Discard scan results?"
- `pantry.scan.keepReviewing`: "Keep reviewing"

The house recipe form's existing labels are hardcoded English. This feature translates only the strings it adds; the rest of that form stays as it is. The prompt keys go under `common` rather than reusing `recipeVersion.discardChanges` and `recipeVersion.discard`, because those belong to the version editor's feature and this guard is shared. The scan's existing `pantry.scan.close`, `pantry.scan.done`, and `common.cancel` keys stay as they are.

**Key invariants**:
- `MODAL_ROUTES` is the only place that decides which routes are modals. A test fails if it names a route file that doesn't exist, or if any other route gets a modal presentation.
- A screen's own navigation after success (AC-8, AC-9) or a close first inner link (AC-10) never calls the router in the same tick it sets `leaving`. It sets `leaving` state, and an effect keyed on it navigates, so the guard has already re-registered with prevention off and the discard prompt can't appear after a save.
- `useCloseGuard` is called unconditionally, above any early return (the house recipe form returns `null` until the Bartender Mode guard resolves), so hook order never changes.
- The prompt copies the version editor's `Alert`: the keep button has `style: "cancel"`, Discard has `style: "destructive"` and dispatches the held action. `usePreventRemove` is imported from `expo-router/react-navigation` (the native imports test enforces this).
- The Bartender Mode guard's redirect (`goToTab("/")`) goes through the same guard. It fires only while the form still renders `null` (nothing typed yet), so it is never blocked in practice; a mid save role change is accepted as an edge.
- `block` wins over `confirm`: a running request never shows the discard prompt.
- The edit submission flow (`EditSubmission`) keeps `router.replace("/my-recipes")`; only the new recipe path (`existing === undefined`) uses `submitLanding`.

**Security model**: no change. No new data, permissions, or network calls. Mocktails only mode and the Bartender Mode guard keep working as today (AC-11).

**Configuration required**: none.

**Critical test scenarios**:
- Happy path: Pantry → Scan your shelf → the modal slides up → close X → back on Pantry with its scroll kept, verifies **AC-1**, **AC-3**, **AC-4**
- Discard: type a recipe name, press Android back → the prompt shows → Keep editing keeps the name → Discard closes, verifies **AC-5**
- Busy: start a scan, press Android back during "Reading your shelf" → nothing happens, verifies **AC-7**
- Landing: submit a recipe from the account menu → My Recipes shows → Back returns to the screen you started from; submit from My Recipes → one My Recipes, not two, verifies **AC-8**
- Pure units: `closeDecision` for every busy/dirty mix; `submitLanding` for `my-recipes/index`, another route, and `undefined`; `submissionDraftsEqual` for blank versus blank, prefill versus prefill, a space only edit, each single field changed, and a photo change; `MODAL_ROUTES` matches real route files, verifies **AC-1**, **AC-2**, **AC-5**, **AC-7**, **AC-8**
- Leaving: a hook test (or a component test with a mocked router) that a successful save sets `leaving` and navigates only on the following render, with no `Alert` shown, verifies **AC-8**, **AC-9**

## Build plan

Tracer Bullet: one capture screen fully working as a modal first (presentation, close X, guard), then thicken to the other two and the landing rules.

1. **Tracer thread, shelf scan**: add `modal-routes.ts` with all three routes and register them in the root `Stack` with `MODAL_SCREEN_OPTIONS`; add `CloseButton`; add `closeDecision` and `useCloseGuard`; wire the scan (busy while scanning, processing, or adding; dirty in review; Cancel goes through the guard). Add the `common.close`, `pantry.scan.discardResults`, and `pantry.scan.keepReviewing` keys, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-6**, **AC-7** · built 2026-12-23
2. **House recipe form**: swap in `CloseButton`, call `useCloseGuard` above the early `return null` with its dirty rule, and close back to Service on success through the `leaving` state and effect. Add the `common.discardChanges`, `common.keepEditing`, and `common.discard` keys, satisfies **AC-3**, **AC-5**, **AC-7**, **AC-9**, **AC-11** · built 2026-12-23
3. **New recipe form**: add the `closeControl` prop to `SubmissionScreen` and pass `"close"` from `new.tsx` only; add `submissionDraftsEqual` and the mount time baseline; add the `submitting` state; wire `useCloseGuard` (dirty forced false when editing); add `submitLanding` and run it from the `leaving` effect on a successful new save, satisfies **AC-3**, **AC-5**, **AC-7**, **AC-8**, **AC-11** · built 2026-12-23
4. **Inner links**: the duplicate recipe link keeps `router.push` (opens on top); Sign in on the scan and My versions on the new recipe form set `leaving`, close, then push their screen, satisfies **AC-10** · built 2026-12-23
5. **Locales and tests**: fill the six keys in all nine locales; vitest for `closeDecision`, `submitLanding`, `submissionDraftsEqual`, the leaving sequence, and the `MODAL_ROUTES` route check beside the existing route parser test, satisfies **AC-12**, **AC-1**, **AC-2** · built 2026-12-23
6. **Verify run**: walk [verify.md](verify.md) on the Android emulator; mark the iOS rows for the feature 118 iPhone run, satisfies every AC

## Consequences

**Positive**:
- Capture tasks read as tasks: you step in, finish or cancel, and land where you were.
- Lost work from a stray swipe or back press can't happen on these three screens anymore.
- The house recipe form finally confirms a save by closing back to Service, which it never did.
- One guard hook gives the version editor's discard pattern a shared home other screens can reuse.

**Negative / tradeoffs**:
- Two presentation styles now exist, so every new screen needs a "push or modal?" call; `MODAL_ROUTES` keeps it in one visible place, but it is one more thing to think about.
- iOS swipe to close behavior (snap back on block, prompt on confirm) can only be checked on an iPhone or an EAS development build, so until feature 118 runs it is verified on Android only.
- Reading the route beneath from the navigation state couples `submitLanding` to the root stack's route names; renaming `my-recipes/index` means updating it (the unit test catches this).
- Sign in from the shelf scan closes the scan first, so after signing in you land back on Pantry, not on the scan; you tap "Scan your shelf" again.
- The new recipe flow now differs from the edit flow after a save (close, then My Recipes, versus replace), so the two paths through `SubmissionForm` need care.

**Neutral**:
- No schema, network, or analytics change.
- `BackButton` stays for every pushed screen; `CloseButton` sits beside it in `src/components/`.

## Follow-up

- [ ] Consider moving the version editor's own `usePreventRemove` block onto `useCloseGuard` once it exists, so there is one discard pattern (not required for this feature).
- [ ] Add the iOS rows of [verify.md](verify.md) to the feature 118 iPhone run.
- [ ] The house recipe form's hardcoded English stays out of scope here; it could join a later strings to i18next feature like feature 121.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).
