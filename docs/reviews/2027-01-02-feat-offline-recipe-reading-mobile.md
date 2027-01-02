# Review, feat/offline-recipe-reading-mobile, 2027-01-02

**Reviewed by**: claude-sonnet-5-6 (author on Claude Opus)
**Scope**: 73 files, branch vs main (merge base 856aa4e)
**Verdict**: Changes requested

## Summary
The change makes recently opened and favorite recipes readable offline on mobile, and moves the shared cache rules into `packages/shared` so web and mobile use one copy. The persister, owner stamp and web refactor are careful and well tested. The main problems are in what happens when the signal drops while a screen is already open: guided mode can swap a saved version for the base recipe, and typed note and comment drafts are thrown away. The screen and hook wiring also has little test cover. This was a read only code review; I did not run the tests or the app.

## Major
### 🟠 Guided mode swaps a version for the base recipe when the signal drops, `apps/mobile/src/guided-mode/use-guided-recipe.ts:44`
**Problem**: When the app goes offline, `params.versionId` is forced to null, even in a session already running on a version whose data is still in memory. The load stays `ready`, so `GuidedSession` stays mounted and keeps its step number, but the steps and measures are now those of the base recipe. The resume save effect (`guided-mode-screen.tsx:290`) then stores that step number under the base recipe's resume key, over any real saved place there. If the base recipe has fewer steps, the session can jump to the finish screen and send a completed event.
**Why it matters**: A bartender in the middle of a drink can be shown different amounts without being told. Bar Wi Fi that comes and goes would flip it back and forth. AC-3 says a recipe already held should keep rendering.
**Suggested fix**: Keep the requested version whenever its data is held. Fall back to the base recipe only when a session opens offline with no version data. Never change the source of a running session because the online flag changed. Add a test for going offline during a version session.

### 🟠 A short signal drop deletes typed note and comment drafts, `apps/mobile/src/app/recipe/[id]/index.tsx:184`
**Problem**: `RecipeJournalPanel` and `CommentSection` (line 200) are removed from the tree when `online` is false. Their typed text, and the comment's picked photos, live in local component state (`recipe-journal-panel.tsx:105`, `comment-section.tsx:182`).
**Why it matters**: One NetInfo flap while someone is typing loses their work with no warning. Before this change the text stayed and only the save failed. `isInternetReachable` can flip on weak Wi Fi, which is the setting this feature targets.
**Suggested fix**: Hide these sections visually while keeping them mounted, or only leave them out if they were never shown online on this screen visit. Check `AddToParty` for the same kind of local state.

### 🟠 Trigger rules and offline wiring are untested, `apps/mobile/src/offline/use-offline-prefetch.ts:126`
**Problem**: `use-offline-prefetch.test.ts` only covers `runFavoritesPrefetch`. Nothing tests the hook's gating (restore finished, first NetInfo reading, online, one run at a time, the 3 second timer, foreground). The spec names "a second foreground during a run starts nothing" as a critical case. There is also no test for the offline path in `useGuidedRecipe`, for `useSavedRecipes`, or for the offline guard on the pantry, shopping list and collection hooks (only favorites is covered).
**Why it matters**: This is branching logic. The guided mode bug above is in one of these untested paths.
**Suggested fix**: Add tests for the hook gating and the guided offline rules first, then one guard test for each remaining mutation hook.

## Minor
### 🟡 A running prefetch keeps going after an account switch, `apps/mobile/src/offline/use-offline-prefetch.ts:85`
**Problem**: `isOwner()` is checked before the favorites writes but not inside the detail batches. After sign out or a user change, the remaining batches still fetch the old user's favorite IDs and put them back in the memory cache after it was cleared. `useSavedRecipes` lists every cached detail, not only the keep set, so the new user can see those drinks under "Saved for offline" until restart.
**Why it matters**: AC-13 says another account's saved recipes never show as yours. The window is short.
**Suggested fix**: Check `isOwner()` before each fetch and drop the result if the owner changed. Consider limiting the Home list to keep set IDs.

### 🟡 The saved copy keeps an old heart state, `apps/mobile/src/favorites/use-favorite-mutations.ts:14`
**Problem**: Favorite changes do not update or invalidate `["recipes","detail"]`, so the saved `isFavorited` stays as it was at the last fetch.
**Why it matters**: Favorite a drink, lose signal, open it again: the heart shows empty.
**Suggested fix**: On a successful add or remove, write the new value into the cached detail copies for that recipe.

### 🟡 The glossary can still expire from memory, `apps/mobile/src/glossary/use-glossary.ts:39`
**Problem**: `useGlossary` still passes `gcTime: DAY_MS`, which overrides the `Infinity` default set for the `glossary` path when the query is first created by this hook.
**Why it matters**: In an app process alive for more than a day, the glossary can be dropped from memory and then from disk, against AC-2.
**Suggested fix**: Remove that `gcTime` line.

### 🟡 Reconnect replaces a fallback copy with a spinner, `apps/mobile/src/recipes/use-recipe-detail.ts:82`
**Problem**: When the screen shows another locale's copy and the network returns, the read switches back to the current locale query, which has no data. The screen goes to loading, and to the error state if that fetch fails. Guided mode does the same and then shows steps in another language.
**Why it matters**: A drink already on screen disappears, which AC-3 and AC-11 try to avoid.
**Suggested fix**: Keep showing the fallback copy until the current locale fetch succeeds.

### 🟡 Mocktails only mode shows the wrong offline state, `apps/mobile/src/mocktails/recipe-mocktails-gate.tsx:46`
**Problem**: Offline, an unsaved recipe gives `data` undefined and `isPending` false, so the gate shows `MocktailsUnavailable`.
**Why it matters**: AC-10 asks for "Not available offline", for example on a guided deep link. The current message wrongly suggests the drink has alcohol.
**Suggested fix**: Have the gate use `unavailableOffline` and render the offline state.

## Nits
- ⚪ `apps/mobile/src/offline/query-persister.ts:194`, the trailing flush does not start a new window, so two writes can happen within one second.
- ⚪ `apps/mobile/src/offline/offline-banner.tsx:24`, Home and the recipe screen each mount a banner, so iOS may announce the message twice. Check on a device.
- ⚪ `apps/mobile/src/glossary/use-glossary.ts:16`, the old doc comment for `useGlossary` now sits above `glossaryQueryOptions`.

## Notes from the manual verify run
1. **Disabled buttons not looking dimmed**: not a code bug as far as I can see. `Button`, `FavoriteToggle` and `SaveToCollection` all set opacity 0.5 when disabled. The effect may just be faint on the dark theme. Check by eye on a device.
2. **LogBox errors offline** (recently viewed carousel, guest bootstrap): both come from existing `console.error` calls. The carousel logs in `homepage/recently-viewed-carousel.tsx:13`, and the bootstrap in `_layout.tsx`. This branch does not add them. They are development noise, worth lowering to a warning later.
3. **Double guest signup**: unlikely through app code. Every caller goes through `ensureAnonymousSession`, which shares one sign in that is already running. A possible opposite case, not verified and not from this branch: the `SIGNED_OUT` handler joins a first call that then fails, leaving no guest session until a retry.

## Strengths
- The persister runs every storage write on one chain and folds auth events that arrive during restore before any screen sees data. Its tests cover the hard account switch cases.
- The shared `offlineCache.ts` is pure and parameterized, and the web modules became thin bindings that keep their old behavior.
- `guidedLoad.ts` and the recipe screen now check for data before error, which also fixes an older fault.

## Test coverage
Well covered: shared rules, persister, keep set, prefetch run, recipe read hook, favorite guard, analytics event. Not covered: prefetch triggering, guided offline behavior, saved list hook and section, the other mutation guards, and hiding of sections on the recipe screen. Many steps in `verify.md` are still unchecked, including account switch, disabled controls and the prefetch run.
