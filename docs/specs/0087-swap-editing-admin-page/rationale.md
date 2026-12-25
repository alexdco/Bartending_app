# 0087. Swap editing admin page: rationale

## Context

Ingredient swaps (spec 0065, widened by spec 0076) live in `ingredient_substitutes`: up to 8 one way rows per ingredient. Bar swaps take ranks 1 to 5. For an alcoholic ingredient, swaps to a non alcoholic ingredient take ranks 6 to 8. Each row has an English note whose translations are kept fresh by a hash. The rows feed the Quick Build 86'd banner and the Service menu hint through `fetch_bar_service_data`, and the mocktail switch through `fetch_recipe_detail`. Direct writes are revoked from clients. Today the only write path is a three step pipeline: a Haiku propose script writes a review file, you edit and mark it, and an apply script turns it into SQL that you paste into the SQL editor. That SQL deletes and reinserts each listed ingredient's rows.

This works well for a first pass over about 400 ingredients, but it's heavy for the ongoing work: fixing one bad ratio, adding a forgotten swap, reordering two rows, or adding a non alcoholic option for a single spirit. Each of those costs a full propose, review, and apply round. The delete and reinsert also throws away every translation of the ingredient's notes, even when only the order changed. And nothing records whether an ingredient's swaps were last set by the script or by a person. So a later `propose --all` run could replace a careful hand fix without anyone noticing.

The forces: the project is a small team (effectively one catalog owner, possibly a second admin), the admin area already exists in the web app with established patterns (server side admin gate, `security definer` RPCs with an `is_admin` check, TanStack Query hooks, a leave guard), and the catalog is small enough that no performance concern applies. The project's live database changes go through the SQL editor by hand, so the solution must not need a migration or a manual SQL step for each content edit. That's the whole point of the feature. The placement rule (which swaps go in which rank range) already exists in TypeScript and is load bearing for Quick Build's like for like top 3 (spec 0076 AC-17), so any new write path must honor it exactly.

Not deciding leaves swap maintenance stuck behind the review file pipeline. In practice small fixes don't get made, and translations keep getting thrown away.

## Options considered

### Option 1: Fix in place, a single ingredient script mode

Keep the pipeline and make it lighter: add `--ingredient <name>` to the propose and apply scripts, so one ingredient can be reproposed, hand edited in its review entry, and applied. Apply could also update kept rows in place instead of deleting them.

**Pros**:
- No new UI, no new RPCs, and a small diff inside scripts you already know.
- Every edit still passes through a reviewed file, which works as a written record.

**Cons**:
- Still a file edit plus a manual SQL editor run per change, which is exactly what the scope feature wants gone ("changes show on the next load without a migration").
- No overview of which ingredients need work, which notes are untranslated, or which spirits lack a non alcoholic swap.
- JSON editing gives no help with the placement rule, the allergen impact, or valid ingredient ids until apply runs.

### Option 2: Admin editor with a whole list RPC and a source column (chosen)

A Swaps tab lists ingredients with review state and filters. An editor page shows the swaps in their placement sections, and Save calls one `security definer` RPC that replaces the ingredient's list in a locked transaction, updating kept rows in place. `ingredients.substitutes_source` records `script` or `admin`, and the scripts skip admin rows unless told otherwise. This is the same shape as the food pairing admin picker (`admin_set_recipe_pairings`, spec 0085).

**Pros**:
- One click save, live on the next load, no SQL editor step.
- All or nothing writes. The database checks the placement rule whatever the client does.
- Translations survive reorders and edits that leave the note alone.
- Follows patterns the admin area already uses, so there's little new to learn or operate.

**Cons**:
- The placement rule gets a second check in SQL beside `substituteRanks`, so the two can drift if one changes alone.
- Last write wins between two admins on the same ingredient.
- Edited notes fall back to English until `translate-catalog` runs.

### Option 3: Per row writes through admin RLS policies

Grant `authenticated` admins `insert`, `update`, and `delete` on `ingredient_substitutes` through `is_admin` RLS policies (the Learn articles pattern, spec 0069), and have the editor write each row change directly through PostgREST.

**Pros**:
- No RPC to write. Each row edit is a plain table call.
- Fine grained: a ratio change touches exactly one row.

**Cons**:
- A reorder is several statements from the client, so a failure partway leaves a half applied order, and the rank uniqueness fights the intermediate states.
- The placement rule spans rows (contiguous ranks, caps per group), which a row level policy or check cannot express. It would only live in the client.
- Stamping `substitutes_reviewed_at` and the source becomes a separate client call that can be skipped or fail on its own.

### Option 4: Admin UI that produces apply SQL

An admin page edits swaps in the browser but outputs the same apply SQL file the scripts produce, which you then run in the SQL editor.

**Pros**:
- Keeps one write path (the reviewed SQL), with no new write RPC.
- A friendly editor with placement and allergen hints.

**Cons**:
- Still a manual SQL editor step per change, failing the scope's "next load without a migration" bar.
- Builds most of Option 2's UI but keeps the slowest part of today's flow.

## Rationale

Option 2 is the only one that meets the scope's bar ("changes show on the next load without a migration") while keeping the database as the enforcer of the rules. Options 1 and 4 both keep a manual SQL step per edit, and that friction is the reason the feature exists. Option 3 removes the step, but it puts a multi row rule (contiguous ranks per group, caps) and the review stamp in the client, where a half finished reorder or a skipped stamp corrupts what Quick Build shows. A whole list RPC makes each save one atomic statement of intent, the same shape the food pairing picker already proved in this codebase. So it adds almost no new operational surface.

Updating kept rows in place, instead of copying the scripts' delete and reinsert, follows from the translation force. Translations cost a paid script run, and they're keyed by note hash, so preserving rows whose note didn't change keeps them valid for free. That needs the rank uniqueness to be deferrable, a small, contained schema change. Translating on save was considered and declined for now. It would add a paid Haiku call, a new Edge Function, and a new failure mode to every save, while the existing English fallback already makes stale translations safe. It stays a follow up if the manual step hurts.

The source column answers the coexistence force with the least machinery: a column the three write paths each stamp, a paired check that keeps it honest, and a guard the apply SQL evaluates when it runs, not when it was generated, so an admin edit made in between still blocks it. A full history table or an editor id was declined. With one or two admins, knowing whether a script or a person last touched an ingredient is what actually prevents a clobber. Last write wins with a row lock was accepted for the same reason: concurrent edits of one ingredient are very unlikely at this team size, and a stale check is a cheap follow up if that changes. The second placement check in SQL is the price of database side enforcement. It's kept honest by stating the rule once in AC-9, and by the Consequences entry naming all three places a future rank change must touch.

### Calls made while writing (recommended, not asked)

- **List read path**: one `security invoker` RPC with the admin check, because filters over aggregates (counts, the 8 locale pending rule, used in a live recipe) can't be expressed as PostgREST filters. Runner up: compute the filters on the client from full table reads, which means more round trips and logic duplicated outside the database.
- **Ranks on the wire**: the client sends explicit ranks computed by `substituteRanks`, and the RPC only validates them. So there is one placement algorithm (TypeScript) plus one checker (SQL), not two algorithms. Runner up: the RPC derives ranks itself, which means a second copy of the algorithm.
- **Candidate list**: load all ingredients once (about 400, paged in 1000 row ranges) and filter on the client. Runner up: server search on each keystroke, which isn't needed at this size.
- **Category labels and English names stay as literals** in the admin, matching the food group labels in spec 0085.
- **Rows that no longer fit** after a category change are shown, and they block Save until removed, rather than being dropped silently. Runner up: auto remove on load, which would delete data without you seeing it.
- **Staples are allowed as substitutes**, since soda water and similar staples are real swaps.
