# 0067. Private comment photo storage with signed URLs

**Date**: 2026-11-29
**Status**: In Progress

## Summary

Comment photos live in a public bucket, so anyone with a file's address can open it, even while the photo is still waiting for screening or has been flagged. This spec makes the `comment-photos` bucket private and has every app ask Supabase for short lived signed links (addresses that stop working after one hour), which Supabase hands out only for photos the viewer is allowed to see. The rollout takes two steps: first the apps switch to signed links while the bucket is still public, then a one line migration flips the bucket to private, so no image breaks in between.

## Context

Spec 0032 stores comment photos in a public bucket, `comment-photos`, and every client builds `getPublicUrl` addresses for thumbnails, the full size viewer, the draft field, and both admin lists. Spec 0062 then added moderation: a photo starts `pending`, becomes `approved` or `flagged` after Haiku screening, and an approved photo can turn `flagged` again after three reports. Row level security hides non approved rows, but the file itself stays public, so a known address keeps working whatever the row says (review finding F-04). Two real abuses follow: an author can share their own pending photo's address and skip screening entirely, and a photo seen while approved stays reachable after it is hidden.

Forces:
- Visibility is not one way. Photos move pending → approved, approved → flagged (reports), and flagged or pending → approved (`admin_clear_moderation`). Whatever gates the file has to follow these changes without anything having to stay in sync.
- The visibility rule already exists as `photo_own_visible(photo_id)` (status, author, admin, the viewer's own reports, and comment visibility including blocks). Duplicating it would drift.
- Supabase Storage only signs a path when the caller passes a select policy on `storage.objects`, so access can be gated in SQL with no new Edge Function.
- Service role users (`screen-comment-photo`, `cleanup-orphan-comment-photos`, `delete-account`) skip policies and must keep working.
- Mobile is not in the stores yet (feature 49), so the address format can change without stranding installed apps. Old web bundles in open tabs are the only clients that would break during a cutover.
- Web renders through `next/image`, whose `remotePatterns` allow only the `/object/public/comment-photos/**` path today.

## Requirements

**User stories**:
- As the admin, I want unscreened and flagged photos to be truly unreachable by others, so that the bucket can't be used to host content that skipped moderation.
- As any viewer, I want approved photos to keep loading on web and mobile, so that the change is invisible to me.
- As an author, I want to keep seeing my own photos while they are checked or under review.

**Acceptance criteria**:
- **AC-1**: After the cutover, an unauthenticated `curl` of `/storage/v1/object/public/comment-photos/<path>` returns 400 or 404 for every object (pending, flagged, approved, or not yet attached).
- **AC-2**: Any viewer (a guest with an anonymous session, or signed in) sees every approved, visible photo in the thumbnail row and the full size viewer on web and mobile, served from a signed URL valid for 3600 seconds.
- **AC-3**: A sign request for a photo that `photo_own_visible` denies the caller (someone else's pending or flagged photo, one the caller reported, one on a blocked user's comment, or a path with no `comment_photos` row in someone else's folder) returns no URL for that path, and the rest of the batch still signs.
- **AC-4**: The author sees their own pending photos, photos already attached in the edit draft field, and fresh uploads; the admin sees every photo in both `/admin/comments` tabs, with the full size link working.
- **AC-4a**: Once the author's own photo is `flagged` (by screening, reports, or the admin), nobody but the admin can sign it, the author included. The author sees the existing "Under review" note on a tile with no image.
- **AC-5**: Loading one page of comments issues at most one sign request for all of its photos, not one per photo or per comment. A page re-signs as a batch, not photo by photo.
- **AC-6**: When a photo on a page fails to load (expired or failed URL), the client signs that whole page again once, in one batch, and writes the new URLs into the query cache. If a photo still has no URL or fails again, it shows a neutral "Photo unavailable" tile (localized in every shipped locale) with no further retry, and logs whether the re-sign was denied or the image failed through the existing client error path.
- **AC-7**: When the admin removes one photo or a whole comment, the stored file is deleted right away (current `removeCommentPhotoFiles` behavior, now covered by a test), with the daily orphan sweep as the backstop.
- **AC-8**: No client code builds a public comment photo URL after the cutover: `getCommentPhotoUrl` is removed and the public `remotePattern` for `comment-photos` is gone.
- **AC-9**: Photo screening, the orphan sweep, and account deletion keep working on the private bucket.

## Options considered

### Option 1: One private bucket, signed URLs gated by a storage policy
Flip `comment-photos` to private and give it one select policy that allows signing only when `can_view_comment_photo_object` passes.
**Pros**: one source of truth for visibility; status changes need no file moves; reuses existing helpers.
**Cons**: an extra sign round trip per page; addresses change hourly, so browser and optimizer caches miss once per hour; an address already issued stays valid until it expires.

### Option 2: Private pending bucket, copy to public on approval
Uploads land in a private bucket; screening or admin clear copies the file to the public bucket (the spec 0064 pattern).
**Pros**: approved photos stay on stable, CDN cached public addresses.
**Cons**: unlike 0064 submissions, comment photos can go back to hidden (reports), so the public copy has to be deleted or moved back on each such change; authors and the admin still need signed URLs for non approved photos, so both systems exist; a failed copy leaves the row and the file out of sync.

### Option 3: Edge Function image proxy
Private bucket; every image is streamed through a function that checks visibility.
**Pros**: access checked on every request, never a lingering valid address.
**Cons**: a function call per image view, no CDN caching, extra cost and latency, a new failure point on every thumbnail.

## Decision

**Chosen option**: Option 1: One private bucket, signed URLs gated by a storage policy.

Make `comment-photos` private, gate signing with a security definer helper built on `photo_own_visible`, sign each comment page's photos in one batch (one call for all of them) from `packages/shared`, and cut over in two steps.

**Implementation skills**: `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`) · `vitest` (`antfu/skills`, `.agents/skills/vitest/`) · `react-native-best-practices` (`callstackincubator/agent-skills`, `.agents/skills/react-native-best-practices/`)

## Rationale

Visibility here moves in both directions, so any design that encodes it as file location (Option 2) has to replay every status change onto storage, which is exactly the kind of sync that fails quietly. A storage policy that calls `photo_own_visible` makes the database row the only truth: hide the row and signing stops at once, with only an already issued address surviving, for an hour at most. Option 3 removes even that hour, but it pays a function call on every thumbnail to close a window the engineer accepted. The costs of Option 1 (one batch call per page, an hourly cache miss) are small at comment volume and need no new infrastructure.

Recommended calls made while writing:
- **Signing lives in the shared fetch layer, not a per photo hook.** `fetchRecipeComments`, `fetchAllComments`, the admin review queue fetch, and the post and edit results pass their comments through one `withSignedCommentPhotoUrls` step, so a page's URLs are cached with that page's TanStack Query data. Runner up: a separate `useCommentPhotoUrls(paths)` query per app, which would duplicate the hook in both apps and add a second loading state.
- **A security definer helper, not an inline subquery, in the policy.** An inline `exists` on `comment_photos` would run under the caller's row level security and take on its rules a second time; the helper mirrors `is_comment_photo_referenced`. Runner up: the inline subquery, simpler but couples two policy layers.
- **No path based image cache on mobile.** A `cacheKey: storagePath` on `expo-image` would keep showing a photo from disk after it was hidden, breaking the one hour bound, so images are cached by their signed address only. Runner up: key by path plus status, which still leaks a report hidden photo to anyone who already viewed it.
- **Comment query `staleTime` of 50 minutes**, under the 60 minute lifetime, so a cached page is refetched (and re-signed) before its URLs expire. Runner up: per photo re-signing, which breaks the one batch per page rule.
- **Block author signing of flagged photos** (engineer's pick), with one select policy and one function. `photo_own_visible` passes authors for any status, and two policies joined by OR let that slip through once already, so the whole rule lives in `can_view_comment_photo_object` and the bucket keeps a single select policy. Runner up: two policies each with its own flagged check, which works but reopens the gap the moment someone adds a third. Not chosen: changing `photo_own_visible`, which would hide the flagged row from its author and lose the "Under review" tile.
- **Seed fixtures by hand, not inside a rolled back check.** The batch check has to go through the real Storage API, so the rows and files must be committed. No fixture sits in `pending`, so the screening trigger never touches them. Runner up: post real comments from the app, which runs Haiku screening and leaves the final status to chance.

## Feature design

**Data model sketch**: no table or column changes.
- `storage.buckets` row `comment-photos`: `public` goes `true` → `false` (phase 2 only). Size limit and MIME type are unchanged.
- New SQL function `public.can_view_comment_photo_object(p_name text) returns boolean`, `stable security definer set search_path = ''`. It holds the whole file read rule in one place, three branches joined with OR:
  1. `(select public.is_current_user_admin())`
  2. own folder and no flagged row: `(storage.foldername(p_name))[1] = (select auth.uid())::text and not exists (select 1 from public.comment_photos cp where cp.storage_path = p_name and cp.moderation_status = 'flagged')`. Covers own pending photos, drafts, unattached uploads, and `remove()` (the delete policy needs the row gone first, so the path then has no row at all).
  3. a visible, unflagged row: `exists (select 1 from public.comment_photos cp where cp.storage_path = p_name and cp.moderation_status <> 'flagged' and public.photo_own_visible(cp.id))`.
  Uses the existing unique index on `storage_path`. With no session `auth.uid()` is null, so only branch 3 can pass, and only for approved, visible photos.
- Why branch 3 repeats the flagged check: `photo_own_visible` passes the author for any status (`cp.moderation_status = 'approved' or cp.user_id = auth.uid()`), on purpose, so the author still gets the row and can show "Under review". Without the check the author could sign their own flagged photo, which breaks **AC-4a**. Leave `photo_own_visible` itself unchanged: row visibility and file visibility differ on exactly this one case.
- Grants follow the house pattern: `revoke execute ... from public`, then `grant execute ... to anon, authenticated`.
- One select policy only. Drop the existing `comment_photos_storage_select` (own folder or admin) and create `comment_photos_storage_select` again as `for select to anon, authenticated using (bucket_id = 'comment-photos' and (select public.can_view_comment_photo_object(name)))`. With a single policy there is no OR between policies to reopen a case the function closes.
- Writes are untouched: uploads use `upsert: false` (`commentPhotos.ts`), so they are a plain insert and never depend on the select policy.
- Accepted edge: branch 2 skips `photo_own_visible`, so an author can still sign their own approved photo on their own hidden comment, or on a soft deleted recipe. They can already see that row, so nothing new leaks.
- Guests are signed in anonymously (`supabaseClient.ts` calls `signInAnonymously`), so in practice they hit this policy as `authenticated` with `is_anonymous`. `anon` stays in the policy as the fallback for a request with no session.

**State transitions**: unchanged (spec 0062). Sign access follows `photo_own_visible`, so every transition takes effect on the next sign with no extra code.

**API surface**:

| Surface | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `signCommentPhotoUrls(client, paths)` (shared) | Storage `createSignedUrls` | `paths: readonly string[]` (deduped, at most one page's worth: `pageLimit + 1` comments × 3 photos), `expiresIn: COMMENT_PHOTO_SIGNED_URL_TTL_SECONDS` | `ReadonlyMap<string, string \| null>` (null = denied or missing, which Storage reports the same way) | caller's session; `anon` or `authenticated` | whole call fails → every path maps to null, error logged |
| `resignCommentPhotoPage(queryClient, client, queryKey, pageIndex)` (shared) | wraps `signCommentPhotoUrls` | an infinite query key and one page index | writes fresh `signedUrl`s into `pages[pageIndex]` with `setQueryData`; returns the new map | same | never throws |
| `signCommentPhotoUrl(client, path)` (shared) | Storage `createSignedUrl` | one path | `{ data: url, error: null } \| { data: null, error }` | same | denied or missing → error |
| `withSignedCommentPhotoUrls(client, comments)` (shared) | wraps the above | comments with photos | same comments with `photo.signedUrl: string \| null` | same | never throws |
| `can_view_comment_photo_object(text)` | SQL, called by the one select policy | object name | boolean (admin, or own folder with no flagged row, or `photo_own_visible` and not flagged) | `anon`, `authenticated` | none |
| phase 2 migration | SQL | none | bucket private | run in the SQL editor | none |

`CommentPhoto` gains `signedUrl: string | null`. `getCommentPhotoUrl` is deleted (AC-8). New constants `COMMENT_PHOTO_SIGNED_URL_TTL_SECONDS = 3600` and `COMMENT_QUERY_STALE_TIME_MS = 50 * 60 * 1000`, both in `packages/shared`.

**Every producer of comments or photos** (each must hand back photos with `signedUrl` set; no other path may exist):

| Producer | Rule |
|---|---|
| `fetchRecipeComments` (recipe page, web and mobile) | `withSignedCommentPhotoUrls` on the page |
| `fetchAllComments` (`/admin/comments` all tab) | same |
| review queue fetch (`use-admin-review.ts`) | same |
| `postComment`, `editComment` results (`parseCommentJson`) | same, before returning |
| optimistic insert or edit in `use-comment-mutations` (web and mobile) | reuse each draft's `signedUrl`; the server result replaces it |
| edit draft field, photos already attached | draft state is seeded from `photo.signedUrl` (`use-photo-drafts`) |
| edit draft field, fresh upload | `signCommentPhotoUrl` on the uploaded path |
| admin delete or clear results | no photos returned; the queries are invalidated and refetched, which signs again |

There is no server rendering of comments today (only client hooks fetch them). If one is added, it signs with the server client from spec 0029 using the viewer's session. The `recipe-json-ld.test.ts` fixture is synthetic and stays.

**Caching and retry**: comment queries (recipe, admin all, review queue) set `staleTime: COMMENT_QUERY_STALE_TIME_MS`, so a page reused from cache is refetched (on mount, focus, or reconnect) before its URLs expire. No `refetchInterval`: a tab left open past an hour relies on the `onError` path below.
- **What a page is**: every comment list is a `useInfiniteQuery`, so a page is one entry in `data.pages`. Each list passes its own query key and the failed photo's page index to `resignCommentPhotoPage`. Keys per surface: recipe comments (web and mobile `use-comments.ts`), admin all tab (`use-admin-comments.ts`), review queue (`use-admin-review.ts`). The builder reads the exact key factories from those files.
- **Retry state**: a ref per list, holding the set of page indexes already re-signed and the set of photo paths already retried. A page's entry clears when that page's data is replaced (a refetch or the re-sign itself writes new URLs). So: one re-sign per page per data version, one attempt per photo.
- **Edit draft field**: the same rule. On a draft image's first `onError`, sign that draft's paths once with `signCommentPhotoUrls` and update draft state.
- **Logging (AC-6)**: Storage reports denied and missing paths the same way, so the client logs by outcome: `denied` when the re-sign returns null for the path, `load_failed` when the re-sign returned a fresh URL and that URL still failed to load.
- A photo with `signedUrl: null` shows "Under review" if its status is `flagged` and the viewer is the author, otherwise "Photo unavailable".

**Web images**: the new `remotePattern` for `/storage/v1/object/sign/comment-photos/**` leaves `search` unset (any query string). Confirm on one image locally against the installed Next version. Thumbnails stay optimized. The full size viewer uses `unoptimized`, so each hourly address doesn't trigger a full size optimizer run. The admin full size link is a plain `href`. Accepted: after an hour on an open admin page that link can be expired. Switching back to the tab refetches the stale list (50 minutes), which signs it again.

**Storage call behavior to confirm first**: the design assumes `createSignedUrls` returns per item `{ path, signedUrl, error }` and signs the allowed paths even when others in the batch are denied or missing. Task 1 confirms this against the live project with a mixed batch. If one denied path fails the whole batch, `signCommentPhotoUrls` filters to visible paths first. The row data already says which photos the viewer can see, so it only signs those.

**Seeded photos for the batch check**: the live project has 0 comment photos, so the check needs its own fixtures, committed (not inside a rolled back transaction, since the real Storage API has to see them), and removed afterwards.
- Names: `comment_photos.storage_path` must match `^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$`, so every fixture and every missing path is `<uid>/<uuid>.jpg`. Generate the uuids once (`select gen_random_uuid()` in the SQL editor) and paste them as constants at the top of the seed, the teardown, and the script, so all three use the same paths.
- Files: upload five small JPEGs through the dashboard Storage UI (service role, so any folder works):
  - `<test-account-uid>/<own-approved>.jpg` (own approved)
  - `<test-account-uid>/<own-flagged>.jpg` (own flagged, the AC-4a case)
  - `<test-account-uid>/<own-unattached>.jpg` (no row, the "not yet attached" case for AC-1)
  - `<seed-user-uid>/<other-approved>.jpg` and `<seed-user-uid>/<other-flagged>.jpg`
  Use `test@bartendingapp.dev` as the signed in caller; `<seed-user-uid>` is one of the pasted uuids.
- Rows: `supabase/tests/private_comment_photo_storage_seed.sql`, run in the SQL editor. It inserts the seed user into `auth.users` (same columns as `comment_safety_screening_check.sql`), then one comment per photo (`user_id`, `recipe_id` from a recipe with `deleted_at is null`, `body`, `moderation_status = 'approved'`), then four `comment_photos` rows (`comment_id`, `user_id`, `storage_path`, `position = 0`, `width = 100`, `height = 100`, and `moderation_status` set on insert). No row is ever `pending`: the insert trigger `comment_photos_request_screening` fires only for `pending` and would let Haiku change the status mid check. `comments` has no insert trigger (only `comments_set_updated_at` before update and `comments_resolve_reports` before delete), so seeding approved comments starts no screening.
- Batch: the four fixture paths with rows, plus enough uuid shaped missing paths (`<seed-user-uid>/<uuid>.jpg`) to reach 60, the page size ceiling (`pageLimit + 1` comments × 3 photos at the current `pageLimit`; the script reads the constant, and if it is larger than 19 the batch grows to match). Run it twice through a hand run script `packages/shared/scripts/check-comment-photo-sign-batch.ts` (loads `.env` like the classify ingredients script). First as the test account (the password comes from you at run time, never stored), then as a guest: the script calls `signInAnonymously`, and the idle anonymous account cleanup job (spec 0017) removes that account later. Expected:
  - test account: own approved and other approved sign; own flagged, other flagged, and every missing path return an item error; the call as a whole succeeds
  - guest: only the two approved photos sign
  - if any denied path fails the whole call, switch `signCommentPhotoUrls` to the filter first fallback above
- Own pending photos stay in the rolled back SQL check (task 2), so no committed fixture is ever `pending`.
- Teardown: `supabase/tests/private_comment_photo_storage_teardown.sql` deletes the seed user (comments and photos cascade) and the test account's fixture comments, then you remove the five files in the dashboard (the orphan sweep catches any you miss). Run it only after task 7's phase 2 `curl` checks, which need the files to still exist.

**Value sourcing**:

| Action | Value | Source |
|---|---|---|
| render thumbnail / viewer | image address | `photo.signedUrl`, from `createSignedUrls` over `comment_photos.storage_path` |
| sign | lifetime | `COMMENT_PHOTO_SIGNED_URL_TTL_SECONDS` (3600, engineer's pick) |
| sign | allowed or not | `can_view_comment_photo_object` (the only select policy) |
| re-sign | which page | the list's own infinite query key and the failed photo's index in `data.pages` |
| re-sign | already retried | a ref per list: page indexes and photo paths, cleared when the page's data changes |
| failure log | reason | `denied` (re-sign returned null) or `load_failed` (fresh URL still failed) |
| sign batch | max size | `pageLimit + 1` comments × 3 photos (`comments.ts` fetch limit) |
| draft field preview (new upload) | image address | `signCommentPhotoUrl` on the path `uploadCommentPhoto` returned (own folder branch of `can_view_comment_photo_object`) |
| draft field preview (attached photo) | image address | `photo.signedUrl` seeded into draft state |
| optimistic photo | image address | the draft's `signedUrl` |
| retry on load error | fresh addresses | `signCommentPhotoUrls` over the page's paths, written to the query cache; once per page, one attempt per photo |
| query freshness | stale time | `COMMENT_QUERY_STALE_TIME_MS` (50 minutes) |
| author's flagged photo tile | text | existing `underReview` key |
| failure tile | text | new i18n key `comments.photoUnavailable` in all 9 locales (`en`, `es`, `fr`, `hi`, `ja`, `ko`, `pt`, `ru`, `zh`) in both `apps/web/messages/*.json` and `apps/mobile/src/i18n/locales/*.json` |
| admin full size link | href | the same `photo.signedUrl` |
| mobile image cache | key | the signed address (default `expo-image` behavior, no `cacheKey`) |

**Key invariants**:
1. The only way to read a comment photo without the service role is a signed URL, and signing is allowed only by `can_view_comment_photo_object`.
2. Visibility has one source of truth (the `comment_photos` row). No code moves or copies files when status changes.
2a. `comment-photos` has exactly one select policy on `storage.objects`. Policies combine with OR, so adding a second one would bypass the function's flagged exclusion; change the function instead.
3. A hidden photo stays reachable at most `COMMENT_PHOTO_SIGNED_URL_TTL_SECONDS` through an address issued before it was hidden.
4. One sign batch per fetched page.

**Security model**:
- Guests (anonymous session) and signed in users: can sign approved photos visible to them; never other people's pending or flagged ones.
- Authors: can sign anything in their own folder except flagged photos (pending photos and unattached uploads included). Accepted risk: an author can share their own unscreened photo's signed link for up to one hour.
- Admin: can sign everything (branch 1 of the function).
- Service role functions: unaffected by policies.
- Writes: unchanged (insert and delete policies from 0032; no update policy).

**Configuration required**: none. Web `next.config.ts` gains a `remotePattern` for `/storage/v1/object/sign/comment-photos/**` on the project host; the public pattern is removed in phase 2.

**Critical test scenarios**:
- Happy path: a guest loads a recipe with approved photos; one sign call; thumbnails and viewer render on web and mobile, verifies **AC-2**, **AC-5**.
- Permission: SQL check, run as `anon` (no session), as an anonymous signed in user, and as another signed in user, that `can_view_comment_photo_object` is false for pending, flagged, reported by caller, and blocked author photos, and true for approved. The author passes for own pending and unattached photos and fails for own flagged ones (while `photo_own_visible` still returns true for that flagged row). The admin passes for all. To test the policy itself, not only the function, the check inserts `storage.objects` rows (`bucket_id`, `name`) as the SQL editor's superuser inside the rolled back transaction, then for each caller runs `set local role` plus `set local request.jwt.claims` and counts the visible rows in `storage.objects`. It also asserts exactly one select policy exists for the bucket (`pg_policies`), verifies **AC-3**, **AC-4**, **AC-4a**.
- Partial batch: `signCommentPhotoUrls` with one denied path returns null for it and URLs for the rest, verifies **AC-3**. The seeded live batch (own flagged included) proves the same thing against the real Storage API, verifies **AC-3**, **AC-4a**.
- Re-sign: a failed image on page 2 of an infinite list re-signs only `pages[1]`, once; a second failure of the same photo makes no call; logs say `denied` or `load_failed` by outcome, verifies **AC-5**, **AC-6**.
- Locales: a guard test that every web and mobile locale file has `comments.photoUnavailable`, verifies **AC-6**.
- Every producer: post, edit, optimistic, and the edit draft each render a photo with a signed address, verifies **AC-4**, **AC-5**.
- Failure: the first image `onError` re-signs the page once in one batch; a photo that fails again shows the "Photo unavailable" tile with no loop; an author's flagged photo shows "Under review", verifies **AC-4a**, **AC-6**.
- Pre flip proof: while the bucket is still public, fetch a real signed URL as anon, another user, and the author. Public URLs work whatever the policy says, so only these signed fetches prove the policy grants access, verifies **AC-2**, **AC-3**.
- Removal: `adminDeleteCommentPhoto` and admin `deleteComment` call storage `remove` with the returned paths (vitest), and one live admin delete of a flagged fixture actually removes the file, verifies **AC-7**.
- Cutover: after phase 2, `curl` of a public address for the seeded approved, flagged, and unattached fixtures returns 400 or 404; a fresh screening run approves a new upload; the orphan sweep deletes an old orphan, verifies **AC-1**, **AC-9**.
- Guard: a test or grep check that no source file calls `getPublicUrl` on `COMMENT_PHOTOS_BUCKET`, verifies **AC-8**.

## Build plan

Tracer Bullet: one real signed thumbnail end to end first, then every surface, then the cutover.

1. Thin thread: migration A (`can_view_comment_photo_object` with its three branches, revoke then grant, then drop and create again `comment_photos_storage_select` as the single select policy; bucket still public). Then seed the fixtures (five dashboard uploads plus `private_comment_photo_storage_seed.sql`, see *Seeded photos for the batch check*) and confirm the `createSignedUrls` mixed batch behavior with `check-comment-photo-sign-batch.ts`, as the test account and as a guest. Keep the fixtures until the end of task 7. Then: shared `signCommentPhotoUrls` plus `withSignedCommentPhotoUrls` wired into `fetchRecipeComments`, `signedUrl` on `CommentPhoto`, the web recipe page thumbnail row reading `photo.signedUrl`, and the sign path `remotePattern` checked on one image locally. Satisfies **AC-2**, **AC-5**.
2. SQL check file `supabase/tests/private_comment_photo_storage_check.sql` covering every allow and deny case for the function and the policy, for every role, plus the one policy assertion. Satisfies **AC-3**, **AC-4**, **AC-4a**.
3. Thicken web: every producer in the table (fetches, review queue, post and edit results, optimistic updates, edit draft seeding, fresh upload signing), `COMMENT_QUERY_STALE_TIME_MS` on the comment queries, the full size viewer as `unoptimized`, and both admin lists including the full size link. Satisfies **AC-2**, **AC-4**, **AC-5**.
4. Thicken mobile: the same producers and stale time, with thumbnails, viewer, and draft field on `photo.signedUrl` (no `cacheKey`). Satisfies **AC-2**, **AC-4**, **AC-5**.
5. Failure handling on both apps: shared `resignCommentPhotoPage`, the per list retry ref, the same one time re-sign in the edit draft field, the "Photo unavailable" or "Under review" tile, the `comments.photoUnavailable` key in all 9 locales on web and mobile plus its guard test, and `denied` / `load_failed` logging. Satisfies **AC-4a**, **AC-6**.
6. Delete `getCommentPhotoUrl`, add the guard test, and add vitest coverage for the signing helpers (partial batch, whole call failure) and for the admin removal file deletes. Satisfies **AC-3**, **AC-7**, **AC-8**.
7. Deploy web, run the pre flip signed URL fetches (anon, another user, author) against the seeded fixtures, then phase 2: migration B (`update storage.buckets set public = false where id = 'comment-photos'`), run in the SQL editor; remove the public `remotePattern`; run the `curl` checks on the fixtures, one live admin delete of the other flagged fixture, and confirm screening and the sweep. Last, run `private_comment_photo_storage_teardown.sql` and remove the remaining files. Satisfies **AC-1**, **AC-8**, **AC-9**.

## Migration plan

**Strategy**: strangler (the new path runs beside the old one until the old one is turned off).
**Phases**:

1. Migration A plus client code (tasks 1 to 6), with the bucket still public. Signed URLs work on public buckets, so nothing breaks, and old bundles keep using public addresses.
2. After the web deploy is live, migration B flips the bucket private (task 7). Any tab still running the old bundle shows broken images until it reloads.
**Rollback**: phase 2 → `update storage.buckets set public = true where id = 'comment-photos'` (instant, no data change). Phase 1 → revert the commit; the new select policy is a superset of the old one except for own flagged photos, so it is harmless to leave in place, or restore the old own folder or admin policy.
**Risks**: a surface missed in phase 1 breaks at the flip (the AC-8 guard catches it); a slow `photo_own_visible` on large batches (it uses existing indexes, at most about 60 paths a page).

## Consequences

**Positive**:

- F-04 is closed: unscreened and flagged files can no longer be fetched by address.
- No new infrastructure, and one visibility rule shared by rows and files.

**Negative / tradeoffs**:

- One extra request per comment page, and images lose browser and app caching across hourly address changes on web and mobile; the `next/image` optimizer refetches each thumbnail source about once an hour per viewer.
- An author can no longer see their own flagged photo, only an "Under review" tile.
- A hidden photo stays reachable for up to an hour through an address someone already holds, and an author can share their own pending photo for up to an hour.
- Comment photos can no longer be hotlinked or embedded outside the app (they were never in JSON-LD, so SEO is unaffected).

**Neutral**:

- `CommentPhoto` gains `signedUrl`, and every shared function that returns comments now makes one storage call.
- Client errors still go to `console.error` until feature 21 sets up client Sentry.

## Follow-up

- [ ] Phase 2 is a manual SQL editor run; note it in the feature row so it isn't forgotten after the deploy.
- [ ] `removeCommentPhotoFiles` ignores the `{ error }` that `remove()` returns; once feature 21 lands, report it so missed deletes are visible (the sweep still covers them).
