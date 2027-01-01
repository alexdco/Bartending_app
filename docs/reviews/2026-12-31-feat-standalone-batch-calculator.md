# Review, feat/standalone-batch-calculator, 2026-12-31

**Reviewed by**: claude-sonnet-5-6 (author on opus)
**Scope**: 63 files, branch vs main (merge base 309ef1e)
**Verdict**: Changes requested

## Summary
Adds a standalone batch calculator on web and mobile: a pure shared module feeding the existing `computeBatch`, a local draft per device, copy to clipboard, and strings in nine locales. The shared core is clean and well tested, and `countsAlwaysScale` leaves the recipe page unchanged. The two majors are at the edges: catalog suggestions are likely unclickable on Safari, and mocktails mode lets a restored alcoholic catalog row into the result whenever its category is unknown.

This review is from reading the code and diff. I did not run tests, the apps, or a browser.

## Major

### 🟠 Suggestion tap is likely lost on Safari, `apps/web/src/batch-calculator/batch-calculator-row.tsx:118`
**Problem**: The wrapper's `onBlur` only keeps the list open when `relatedTarget` is inside it. Safari (macOS and iOS) does not focus a `<button>` on click or tap, so `relatedTarget` is null: `focused` becomes false, `activeQuery` empties, and the list unmounts before `click` fires.
**Why it matters**: On Apple browsers a row could not be linked to a catalog ingredient, which breaks AC-3 ("Tapping a suggestion wins over the blur"). Linked rows are also what give catalog categories. Not reproduced on a real Safari; the smoke project runs Desktop Chrome only.
**Suggested fix**: Call `preventDefault()` on `mousedown` on the suggestion (or the list), as `admin-glossary-editor.tsx` and `admin-substitute-editor.tsx` already do. Keep the `relatedTarget` check for keyboard tabbing, and verify on iOS Safari or a WebKit Playwright run.

### 🟠 Mocktails mode includes alcoholic catalog rows while their category is unknown, `packages/shared/src/batchCalculator.ts:391`
**Problem**: `rowCategory` returns null for a linked row that is not in the category map, and `isBlocked` only blocks a non null alcoholic category. A restored draft with, say, gin therefore batches the gin (and can be copied) until the category read returns, and for as long as it stays offline or failing. No row note shows.
**Why it matters**: AC-11 says alcoholic rows from an earlier draft are left out. This is the under age mode, so it should fail closed. AC-8's "unknown reads as uncategorized" does not cover this case.
**Suggested fix**: When `mocktailsOnly` is on, tell "category not known yet" (`!categories.has(id)`) apart from "catalog category is null", and hold unknown linked rows out of the result with a pending or unavailable note. Add a test with an empty map in mocktails mode.

## Minor

### 🟡 Mobile search stays off after a pick until refocus, `apps/mobile/src/batch-calculator/batch-calculator-row.tsx:106`
**Problem**: `onPress` on a suggestion calls `setFocused(false)`, but with `keyboardShouldPersistTaps="handled"` the TextInput should keep native focus, so `onFocus` does not fire again. Editing the name then unlinks the row, but `searchText` stays empty and no suggestions appear.
**Why it matters**: Correcting a wrong pick silently turns it into a custom ingredient.
**Suggested fix**: Set `focused` true in `onChangeText`, or blur the input after a pick.

### 🟡 Web search stays off after Escape, `apps/web/src/batch-calculator/batch-calculator-row.tsx:139`
**Problem**: Escape sets `focused` false while the input keeps focus, so further typing never searches until the user leaves and returns.
**Suggested fix**: Set `focused` true on change, or track "dismissed" separately and clear it on the next keystroke.

### 🟡 Last edit is lost when leaving within 300 ms, `apps/web/src/batch-calculator/use-batch-calculator-draft.ts:52`, `apps/mobile/src/batch-calculator/use-batch-calculator-draft.ts:49`
**Problem**: The effect cleanup clears the pending save on unmount and nothing flushes it. A reload or tab close does the same.
**Why it matters**: AC-10. A quick "type, then Back" (or Clear all, then Back) restores the older draft.
**Suggested fix**: Flush the latest draft on unmount (and on `pagehide` or app background).

### 🟡 One failed category read strips every row's category, `apps/web/src/batch-calculator/use-ingredient-categories.ts:22` (same on mobile)
**Problem**: `placeholderData: keepPreviousData` applies only while the new key is pending. If the read for a new set of ids errors, `data` is undefined and the hook returns the empty map, including for rows that were already known.
**Why it matters**: AC-8 says only rows with no known category show uncategorized. It also widens the mocktails major above.
**Suggested fix**: Keep the last good map and merge new reads into it, or key the query per id.

### 🟡 Search failure reads as "No catalog match", `apps/web/src/batch-calculator/batch-calculator-row.tsx:150`, `apps/mobile/src/batch-calculator/batch-calculator-row.tsx:138`
**Problem**: `search.isError` is not checked, so a failed search shows the no match message. A paused (offline) query shows a spinner indefinitely.
**Suggested fix**: Show a separate failed or offline line.

### 🟡 A leading decimal point is rejected, `packages/shared/src/units.ts:290`
**Problem**: The grammar needs a leading digit, so `.5` and `,5` show the row error in `parseBatchAmount`.
**Why it matters**: AC-5 accepts decimals, and `.75` is a common way to type one.
**Suggested fix**: Normalize a leading `.` to `0.` in `parseBatchAmount`, leaving the shared measure grammar alone.

### 🟡 Web combobox has no keyboard pattern, `apps/web/src/batch-calculator/batch-calculator-row.tsx:132`
**Problem**: `role="combobox"` and `listbox` are declared, but there is no arrow key or Enter handling, buttons are nested inside `role="option"`, and `aria-controls` points at nothing while closed.
**Suggested fix**: Follow the keyboard handling of the admin editors' comboboxes, or drop the combobox roles and present a plain list of buttons.

### 🟡 The row components' focus, debounce, and pick logic is untested, both `batch-calculator-row.tsx` files
**Problem**: The shared module, draft hooks, copy text, and web category hook are tested. The branching logic in the rows is not (only one Chrome smoke path), and the Safari, Escape, and refocus problems above sit there. The mobile category hook also has no test.
**Suggested fix**: Cover pick then edit, blur then pick, and Escape then type, plus a mocktails mode test with unknown categories.

## Nits
- ⚪ `packages/shared/src/batchCalculator.ts:433`, `FIXED_DILUTION_PERCENT` duplicates the exported `dilutionPercent()` in `batch.ts`; use it.
- ⚪ `apps/web/src/batch-calculator/batch-calculator-page-client.tsx:142` (and the mobile screen), `toBatchInputs` runs a second time just to find complete rows; `evaluateBatchCalculator` could return those ids.
- ⚪ `packages/shared/src/batchCalculator.ts:253`, tapping the already selected "Custom" chip rechecks every row.
- ⚪ `packages/shared/src/batchCalculator.ts:313`, `1,000` reads as 1 with no warning; this follows the spec's comma rule but can surprise an `en` user.
- ⚪ Both apps, two rows with the same name, amount, and unit give identical custom include chips.

## Strengths
- The shared module is pure and immutable, and reuses `computeBatch` and the existing validators, so the two calculators agree by construction. `countsAlwaysScale` is a small, default off change.
- Draft reading validates every field, duplicate row ids, and the row cap before trusting storage.
- The copy text uses the same line helper as the rendered result on both apps, and moving the mobile batch strings into i18next removes duplicated formatting code.

## Test coverage
Good for parsing, row operations, evaluation, scopes, draft reading, draft hooks (both apps), copy text (both apps), and the web category hook, with a web smoke flow and a corrupt draft case. Gaps: row and screen interaction logic, mocktails mode with unknown categories, the mobile category hook, and any WebKit run. A script check found every new English message key present in the other eight locales on both apps; translation quality was not reviewed.
