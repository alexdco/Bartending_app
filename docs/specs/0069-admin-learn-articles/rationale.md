# 0069. Admin Learn article management: rationale

## Context

Learn articles (spec 0025) live in `public.learn_articles`. Only the service role can write to the table: the offline `generate-learn-article` script inserts drafts, and every review, edit, and publish since then has been done by hand in Supabase Studio or the SQL editor, often as migrations full of hand written SQL (specs 0033, 0020 batch 2). About 40 rows exist across draft, published, and archived. The admin has no way to see drafts or read an article as it will render without querying the database.

Several things already in place constrain any admin editor. Quiz questions link to their source article (`quiz_questions.source_article_id`, `on delete set null`, spec 0042), so removing a row quietly removes quiz "Read more" links. Published articles have public, indexed URLs of the form `/learn/<category>/<id slug>`; the title part already redirects when it changes, but a wrong category returns 404. The three Learn routes are cached for 60 seconds (spec 0053), so a database edit takes about 2 minutes to show. Spec 0033 requires a sourced fact check before an AI draft goes public. The project rules say AI is called only from an Edge Function, writes stay functional with explicit error returns, and admin writes check `is_admin`.

Feature 64 (translate Learn) left open whether article content should move to markdown files in the repo with a sync script. An editor in the admin area only makes sense if the database holds the content, so this decision closes that question too.

This is web only (the admin area has never existed on mobile) and touches no regulated data.

## Options considered

### Option 1: Security definer functions, browser side calls (the recipe admin pattern)

`admin_upsert_learn_article` and `admin_delete_learn_article` Postgres functions check `is_admin` and are called with `supabase.rpc` from TanStack Query hooks in the browser, like `/admin/recipes`.

**Pros**:
- Matches an existing pattern exactly; nothing new to learn.
- Functions can return rich status codes (`stale`, `was_published`) in one round trip.

**Cons**:
- The browser can't refresh Next's cache, so edits still take about 2 minutes to show.
- More SQL to maintain for single table writes that RLS expresses in four short policies.

### Option 2: Admin RLS policies, server actions for writes, Edge Function for AI (chosen)

Four admin policies on `learn_articles` (the delete one limited to never published rows), writes made in Next.js server actions using the caller's cookie session, and `revalidatePath` after each write. AI drafts come from a new admin only `draft-learn-article` Edge Function that saves nothing.

**Pros**:
- Edits are live on the next load; the cache stays on for readers.
- The database itself enforces "never hard delete a published article".
- Very little SQL; the policies read like the rule they enforce.

**Cons**:
- Introduces the first server action in `apps/web`, a new pattern.
- Status codes like `stale` and `was_published` have to be derived from "zero rows affected" instead of being returned directly.

### Option 3: Content as repo markdown files plus a sync script

Articles live as `.md` files with front matter; editing happens in the repo and a script upserts them into `learn_articles` on deploy. The admin page would only list and preview.

**Pros**:
- Git history, review in pull requests, and easy translation diffs for feature 64.

**Cons**:
- It doesn't meet the request: create, edit, and delete in the admin area become a code change and a deploy.
- AI drafts and fact checks move to the terminal, which is the workflow being replaced.
- Two copies of the truth during sync, and a sync that can fail halfway.

## Rationale

The request is an in app editor, which rules out Option 3. Between Options 1 and 2, the deciding force is freshness. You chose to see edits right away, and only server side code can drop Next's cached Learn pages, so writes have to run on the server whatever authorizes them. Once they do, a security definer function adds nothing over RLS for single table writes, and RLS lets the database enforce the delete rule directly. The trigger change that pins `published_at` is what makes that rule watertight: without it, an admin session could clear `published_at` and then delete.

Delete is split into Archive (for anything ever published) and a real delete (for never published drafts) because the two risks are different. A published article has indexed URLs and may be a quiz source, so removing it should always be reversible. A never published draft has neither, and leaving junk drafts forever makes the list harder to use.

The AI draft copies `draft-submission-english`: admin only, saves nothing, fills the form. That keeps a bad draft from ever becoming a row, and fits the project rule that AI runs only in an Edge Function. You chose no usage cap. The risk is small because only admins can call it and each call costs about a cent, but it is listed as a negative and a follow up. Retiring the offline script leaves one prompt, so the accuracy rules can't drift between two copies.
