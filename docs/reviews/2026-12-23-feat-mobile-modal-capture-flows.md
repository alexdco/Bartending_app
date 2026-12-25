# Review, feat/mobile-modal-capture-flows, 2026-12-23

**Reviewed by**: Sonnet 5.5 (author on Opus 5.5)
**Scope**: 32 files, branch vs main
**Verdict**: Approve with nits

## Summary
Moves pantry scan, house recipe and new recipe into modals behind one `useCloseGuard` (pure `closeDecision` plus `usePreventRemove`), adds a close X, a dirty-draft comparator and a post-save landing rule, and drops the racing `signOut()` from `signInWithPassword`. Logic is cleanly split into pure, tested helpers, and the guard covers swipe, Android back and X uniformly. No blockers or majors. The runtime finding (a) was traced below, then not reproduced in a later `/debug` run (see its status); the rest are small.

## Minor
### 🟡 Close X stays live after a successful save starts leaving, `apps/mobile/src/submissions/submission-form.tsx:405` and `apps/mobile/src/navigation/use-close-guard.ts:44-57`
**Problem**: `leave()` sets `pendingExit`, which turns `usePreventRemove` off, and the effect then calls `router.back()` and pushes My Recipes. The modal is still on screen, and its close X still works, during its exit animation. A tap in that window runs `goBackOrHome` again, so it pops the freshly pushed My Recipes and lands on Home. That matches runtime finding (a): the save went through but My Recipes never stayed open.
**Why it matters**: A wrong landing after a successful save, reachable by a double tap or an eager X.
**Suggested fix**: Expose a `leaving` flag from `useCloseGuard` (true once `pendingExit` is set). Keep `block` active while it is true, or disable the X, so only the single intended exit runs. Alternatively, leave `busy` true until the exit has run.
**Status**: Not reproduced (`/debug`, 2026-12-24). On the Android emulator with a fresh bundle, the test tapped the X about every 0.2 seconds from Submit on. The two X presses during the save were blocked by `busy`. The exit ran once, with `(tabs)` below, and opened My Recipes. No X press registered during the roughly 640ms close animation, because the closing native screen ignores touches. The later landing on Home came from the next test tap hitting the My Recipes Back chevron, which sits at the same spot as the X. The doubled exits seen earlier came from a stale cached bundle and Fast Refresh replaying effects, not the app. A gap of a few milliseconds between the save settling and the exit effect, with the guard already off, remains in theory only. No code change made.

### 🟡 Exit closure reads and acts on navigation state at effect time with no mounted check, `apps/mobile/src/submissions/submission-form.tsx:407-412`
**Problem**: `stack.routes[stack.index - 1]` is read when the effect fires. If anything popped the modal first (see the previous finding), `below` is the wrong route and `router.back()` pops an unrelated screen.
**Status**: Not reproduced, since it depends on the previous finding, which was not reproduced.
**Suggested fix**: Fixing the previous finding covers this. Optionally capture `below` before `setPendingExit`.

### 🟡 Silent block while busy has no feedback and no escape, `apps/mobile/src/navigation/use-close-guard.ts:41`, `submission-form.tsx` `submitting`
**Problem**: `submitting` covers the duplicate-name `checkNow` and the whole save. A hung network request makes swipe, back and X all do nothing, with no message. `checkNow` has no timeout in this path.
**Suggested fix**: Rely on request timeouts and make sure the form shows a spinner while `submitting`. Consider a timeout on `checkNow`. Paths (b), the scan "adding" step and a form save in flight, were read and are consistent: `busy` outranks `dirty`, and the scan hides X while processing or scanning.

### 🟡 `router.back()` used directly in exits, `apps/mobile/src/app/bar-recipe-form.tsx:164`, `apps/mobile/src/pantry/shelf-scan-screen.tsx:288`
**Problem**: Unlike `CloseButton`, these skip `goBackOrHome`. With no history (a link into the modal on a cold start without the anchor beneath), `back()` is a no-op and the modal stays open after a save. The anchor setting makes this unlikely.
**Suggested fix**: Use a shared "close modal" helper that falls back to `dismissToTab`.

### 🟡 Spec 0008 now stale, `docs/specs/0008-sign-in-and-cross-device-sync/index.md:40,123`
**Problem**: Both the interface row and the task list still say sign in is `signOut()` then `signInWithPassword`. Commit c78a4fb removed the `signOut()`.
**Suggested fix**: Update 0008 (or note the change in 0104). The web app shares this function, so web gets the same fix and a note that the abandoned guest session is no longer signed out first.

## Nits
- ⚪ `apps/mobile/src/app/bar-recipe-form.tsx:7`, `import { useRouter } from "expo-router"` sits in its own block away from the other imports.
- ⚪ `apps/mobile/src/submissions/submission-draft.ts`, `filledRows` and `sameRows` ignore any other fields on `SubmissionFormIngredient`. Fine today (name and measure only); revisit if a field is added.
- ⚪ `apps/mobile/src/app/_layout.tsx:36`, `MODAL_SCREEN_OPTIONS` with `Platform.select` on an `as const` is hard to read; a plain ternary would do.

## Pre-existing, noted only
- (c) The Bartender Mode guard redirect leaving an extra history entry is not made worse by this branch.
- (d) Each sign out mints two guest sessions (`signOutToAnonymous` plus the SIGNED_OUT listener). It is the sibling of the race fixed in c78a4fb and is untouched here. Worth a follow-up.

## Strengths
- Close policy is one pure function (`closeDecision`) shared by every modal, with `busy` over `dirty` and the tracing-friendly `leave()` pattern that explains why the exit runs from an effect.
- The `Stack.Screen` anchor-first ordering is documented with the cold start reason, and `MODAL_ROUTES` is a single source of truth with a route test.
- `signInWithPassword` fix is minimal and also stops a wrong password from destroying the guest session; tests added.
- i18n added to all nine locales; `usePreventRemove` is imported from the required path.

## Test coverage
Configured. Covered: `closeDecision`, `useCloseGuard` (prevent flag, block/confirm/discard, leave), `submissionDraftsEqual`, `submitLanding`, `MODAL_ROUTES`, and `signInWithPassword` with no signOut. Not covered: the screen wiring (leave-then-X double close, `submitting` busy window, scan add path), which only a runtime check exercises.
