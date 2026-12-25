# 0088. Glossary admin tab: rationale

Decision record for [index.md](index.md). The build spec lives there; this file holds the reasoning.

## Context

Spec 0084 shipped the technique glossary: 27 terms, 243 translations, and about 374 forms (the exact words, per language, that turn into tappable links in recipe instructions and Learn articles). All of it arrived through reviewed seed migrations. Every change since, even removing one Spanish word that linked the wrong thing, has meant editing a review file, running a script to generate SQL, and pasting that SQL into the Supabase SQL editor. Spec 0084 named this as a known cost and suggested an admin tab if edits became frequent; the forms update on 2026-12-05 showed they already are.

The content has three properties that make editing harder than for articles or swaps. First, it is multilingual in a linked way: the 8 non English definitions are translations of the English one, so an English change silently makes them wrong, and nothing records which English text each was made from. Second, forms are dangerous: a form decides which words link, and a short Korean or Chinese form can match inside an unrelated longer word, and a form that equals another term's form after folding (Unicode and whitespace normalization) makes two terms fight over the same words. The seed pipeline caught these with a match report and validator that ran offline; an admin edit would skip them. Third, the apply script's SQL starts with `delete from public.glossary_terms`, so once anything is edited outside the script, the next script run wipes it.

The tables are written by no client today: RLS (row level security, the database rules deciding who may touch which rows) allows reads only. Readers see the glossary on web through a per request read on recipe pages and a 60 second cache on Learn pages, and on mobile through a persisted query refreshed every 24 hours. Two admin pages already set the local conventions: the Articles tab (spec 0069) writes through server actions so it can refresh cached Learn pages, and the Swaps tab (spec 0087) writes a whole list through one locked admin RPC and guards its seed scripts against overwriting admin edits.

Not deciding keeps every glossary fix at three manual steps, and keeps translations drifting unseen whenever the English is touched by hand.

## Options considered

### Option 1: Keep seed migrations, add a one term edit script

Fix in place: a script that pulls one term from the database into a small review file, lets you edit it, then writes an update migration for just that term, with the existing validator and match report.

**Pros**:
- No new UI, RPCs, or Edge Function; reuses the whole reviewed pipeline.
- Every change stays in a migration file, so git holds the full history.

**Cons**:
- Still three steps and a SQL editor run per fix, which is the problem.
- Does nothing about stale translations or drafting them.

### Option 2: Admin RLS policies and several writes from a server action

Add admin `insert`, `update`, `delete` policies on the three tables (as spec 0069 did for articles) and write the term row, each translation, and each locale's forms from a server action with PostgREST calls.

**Pros**:
- No new SQL functions; the policies are a few lines.
- The same shape as the Articles tab.

**Cons**:
- A term is up to 19 rows across three tables. Separate calls are not one transaction, so a failure partway leaves a term with translations but missing forms, visible to readers.
- The stale check and the source hash logic would live in TypeScript only, where any other admin path could skip them.

### Option 3: Server actions over one locked admin RPC, with hash based stale tracking and an AI draft function (chosen)

Writes go through three `security definer` RPCs that check admin, lock the term, and write all of it in one transaction, computing each translation's `source_en_hash`. Server actions run the shared validator first and refresh Learn pages after. A new admin only Edge Function drafts stale and missing languages from sample instructions the server action supplies.

**Pros**:
- All or nothing saves; the database enforces who may write and how the hash is set.
- Reuses both local patterns: server actions for cache refresh (0069), one locked RPC (0087).
- The editor's checks use the exact shared matcher and report functions.

**Cons**:
- The most to build: three RPCs, four server actions, an Edge Function, and the form check.
- Two layers (server action and RPC) to keep in step on error codes.

### Option 4: Use the Supabase dashboard table editor

Edit rows directly in the Supabase dashboard as the service role.

**Pros**:
- Nothing to build at all.

**Cons**:
- Bypasses every check that is not a database constraint: folded collisions, match counts, the slug rule's intent.
- No stale tracking, no drafting, and editing a term means touching three tables by hand.

## Rationale

The forces that matter are: edits are already frequent, the content is linked across 9 languages, a bad form is visible to readers immediately, and the script would wipe anything edited elsewhere. Option 1 keeps the safety but not the speed, and the speed is the goal. Option 4 gives speed and throws away every safeguard the seed pipeline earned in spec 0084. Between the two admin designs, a term spans three tables and up to 19 rows, and readers read those tables live on every recipe page. Option 2's separate writes would show readers a half saved term the first time a call fails; Option 3's single transaction can't. The Swaps tab made the same call for the same reason (spec 0087), and the server action layer on top is what the Articles tab needed for the Learn cache, which this content shares.

Stale tracking by hash is the smallest thing that makes translation drift visible. The repo already uses it for swap notes (`note_hash` and `source_note_hash`), so it is a known pattern with known behavior, and storing the source hash per row means the status is always derived, never a flag someone forgets to clear. Backfilling every live row as current is honest: they were reviewed together with their English in the 0084 seed.

The AI draft lives in an Edge Function because the project rule is that Claude is called only from Supabase Edge Functions, where the key lives. Sending the sample instructions from the server action, rather than having the function query them, keeps the matcher in one place: Edge Functions can't import `packages/shared`, and a hand copied matcher would be the largest copy in the repo. The prompt rules are small, so they follow the existing copy plus drift test pattern.

Making the database the source of truth, with the script able only to add, follows spec 0069's move for articles. The alternative guard (a source column, as 0087 did for swaps) would keep two editors of the same rows alive. For swaps that made sense, because the script reviews hundreds of ingredients in bulk; for about 30 glossary terms, the admin covers edits and the script's remaining job is drafting batches of new terms.

On mobile freshness, the existing 24 hour persisted query already meets "within a day" with no release. A version stamp the app checks on launch would make edits appear on the next open, at the cost of a new read and a mobile build; nothing yet says a day is too slow, so it is recorded as the next step if it ever is.
