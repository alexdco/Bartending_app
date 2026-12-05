# 0083. Save my version of a recipe: rationale

## Context

Home bartenders rarely make a recipe exactly as written. They cut the syrup, swap the base spirit, or add a tincture, and today the app only lets them remember that as a free text note (spec 0079), which cannot drive the unit toggle, the strength estimate, or the batch calculator. Two features already produce changed recipes and then throw them away: the mocktail switch (spec 0076) and the Quick Build swap banner (spec 0065). And the submissions queue (spec 0064) only accepts recipes typed from scratch, so a good riff on a classic loses its link to the drink it came from.

The forces: the app is guest first (anonymous sessions get the full experience, spec 0079 set the bar for private per recipe data), so anything personal must work without an account and stay private, with no admin read. Recipe data is translated and edited over time by the admin and by import jobs (specs 0030, 0045, 0056), so anything copied from a recipe can drift from its source. The recipe page is already busy (units, batch, strength, mocktail, notes), and both web (Next.js, cached server rendering) and mobile (Expo) must behave the same. Everything personal must stay out of server rendered and cached HTML.

Not deciding leaves users with notes that tools can't read, mocktail and swap results that vanish on reload, and community submissions that can't credit the original. The engineer confirmed the scope in the design conversation: anyone, guests included; ingredients and instructions editable; several named versions per recipe; a switcher on the recipe page; catalog autocomplete with free text allowed; snapshots with an "original changed" notice; units, strength, and batch on versions (not shopping list or print); entry from the recipe page, the mocktail switch, and the Quick Build banner; a My versions row on Saved; field limits matching submissions with caps of 5 per recipe and 100 total; submissions copied with their status shown; "A riff on X" credit; owner only privacy; a stale guard; confirm on delete; a standalone view for versions whose original is gone.

## Options considered

### Option 1: Two owner only snapshot tables written through a checked save function, linked to submissions by id

`recipe_versions` holds the header and a stored fingerprint of the original; `recipe_version_ingredients` holds the lines in the same shape as `recipe_ingredients`. Clients may only read and delete their own rows. One security definer `save_recipe_version` function checks the caller, validates, enforces caps under an advisory lock, checks staleness, and replaces the lines in one transaction. Reads are security invoker functions. Submissions get `source_version_id` and `based_on_recipe_id`; recipes get `based_on_recipe_id`.

**Pros**:
- Lines join to `ingredients` exactly like recipe lines, so strength, allergens, and units reuse existing data and code.
- Privacy and recipe visibility come from RLS, not repeated rules, the pattern spec 0079 already uses.
- An atomic save means no version ever exists with half its lines.

**Cons**:
- Two tables and five new functions to build, test, and keep in sync with the recipe detail shape.
- The fingerprint function must hash exactly the fields that matter, or it gives false or missed notices.

### Option 2: One table with a jsonb lines column

Like `recipe_submissions.ingredients`: each version is one row with its lines in a JSON array, validated by an immutable check function.

**Pros**:
- One table, and the atomic save comes for free; the closest shape to the submission it may become.
- Simpler RLS (one policy set).

**Cons**:
- Every read must unpack the JSON to join ingredient data for strength and allergens.
- No foreign key from a line to `ingredients`, so a merged or deleted ingredient leaves dangling ids.

### Option 3: Store only the differences against the live original

A version stores a list of operations ("line 2 measure to 1.5 oz", "add chili tincture") applied to the live recipe at read time.

**Pros**:
- Fixes to the original (a typo, a better measure) flow into every version automatically.
- Very small rows.

**Cons**:
- Operations break when the original's lines are reordered, removed, or merged by the import or cleanup jobs, and there is no good way to repair them silently.
- A version cannot outlive its original, which the engineer wants (standalone view), and submitting needs a full recipe anyway.

### Option 4: Reuse recipe_submissions with a private draft status

Add a `draft` status to `recipe_submissions` and treat drafts as versions.

**Pros**:
- No new tables; the submit form and its validation are already built.

**Cons**:
- Submissions are signed in only, admin readable, and screened by Haiku, all wrong for a private, guest friendly version.
- It mixes two lifecycles in one table and complicates spec 0064's caps, sweeps, and review queue.

## Rationale

Option 1 fits the forces best. The guest first, owner only privacy requirement points straight at the spec 0079 pattern (owner RLS, no admin policy, security invoker reads), and Option 4 fails it outright because submissions are admin readable and need an account. The requirement that units, strength, and batch work on a version means its lines must carry the same parsed amounts and ingredient links as `recipe_ingredients`. A child table with a real foreign key to `ingredients` delivers that with plain joins, where Option 2 would unpack JSON on every read and lose referential integrity when the import job merges ingredients.

The drift force (admin edits, translations, fame updates) is why a snapshot plus a fingerprint beats both a silent snapshot and Option 3. Snapshots are robust to any change the import and cleanup jobs make. The fingerprint, taken over only the English instructions and the ingredient lines, tells the user about changes that matter and ignores the frequent ones that don't (a bare `updated_at` comparison would fire on every fame or image refresh). Option 3's automatic inheritance is attractive, but it breaks exactly when the catalog jobs reshape lines, and it cannot survive an original's deletion, which the engineer explicitly wants handled.

Linking submissions by id (`source_version_id`, `based_on_recipe_id`) rather than merging the concepts keeps spec 0064's pipeline untouched in behaviour while satisfying the scope's "keep the original's id for credit". Setting `based_on_recipe_id` inside the database from the version, never from the client, stops a user from crediting an arbitrary recipe. The save function is security definer, not security invoker as first drafted. A cross check found that an invoker function writes as the caller, which would force insert rights on both tables and let a client skip the caps, the line count, and the fingerprint through the table API. With no client insert or update, the function is the only write path, which is the same pattern spec 0064 uses for `recipe_submissions`. Reads stay security invoker so recipe visibility still comes from RLS. The engineer chose the stale guard over last write wins, unlike spec 0079's notes, because a version is a whole recipe and silently losing one is far costlier than losing a sentence.

Calls made without asking (small implementation details): the client supplies the version id on create so a retried save is idempotent (runner up: a server id plus a client request key); caps run under a per user advisory lock, as spec 0079 does (runner up: a counter table); the diff matches lines by ingredient before position, so one inserted line doesn't mark every later line (runner up: a pure positional diff, simpler but noisy); `updated_at` is set by the save function rather than a generic trigger, so dismissing the notice never makes an open editor stale (runner up: accept that staleness); the Saved row reuses the capped list call instead of a separate summary function, because the list is bounded at 100 (runner up: a `fetch_my_recipe_versions_summary` like spec 0079's); the version status is read through one narrow security definer helper, because `recipe_submissions` is admin only under RLS (runner up: an author select policy on `recipe_submissions`, rejected because it would expose screening columns to the table API); and the version list is not paginated, because the 100 cap bounds it.
