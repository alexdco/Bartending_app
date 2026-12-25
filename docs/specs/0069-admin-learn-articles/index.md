# 0069. Admin Learn article management

**Date**: 2026-11-29
**Status**: In Progress

## Summary

This adds an Articles tab to the web admin area where you can list every Learn article (draft, published, or archived), edit one with a live Markdown preview, create one by hand or from an AI draft, archive it, and permanently delete it if it was never published. Today articles can only be seen and changed in the database, which is slow and easy to get wrong. Writes go through new admin only row level security policies (database rules that decide who may touch which rows), a save refreshes the public Learn pages right away, and the offline generation script is retired in favor of one admin only Edge Function. The database becomes the one place article content lives, which settles that question for feature 64 (translating Learn).

## Requirements

**User stories**:
- As the site admin, I want to see every article in one list with its status, so I can find drafts waiting for review without opening the database.
- As the site admin, I want to edit an article's title, category, summary, body, and status with a preview, so I can fix and publish content safely.
- As the site admin, I want to start a new article from a topic with an AI draft, or write one from scratch, so creating content doesn't need a terminal script.
- As the site admin, I want to archive a published article or delete a junk draft, so the Learn section only shows what I stand behind, without breaking quiz links or public URLs.
- As a non admin or guest, I must never reach this page or change an article.

**Acceptance criteria** (the contract, each criterion is IDed and independently checkable):
- **AC-1**: A signed in admin can open `/admin/articles` from a new "Articles" link in `AdminNav` and see every `learn_articles` row, whatever its status, newest `updated_at` first, 50 per page with a "Load more" (keyset pagination, meaning each page starts after the last row shown). Each row shows title, category, a status badge (Draft, Published, Archived), and the last updated date. The list can be narrowed by status (All, Draft, Published, Archived), by category (any of `LEARN_CATEGORIES`), and by a case insensitive "title contains" search, and the filters combine. Filters live in the URL search params (`status`, `category`, `q`), so Back from an edit page returns to the same filtered list. The list shows a loading state, an error state with Retry, "No articles yet" when the table is empty, and "No articles match these filters" when filters exclude everything. Dates show in the admin's locale (`Intl.DateTimeFormat`, date only).
- **AC-2**: From the list, "New article" opens `/admin/articles/new`, a form with title, category, summary, body (Markdown), and status (default Draft). Saving a valid form inserts one row and takes the admin to that article's edit page.
- **AC-3**: `/admin/articles/[id]/edit` opens the form filled with the article's current values, plus read only `source_topic`, `created_at`, `updated_at`, and `published_at`. An id that is not a valid uuid, or matches no row, shows the not found page. Saving a valid form updates that row in place, keeps you on the page, shows a "Saved" notice, and treats the saved values as the new unchanged state (so the unsaved changes guard and the first publish confirm both reflect the saved row). Save is disabled while a save is running, so a double click can't insert two rows. Beside the body textarea (in a tab on narrow screens) a live preview renders the body with the same `react-markdown` setup the public article page uses.
- **AC-4**: Title must be 3 to 120 characters, summary 70 to 160 characters (the existing `validateLearnSummary` rule), body 1 to 20,000 characters, category one of `LEARN_CATEGORIES`, status one of draft, published, archived; title and summary are trimmed before checking. A form that breaks a rule shows the error next to the field and saves nothing. The database rejects the same rows with check constraints, so no other path can store them.
- **AC-5**: When the form's status is Published and the article has never been published (`published_at` is null), Save first asks "Have you fact checked this article?"; Cancel saves nothing. The save then sets `published_at` to now, whether the row is being inserted or updated. `published_at` is never changed again by any later save, status change, or direct write, and is never cleared.
- **AC-6**: After any successful save, archive, or delete, the public Learn landing page, every category page, the article's page, and the sitemap show the change on the next page load, without waiting for the 60 second cache window.
- **AC-7**: Changing a published article's category keeps old links working: on web, a request to `/learn/<old category>/<slug>` permanently redirects to `/learn/<new category>/<slug>`; on mobile, an article opened by id shows regardless of the category in the route.
- **AC-8**: In the list, a row whose `published_at` is set shows an "Archive" action (hidden when it is already archived; shown for a draft that was published before). Archive sets status to archived after a confirm, the article stops showing on Learn, and the row and any quiz question pointing to it are kept. Archive carries the row's `updated_at` from the list, so it returns the AC-12 stale message instead of overwriting a newer edit. To bring an article back, set its status in the edit form.
- **AC-9**: A row whose `published_at` is null shows a "Delete" action instead. Delete asks for confirmation, then removes the row (any `quiz_questions.source_article_id` pointing to it becomes null by the existing foreign key rule). A delete of a row whose `published_at` is set, attempted directly against the database, removes nothing, and the UI reports "This article was published, archive it instead" if that happens. Deleting a row that is already gone counts as success (the list just refreshes).
- **AC-10**: On both the new and edit pages, "Draft with AI" takes a topic (10 to 1,000 characters) plus the form's current title and category, calls the `draft-learn-article` Edge Function with the browser's admin session, and fills the body and summary with the result. The topic field sits next to the button and keeps its text after a draft. The button is disabled until the title is valid (3 to 120 characters) and the topic is 10 to 1,000 characters, and while a draft is running. If the body or summary is not empty it first asks "Replace the current body and summary?". It saves nothing; the next Save stores the topic in `source_topic`. While it runs the button shows a loading state; on failure the form is unchanged and an error message shows. The body field shows a live word count with a "300 to 800 words is typical" hint, which never blocks a save.
- **AC-11**: A guest or a signed in non admin who requests `/admin/articles` or any sub route is redirected to the locale home before any admin markup or article data reaches them. The `draft-learn-article` function answers 403 to a non admin caller. An insert, update, delete, or non published select on `learn_articles` from a non admin session, made directly against the database, is rejected or returns nothing, and guests still see only published rows.
- **AC-12**: If the article changed after the edit page loaded (its `updated_at` no longer matches), Save writes nothing and shows "This article changed since you opened it. Reload to see the latest version."
- **AC-13**: Leaving the new or edit page with unsaved changes asks for confirmation first when you close the tab, reload, press the browser Back button, or click a link in `AdminNav` or the page's own Back link. Links outside the admin area (the site header) are not guarded.
- **AC-14**: The offline generator is retired: `packages/shared/scripts/generate-learn-article.ts`, `packages/shared/src/learnArticleGeneration.ts`, its test, the `./learn-article-generation` package export, and the `generate-learn-article` package script are removed. The accuracy rules, the word range (300 to 800), and the summary rules live once, in the Edge Function's prompt module, covered by its own unit test.

## Decision

**Chosen option**: Option 2: admin RLS policies on `learn_articles`, a Next.js server action for every write (so it can refresh the cached Learn pages), and one admin only Edge Function for AI drafts.

**Implementation skills**: `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`) · `nextjs-app-router-patterns` (`wshobson/agents`, `.agents/skills/nextjs-app-router-patterns/`) · `vitest` (`antfu/skills`, `.agents/skills/vitest/`)

Settled during the design (the RECOMMEND items):
- **Writes run in server actions, not browser RPC.** `revalidatePath` (Next's call to throw away a cached page) only works on the server, and AC-6 needs it. Runner up: a route handler, which adds a URL and a fetch wrapper for the same job. This is the first `"use server"` file in `apps/web`, so it also sets the pattern.
- **One revalidation call covers every Learn page**: `revalidatePath("/[locale]/learn", "layout")` (every locale, category, and article under that layout) plus `revalidatePath("/sitemap.xml")`. Runner up: a list of exact paths per save, which has to know the old category, the slug, and all nine locales, and gets one wrong sooner or later.
- **Stale check by `updated_at`.** The update is `.eq("id", id).eq("updated_at", expectedUpdatedAt).select("id, updated_at, published_at")`. Every action first checks the session the same way `admin/recipes/page.tsx` does (no user, or `user.is_anonymous`, or `isAdmin` false gives `forbidden`), so after that zero rows returned can only mean stale (AC-12). `updated_at` is carried as the exact string PostgREST returned (microsecond precision) from `fetchAdminLearnArticle` or the list, through the form, into the action. It is never parsed into a `Date`, because `toISOString()` drops to milliseconds and the match would always fail. A unit test pins a microsecond value. Archive uses the same guarded update. Runner up: no check, fine for one admin but two open tabs would silently overwrite each other.
- **`published_at` is owned by the trigger.** The existing `learn_articles_set_published_at` function becomes `before insert or update` and branches on `TG_OP` (`old` does not exist on insert). On `INSERT`: `published_at` is now when status is published, otherwise null, ignoring any value sent. On `UPDATE`: when `old.published_at` is set it is kept; otherwise it is set to now when status becomes published, else left null. A deliberate manual fix (for example backdating) is still possible from the SQL editor by wrapping it in `alter table public.learn_articles disable trigger learn_articles_set_published_at; … enable trigger …`; the migration comment says so. Without this rule, an admin session could clear `published_at` and then hard delete a published article, defeating AC-9.
- **Delete reads back on zero rows.** `deleteLearnArticle` deletes with `.select("id")`. If zero rows came back, it reads the id again: a row that still exists gives `was_published`, and a missing row counts as success (already gone).
- **The article page finds by id; category is optional.** `fetchArticleDetail(client, id, category?)` keeps its signature with `category` optional. Web calls it without a category and gets the row's real category. Mobile keeps passing its route category and is unchanged, query key included (a mobile link with an old category simply misses, an accepted edge case since mobile links come from the app's own fresh lists). On web, the page makes one combined check after the read: if the URL's category or slug is not the canonical one, it does a single `permanentRedirect` to `/learn/<real category>/<canonical slug>`. `generateMetadata` builds canonical and hreflang from the real category. With ISR, a wrong category URL caches a redirect response; at five categories per article that is bounded and accepted. Runner up: a required signature change that touches the mobile hook and its query key for no gain.
- **List query is fully specified.** `.order("updated_at", { ascending: false }).order("id", { ascending: false }).limit(51)`, with the cursor as `.or('updated_at.lt."<ts>",and(updated_at.eq."<ts>",id.lt.<id>)')`, the timestamp double quoted because it contains `:` and `+`. The `status` and `category` filters are added with `.eq`, and the search with `.ilike()` on `title` using the pattern `%<escaped q>%` after escaping `\`, `%`, and `_`. A 51st row means there's another page (`nextCursor` is the 50th row's `updated_at` and `id`). The search input waits 300 ms after typing stops and sends nothing when empty. The TanStack query key is `["admin-learn-articles", { status, category, q }]`, read from the URL params, and every successful save, archive, or delete invalidates `["admin-learn-articles"]`. A new index `learn_articles_updated_at_id_idx` on `(updated_at desc, id desc)` backs it. The order is what an admin cares about (what changed recently).
- **Edit page id check.** The page checks `id` against a uuid pattern before querying, calling `notFound()` if it doesn't match, because Postgres throws `22P02` on a bad uuid instead of returning null.
- **Form state survives revalidation.** A server action that calls `revalidatePath` also refreshes the client router. The form keeps its state in client component state, keyed by article id, and only resets it from the action's returned values, so the refresh doesn't wipe it.
- **Unsaved changes guard.** `beforeunload` covers closing the tab and reloading. A `popstate` handler covers the browser Back button. `AdminNav` links and the page's Back link go through a small `useConfirmLeave` check that asks before navigating. Next's App Router has no route change event to hook, so this is the practical limit (AC-13).
- **One renderer for the preview and the page.** The inline `<ReactMarkdown>` in the public article page becomes a shared `apps/web/src/learn/learn-article-body.tsx` (`LearnArticleBody`, keeping the `learn-article-body` class), used by both. react-markdown escapes raw HTML by default, and no `rehype-raw` is added, so the preview needs no sanitizer.
- **AI draft returns whatever Haiku wrote, and the form checks it.** The function checks the shape (two strings) and returns 502 on a broken reply, but a summary outside 70 to 160 characters is returned as is; the form's normal validation flags it and you fix it by hand. Runner up: retry inside the function until it fits, which spends tokens to save a few seconds of editing.
- **Model `claude-haiku-5-5`**, the same as `draft-submission-english`, with one forced tool call, a 45 second timeout, and one retry. The retired script used an older Haiku. The prompt keeps the old rules: the body starts with a `##` subheading and never a top level `#` heading (the page already renders the title as `h1`), no images or HTML, 300 to 800 words. The prompt module is `supabase/functions/draft-learn-article/article-draft.ts`, with `article-draft.test.ts` beside it, run by the root vitest config (which already includes `supabase/functions/**/*.test.ts`), the same layout as `english-draft.ts`.
- **Admin UI strings go in the `admin` namespace of all nine `apps/web/messages/*.json` files**, as the other admin pages do. Category names reuse the existing Learn category message keys, not new copies.
- **`source_topic` on save.** The action sends `sourceTopic` only when Draft with AI ran in this form session. When it's undefined, the update leaves the column out, so the stored value is kept.
- **The sitemap is refreshed too.** `apps/web/src/app/sitemap.ts` has no `revalidate` export and reads no request data, so Next builds it once at deploy and keeps it. `revalidatePath("/sitemap.xml")` is what refreshes it, so new and renamed articles reach it without a deploy.
- **Server actions pass the proxy.** The `proxy.ts` matcher already runs on `/[locale]/admin/...` POSTs and only refreshes the session cookie, which the action's cookie server client needs. `/develop` confirms this with one real action call in dev.

## Feature design

**Data model sketch**:

| Object | Change | Notes |
|---|---|---|
| `public.learn_articles` | no new columns | Columns stay `id, title, category, summary, body_markdown, status, source_topic, created_at, updated_at, published_at`. |
| `learn_articles_title_length_check` | new check | `char_length(title) between 3 and 120` |
| `learn_articles_title_trimmed_check` | new check | `title = btrim(title)` |
| `learn_articles_body_length_check` | new check | `char_length(body_markdown) between 1 and 20000` |
| existing checks | unchanged | category (`tools, spirits, wine, beer, other`), status (`draft, published, archived`), summary length 70 to 160, summary trimmed |
| `learn_articles_updated_at_id_idx` | new index | `(updated_at desc, id desc)` for the admin list |
| `learn_articles_set_published_at()` | replaced function, trigger now `before insert or update` | Behavior in Decision above. The `set_updated_at` trigger is unchanged. |
| RLS `learn_articles_select` | unchanged | `to anon, authenticated using (status = 'published')` |
| RLS `learn_articles_admin_select` | new | `for select to authenticated using (public.is_current_user_admin())`. Postgres combines select policies with OR, so an admin sees every row and everyone else is unchanged. |
| RLS `learn_articles_admin_insert` | new | `for insert to authenticated with check (public.is_current_user_admin())` |
| RLS `learn_articles_admin_update` | new | `for update to authenticated using (public.is_current_user_admin()) with check (public.is_current_user_admin())` |
| RLS `learn_articles_admin_delete` | new | `for delete to authenticated using (public.is_current_user_admin() and published_at is null)` |
| grants | changed | `grant insert, update, delete on public.learn_articles to authenticated` (the policies are the gate; `anon` stays revoked) |
| `quiz_questions.source_article_id` | unchanged | `on delete set null` now only ever fires for a deleted, never published draft. |

The migration runs in one transaction. It first backfills `published_at = coalesce(updated_at, created_at)` on any row with status published and a null `published_at` (so the Archive versus Delete rule can't treat a live article as never published), then checks that every row passes the new checks and raises if one doesn't, so nothing is applied halfway. The migration, a rollback, and a read only check file follow the project's usual hand applied pattern (`supabase/migrations/`, `supabase/rollbacks/`, `supabase/tests/`). Regenerate `packages/shared/src/database.types.ts` afterwards (the row type itself doesn't change).

**State transitions**:

`status` moves freely between draft, published, and archived through the form or the Archive action. `published_at`: null, then set once on the first move to published (on insert or update), then never changes. "Ever published" means `published_at is not null`, and that decides Archive versus Delete (AC-8, AC-9).

**API surface**:

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/[locale]/admin/articles` (page) | GET | `status`, `category`, `q` search params | server gate, then the client list | admin, else redirect to `/` | none shown; non admin is a silent redirect (AC-11) |
| `/[locale]/admin/articles/new` (page) | GET | none | empty form | admin, else redirect | none |
| `/[locale]/admin/articles/[id]/edit` (page) | GET | `id` | form filled from `fetchAdminLearnArticle` | admin, else redirect | unknown id renders not found |
| `listAdminLearnArticles(client, { status?, category?, q?, cursor?, limit })` (shared, PostgREST select) | GET | filters, cursor `{ updatedAt, id }`, limit 50 | `{ data: { rows, nextCursor }, error }` | admin session (admin select policy) | Supabase error returned, not thrown |
| `fetchAdminLearnArticle(client, id)` (shared) | GET | `id` | full row or null | admin session | null for unknown id |
| `saveLearnArticle(input)` (server action, `apps/web/src/admin/learn-article-actions.ts`) | POST | `id?`, `expectedUpdatedAt?` (string, required with `id`), `title`, `category`, `summary`, `bodyMarkdown`, `status`, `sourceTopic?` | `{ data: { id, updatedAt, publishedAt }, error: null }` or `{ data: null, error }` | cookie server client, non anonymous user plus `isAdmin` check, then RLS | `invalid` (with field errors), `stale`, `forbidden`, `unknown` |
| `archiveLearnArticle(id, expectedUpdatedAt)` (server action) | POST | `id`, `expectedUpdatedAt` (string) | `{ data: { id, updatedAt }, error }` | same | `stale`, `forbidden`, `unknown` |
| `deleteLearnArticle(id)` (server action) | POST | `id` | `{ data: { id }, error }` | same; RLS adds `published_at is null` | `was_published` (zero rows deleted and the row still exists), `forbidden`, `unknown`; an already missing row is success |
| `draft-learn-article` (Edge Function) | POST via `supabase.functions.invoke` | `title` (3 to 120), `category` (enum), `topic` (10 to 1,000) | `{ bodyMarkdown, summary }` | caller JWT, `is_current_user_admin()` | 400 invalid input, 401 no session, 403 not admin, 502 bad or failed model reply |

Every server action validates with the shared `validateLearnArticleInput` (in `packages/shared/src/adminLearnArticles.ts`) before writing, and calls the two `revalidatePath` lines after any successful write (AC-6). Errors follow the project's explicit `{ data, error }` return, never a thrown error for an expected failure.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| List | title, category, status, updated date | `learn_articles` columns |
| List | Archive vs Delete action | derived: `published_at is not null` |
| List | View live link (published rows) | derived: `/learn/${category}/${buildLearnArticleSlugPath(id, title)}` |
| Save | trimmed title and summary | input, trimmed in `validateLearnArticleInput` |
| Save | `published_at` | trigger only (never sent by the client) |
| Save | first publish confirm shown | derived: form status is published and the form's current `published_at` is null (loaded with the form, then replaced by the `publishedAt` each save returns; always null on the new page before its first save) |
| Save | "Saved" notice and new unchanged state | the action's returned `{ id, updatedAt, publishedAt }` plus the submitted values |
| List | locale date | `updated_at` formatted with `Intl.DateTimeFormat(locale)` |
| Draft with AI | word count hint | derived: body split on whitespace |
| Save | stale detection | input `expectedUpdatedAt` (the `updated_at` loaded with the form) against the row |
| Save | `source_topic` | the topic last used for Draft with AI in this form session; otherwise the stored value is kept (new rows: null) |
| Draft with AI | title, category | the form's current values |
| Draft with AI | topic | a text field shown with the button |
| Draft with AI | body and summary | Haiku tool reply, returned by the function |
| Edge Function | admin check | `is_current_user_admin()` with the caller's JWT |
| Category redirect | real category | `fetchArticleDetail` row (no category filter) |

**Key invariants**:
- `published_at`, once set, never changes or clears (trigger), so "was ever published" can't be undone and a published article can never be hard deleted (RLS delete policy).
- Guests and non admins see exactly what they see today: published rows only.
- Every write that changes what the public sees is followed by revalidation.
- The AI draft never writes to the database.
- Article content lives in `learn_articles` only. No repo markdown copy, no sync script.

**Security model**: One role matters: admin (`user_preferences.is_admin = true`, read through `is_current_user_admin()`). Admins read and write every article and may delete only never published ones. Everyone else, signed in or guest, reads published rows only and cannot write. Pages are gated on the server before render (the `/admin/recipes` pattern). Server actions check `isAdmin` too, but RLS is the real boundary. The Edge Function checks admin with the caller's own JWT and reads no data. Its inputs come from the admin only, so prompt injection is not a concern. Sentry events from the function and the actions carry ids and error codes only, never article text. No regulated data.

**Configuration required**: none new. `ANTHROPIC_API_KEY` and `SENTRY_DSN` are already set for Edge Functions. `draft-learn-article` must be deployed (JWT verification on).

**Critical test scenarios**:
- Happy path: create a draft by hand, then open it, use Draft with AI, edit, set Published, confirm fact check, save; it appears on `/learn/<category>` on the next load and `published_at` is set. Verifies **AC-2**, **AC-3**, **AC-5**, **AC-6**, **AC-10**.
- Insert as published: a new article saved straight as Published gets `published_at` (the trigger's insert branch). Verifies **AC-5**.
- Failure case: two tabs edit one article; the second save returns stale and writes nothing. A unit test round trips an `updated_at` with microseconds (`2026-11-29T12:00:00.123456+00:00`) and still matches. Verifies **AC-12**.
- First publish then edit: publish once (confirm shown), edit the summary and save again; no second confirm. Verifies **AC-3**, **AC-5**.
- Failure case: as admin, `update learn_articles set published_at = null` on a published row leaves it unchanged, and a following delete removes 0 rows. Verifies **AC-5**, **AC-9**.
- Validation: a 2 character title, a 60 character summary, or an empty body is rejected by the form and, sent directly, by the database. Verifies **AC-4**.
- Category change: publish under `spirits`, move to `other`; the old URL returns a 308 to the new one. Verifies **AC-7**.
- Auth/permission: a non admin hitting `/admin/articles` is redirected; a non admin JWT gets 403 from `draft-learn-article`; non admin insert, update, and delete affect 0 rows; anon select returns published rows only. Verifies **AC-11**.
- AI failure: the function returns 502; the form keeps its content and shows an error. Verifies **AC-10**.

## Build plan

Tracer Bullet: the first task proves the whole path (database, shared, server action, page, public refresh) on the thinnest edit, then each later task thickens one part.

1. Migration `supabase/migrations/20261129150000_admin_learn_articles.sql` (preflight row check, the three checks, the index, the replaced trigger function on insert or update, the four admin policies, the grants), plus `supabase/rollbacks/20261129150000_admin_learn_articles_down.sql` and `supabase/tests/admin_learn_articles_check.sql`. Applied by hand in the SQL editor, then regenerate types and run the security advisor. Satisfies **AC-4**, **AC-5**, **AC-9**, **AC-11**.
2. Thin thread: shared `adminLearnArticles.ts` (`validateLearnArticleInput`, `fetchAdminLearnArticle`, update with the stale check), the `saveLearnArticle` server action with revalidation, and a server gated `/admin/articles/[id]/edit` page with the plain form (no preview yet). Edit a published article's summary and see it live on the next load. Satisfies **AC-3**, **AC-4**, **AC-6**, **AC-11**, **AC-12**.
3. List page: `listAdminLearnArticles` with keyset pagination and the three filters, `/admin/articles`, the "Articles" link in `AdminNav`, and the View live link. Satisfies **AC-1**, **AC-11**.
4. Create: `/admin/articles/new` reusing the form, the insert branch of `saveLearnArticle`, the first publish confirm dialog, and the redirect to edit. Satisfies **AC-2**, **AC-5**.
5. Remove actions: `archiveLearnArticle` and `deleteLearnArticle` server actions, the Archive or Delete row action with confirms, and the `was_published` message. Satisfies **AC-6**, **AC-8**, **AC-9**.
6. Editor polish: extract `LearnArticleBody` from the public article page and use it there and in the live Markdown preview (side by side, tabs on narrow screens); add the unsaved changes guard (`beforeunload`, `popstate`, `useConfirmLeave` on admin links). Satisfies **AC-3**, **AC-13**.
7. Category redirect: make `category` optional in `fetchArticleDetail` (update `learnArticles.test.ts`), call it without a category on web, replace the slug only redirect with the combined category plus slug redirect, and build metadata from the real category. Confirm the mobile hook still typechecks and renders unchanged. Satisfies **AC-7**.
8. AI draft: `supabase/functions/draft-learn-article/` (`index.ts`, plus `article-draft.ts` carrying the accuracy rules, word range, `##` heading rule, and summary rules, with `article-draft.test.ts`), deployed, and the Draft with AI control with topic field, enable rules, replace confirm, word count hint, and loading and error states on both pages. Satisfies **AC-10**, **AC-11**, **AC-14**.
9. Retire the script: delete `generate-learn-article.ts`, `learnArticleGeneration.ts` and its test, the package export and script; update the comment in `quizGeneration.ts` that points at it. Satisfies **AC-14**.
10. Admin strings for every new label and message in all nine message files. Satisfies **AC-1** through **AC-13** (UI text).

## Consequences

**Positive**:
- Review and publishing happen in the app, so the spec 0033 fact check flow no longer means hand written SQL.
- Edits show on the public site at once instead of after about 2 minutes.
- Published URLs and quiz source links can't be broken by a delete; category changes redirect.
- One AI prompt for article drafts instead of a script on an older model.

**Negative / tradeoffs**:
- Admin sessions gain write access to a public facing table. A stolen admin session can now rewrite or unpublish Learn content (it already could for recipes).
- AI drafts have no cost cap (you chose admin only, no cap). A runaway client loop is limited only by the admin check; watch Anthropic usage.
- Batch generation from the terminal is gone; drafting many articles at once now means repeating the button.
- The first server action in `apps/web` is a new pattern the team has to learn and test (server actions aren't covered by the current client hook tests).
- Revalidating the whole Learn layout rebuilds every Learn page on the next visit after each save. Cheap at today's size, but a little wasteful.

**Neutral**:
- Settles part of feature 64: article content lives in the database. Translations should be planned as database rows edited in this admin area, not repo files plus a sync script.
- `learn_articles` comments that say "reviewed/published by hand in Studio" become stale; the migration updates the table comment.
- Mobile code is unchanged; `fetchArticleDetail` keeps a compatible signature with `category` now optional.

## Follow-up

- [ ] Update scope feature 64 to record that Learn content lives in the database (this spec), so its design starts from database translation rows.
- [ ] Spec 0025 and spec 0033 describe Studio as the review path; `/sync` should flag them as partly superseded by this spec.
- [ ] If Anthropic usage from `draft-learn-article` ever surprises you, add the one row per day cap pattern (`photo_screening_usage`).

## Rationale

Reasoning and options: see [rationale.md](rationale.md).
