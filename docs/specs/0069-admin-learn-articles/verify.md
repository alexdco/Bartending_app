# Verify: admin Learn article management · spec 0069 · updated 2026-11-29
_Steps derived from spec 0069 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

Already confirmed during `/develop` (2026-11-29) on the dev server and the live database: the steps marked **(done in build)**. Run them again if the code changed since. Steps marked **(gap)** could not be checked during the build.

## UI / manual
- [ ] Sign in as the test admin, open `/en/admin/articles` from the "Articles" link in AdminNav → every article shows, newest updated first, with title, category, status badge, and a date in your locale **(done in build: 35 rows)** → AC-1
- [ ] Set Status to Draft, Category to Wine, type part of a title → the list narrows, the URL holds `status`, `category`, `q`; open a row, press Back → the same filtered list returns → AC-1
- [ ] Filter so nothing matches → "No articles match these filters" **(done in build)** → AC-1
- [ ] With more than 50 rows (or a lowered page size in a local build) → "Load more" fetches the next page with no repeats → AC-1
- [ ] New article, fill a valid form, Save → you land on its edit page; the row exists as a draft **(done in build)** → AC-2
- [ ] Edit page shows source topic, created, updated, first published; change the body, Save → "Saved", you stay on the page **(done in build)** → AC-3
- [ ] Narrow the window below the `md` width → Write and Preview tabs replace the side by side preview → AC-3
- [ ] A 2 character title, a 60 character summary, an empty body → an error next to each field, nothing saved **(done in build)** → AC-4
- [ ] On a never published draft, set Published, Save → "Have you fact checked this article?"; Cancel saves nothing; OK saves and sets `published_at`. Edit the summary and Save again → no second confirm → AC-5
- [ ] New article saved straight as Published (after the confirm) → `published_at` is set → AC-5
- [ ] **(gap)** In a production build (`pnpm --filter web build && pnpm --filter web start`) or a preview deploy: open a Learn article, edit its summary in admin, reload the public page → the change shows at once, not after 60 seconds; same for `/learn`, the category page, and `/sitemap.xml` after a new article is published → AC-6
- [ ] Move a published article from one category to another → the old `/learn/<old>/<slug>` URL answers 308 to the new one **(done in build with a wrong category URL)** → AC-7
- [ ] Archive a published article from the list → a confirm, the badge turns Archived, the article disappears from Learn, quiz questions pointing to it keep their link → AC-8
- [ ] Open an article in a second tab, save in the first, then Archive from a list loaded before that save → the stale message, nothing changes → AC-8
- [ ] Delete a never published draft → a confirm, the row disappears **(done in build)** → AC-9
- [ ] Draft with AI: disabled until the title is 3 to 120 characters and the topic is 10 to 1,000; with text already in the body or summary it asks "Replace the current body and summary?"; it shows "Drafting…", then fills body and summary, keeps the topic, saves nothing; the next Save stores the topic in `source_topic` **(done in build except the source_topic save)** → AC-10
- [ ] The body word count hint updates as you type and never blocks a save → AC-10
- [ ] Sign out, request `/en/admin/articles`, `/en/admin/articles/new`, and an edit URL → redirected to `/en` with no admin markup **(done in build for the list page)** → AC-11
- [ ] **(gap)** Sign in as a non admin account, request the same URLs → redirected to `/en` → AC-11
- [ ] With unsaved changes: close the tab, reload, press browser Back, click an AdminNav link, click the page's Back button → each asks first; the site header links do not **(done in build: AdminNav link, browser Back, leaving the page)** → AC-13

## Commands
- [ ] Paste `supabase/tests/admin_learn_articles_check.sql` into the SQL editor → every line PASS **(done in build: 17 of 17)** → AC-4, AC-5, AC-9, AC-11
- [ ] `curl -X POST <project>/functions/v1/draft-learn-article -d '{}'` with no auth → 401 **(done in build)** → AC-11
- [ ] **(gap)** The same call with a signed in non admin's access token → 403 → AC-11
- [ ] `pnpm vitest run packages/shared/src/adminLearnArticles.test.ts packages/shared/src/learnArticles.test.ts supabase/functions/draft-learn-article` → all pass, including the microsecond `updated_at` round trip **(done in build)** → AC-12, AC-14
- [ ] `git ls-files packages/shared | grep -i "learnArticleGeneration\|generate-learn-article"` → nothing; `packages/shared/package.json` has no `learn-article-generation` export or `generate-learn-article` script → AC-14

## Value sourcing
- [ ] Archive vs Delete follows `published_at`, not status: the archived, never published "What Is a Jigger?" duplicate shows Delete; a published one moved back to Draft shows Archive → value: derived `published_at is not null`
- [ ] View live link opens `/learn/<category>/<slug>` for a published row → value: derived slug path
- [ ] Title and summary with spaces around them save trimmed → value: input trimmed in `validateLearnArticleInput`
- [ ] `published_at` is never sent by the client: an update that sends `published_at = null` leaves it unchanged (check file) → value: trigger only
- [ ] The updated date shows in the browser's locale (switch to `/es`) → value: `Intl.DateTimeFormat(locale)`
- [ ] `source_topic` keeps its stored value after a save without Draft with AI, and changes after a save that followed a draft → value: the form session's last draft topic
- [ ] Draft with AI uses the form's current title and category (change the category, draft again → the article fits the new category) → value: form values
- [ ] The Edge Function admin check uses the caller's JWT (non admin → 403) → value: `is_current_user_admin()`
- [ ] The category redirect uses the row's real category (old URL → new category) → value: `fetchArticleDetail` row

## Acceptance-criteria coverage
- AC-1 list, filters, paging, empty states · AC-2 create · AC-3 edit, preview, metadata · AC-4 form and check file · AC-5 first publish confirm, trigger · AC-6 production cache refresh (gap) · AC-7 308 redirect · AC-8 archive and its stale guard · AC-9 delete, check file · AC-10 Draft with AI, word count · AC-11 page gates, function 401 and 403 (403 gap), check file · AC-12 stale save, unit test · AC-13 leave guard · AC-14 script removal, prompt test
