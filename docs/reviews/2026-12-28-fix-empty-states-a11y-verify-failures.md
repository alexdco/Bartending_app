# Review, fix/empty-states-a11y-verify-failures, 2026-12-28

**Reviewed by**: Sonnet 5.5 (author on Opus)
**Scope**: 28 files, branch vs main
**Verdict**: Approve with nits

## Summary
The branch fixes four verify failures for spec 0038. It turns off the built in PostgREST retry on the two client factories, flags the A to Z fallback rows from recommend_recipes so home can show classics, makes recipe_rating_summary a security definer, and adds the missing solid outline style to the nav dropdown items. The work is careful and well tested. I found no blockers or majors, only a few small risks to know about.

## Minor
### 🟡 Disabling the PostgREST retry is app wide, and not every read sits under TanStack Query, `apps/web/src/lib/supabase.ts:11`, `packages/shared/src/supabaseClient.ts:15`
**Problem**: Only GET and HEAD requests were retried by postgrest-js, so the change affects plain `.from().select()` reads. Reads run inside a `useMutation` mutationFn, in auth bootstrap, or in imperative code get no retry now, because mutations default to zero TanStack retries. RPC calls are POST, so they were never retried and are unaffected.
**Why it matters**: A brief network blip on such a read now fails at once where it used to recover in 1 to 7 seconds. This matters most on mobile with flaky connections.
**Suggested fix**: Grep for `.select(` reads outside `useQuery` and `queryFn` in both apps and confirm each is acceptable or has its own retry. The server client in `supabase-public.ts` correctly keeps its retry.

### 🟡 A single rating is effectively exposed by the definer summary, `supabase/migrations/20261228120000_recipe_rating_summary_definer.sql:24`
**Problem**: With one rating, average equals that user's score. No user id leaks, and this is the intended public read, so it is acceptable.
**Why it matters**: Anyone can call it with any recipe id as anon. Low risk, but worth knowing.
**Suggested fix**: Nothing required. Optionally note it in the migration comment next to the advisor warning.

### 🟡 Check script depends on seed data, `supabase/tests/recommend_recipes_is_fallback_check.sql:45`
**Problem**: The "stocked" user is picked from pantry_items. If the table is empty, the sub is null and the check FAILs for the wrong reason.
**Why it matters**: A false failure on a fresh or reset database.
**Suggested fix**: Guard with a clear message when there is no stocked user.

## Nits
- ⚪ `supabase/migrations/20261228130000_recommend_recipes_is_fallback.sql:16`, the drop has no `if exists`, so a re-run after a partial apply fails. Fine given the single transaction.
- ⚪ `packages/shared/src/recommendations.ts`, `hasNoRealRecommendations` returns true for an empty list through `every`. This matches the spec (zero rows also means classics) and the test says so, but a short comment on the empty case would help.
- ⚪ `apps/web/src/components/site-nav.tsx`, the long repeated class string would be easier to keep in sync as one shared constant. The focus-outline test partly guards this.

## Strengths
- The migration body matches the live definition, with the same grants (anon, authenticated, service_role), `search_path` set to empty, security invoker, and nothing else depends on the old signature. The rollback restores the previous shape exactly. Column order matches across the union branches.
- A missing `is_fallback` column reads false, so deploying the app before the database is safe, and the tests cover that.
- The retry tests assert behavior (one fetch call under fake timers), not mocks. The carousel tests run the real components.
- `useProfile` now waits for the session like other owner scoped queries, per the project convention.

## Test coverage
Good. Covered: the retry removal on both clients, the fallback mapping and helper (empty, all fallback, mixed, missing column), both home carousels, the Service layout gate, the bartender guard, preferences session gating, and the focus outline classes. SQL changes have hand run check scripts. Untested: reads outside TanStack Query that lost their retry (see the first minor).
