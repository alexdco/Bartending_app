# Review, feat/popular-drinks-by-region, 2026-12-27

**Reviewed by**: Sonnet 5.5 (author on Opus)
**Scope**: 21 files, branch vs main
**Verdict**: Approve with nits

## Summary
Fixes the 500 on every `/popular/[region]` page by marking `RecipeCard` as a client module, restores the AC-5 error state through a `popular/error.tsx` boundary with Retry, adds `popular.errorDescription` to all 9 locales, and adds tests for the region pages, the error state, and the shared fetch layer. `retry` is the correct stable prop on the installed Next 16.3.4 (checked in the bundled docs). No blockers or majors.

## Minor
### 🟡 Client-boundary guard only checks one import level of `page.tsx`, `apps/web/src/app/client-boundary.test.ts:55`
**Problem**: It scans only `page.tsx` files and only their direct `@/` imports. A hook-using component reached through an intermediate server component, or rendered from a `layout.tsx`, passes.
**Why it matters**: The guard exists to catch a runtime 500 that typecheck cannot see, and this gap lets the same class of bug through.
**Suggested fix**: Walk imports transitively, stopping at `"use client"` modules, and include `layout.tsx`. Or document the limit in the header comment.

### 🟡 Guard regex can false-positive and false-negative, `client-boundary.test.ts:21`
**Problem**: `use[A-Z]\w*\(` also matches names in comments and strings, and any non-hook call that starts with `use`. It also treats only next-intl hooks as server safe.
**Why it matters**: It is noisy now and could force an unneeded `"use client"` later. That is low risk, but it can fail a build for no reason.
**Suggested fix**: Strip comments first, or accept it and note the limit.

## Nits
- ⚪ `apps/web/src/app/[locale]/popular/error.tsx:8`, the `error` prop is typed but unused. That is fine, but a short comment on why it is not logged would help (the component comment covers it).
- ⚪ `docs/specs/0061-search-sort-control/verify.md`, uncommitted and unrelated to this feature (it ticks boxes for spec 0061). Keep it out of this PR's commit.
- ⚪ `docs/specs/0010-popular-drinks-by-region/verify.md:11`, one superseded item stays `[ ]` while the scope is marked done. It is annotated "replaced", so consider ticking or removing it.

## Strengths
- Correct `retry` prop for the installed Next version, with an error path that never shows the raw error message (tested).
- The `"use client"` regression has a structural guard test, not just a one-off fix.
- All 9 locales get the new key with natural translations. Tests use real next-intl and the real messages, mocking only the boundaries.

## Test coverage
Good. The error state, the boundary wiring, the keyboard retry path, the region pages (slug match, not-found, data errors), and the shared fetch layer all have tests. The gaps are the guard's depth, noted above.
