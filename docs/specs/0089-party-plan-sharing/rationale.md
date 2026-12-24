# 0089. Party plan sharing with a co host: rationale

## Context

Party plans (spec 0072) are private to their owner. A plan holds a guest count, up to five drinks, and per drink settings, and everything a host actually reads (the even split, each batch, the merged shopping list with bottle counts) is computed in the client at read time from the public `fetch_recipe_detail`. Hosting is often shared, though: one person plans and another shops or preps. Today the only way to hand over a plan is a screenshot or the printed sheet, and both go stale the moment the owner changes the guest count.

Named collections (spec 0073) already shipped a share link on web: a random 22 character token on the row, minted by a security definer function, with public reads only through functions that take an exact token and a `/{locale}/c/{token}` page that returns the same 404 for every failure. The scope row for this feature (127) asks to reuse that pattern for party plans, read only, viewable without an account.

Three forces shape the design. First, safety of a shipped table: `party_plans` grants `insert` and `update` on every column to `authenticated`, so adding a token column without narrowing those grants would let an owner write their own token, and narrowing them breaks the drinks touch trigger, which updates the parent as the invoker. Second, the age gate (spec 0063) is device state, not a stored preference, so a public page can only honor the viewer's own mode. Third, the maths must not fork: the batch engine has a history of correctness fixes (specs 0035, 0054), and a second implementation would drift.

Not deciding leaves the feature parked and pushes users to screenshots, which are stale on arrival and unreadable on a phone in a liquor store.

## Options considered

### Option 1: Share columns on `party_plans`, security definer reads, client maths

Add `share_token` and `shared_at` to `party_plans`, narrow the client grants to the five header columns, and expose one `fetch_shared_party_plan(p_token)` that returns the header and the drink rows. The public page computes batches and the merged list in the browser with the existing `partyPlan.ts` functions. It is a near line for line copy of spec 0073.

**Pros**:
- Proven pattern already shipped and reviewed in this repo; the token, the 404 rule, and the guest check copy across directly.
- One read function and no new table; nothing derived is stored.
- Batches stay identical to the owner's page because the same code produces them, and the viewer's unit and mocktails mode come for free.

**Cons**:
- Narrowing grants on a shipped table risks breaking plan editing if any write path or trigger was missed.
- One link per plan: the owner can't give two co hosts separate links and revoke one.
- The client makes one recipe detail call per drink on a public page.

### Option 2: A separate `party_plan_shares` table

One row per link (`plan_id`, `token`, optional label, `created_at`), so an owner can hand out several links and revoke each on its own. Reads go through the same kind of security definer function.

**Pros**:
- Per co host links and revocation.
- No grant change on `party_plans`, since the token never lives on the plan row.

**Cons**:
- A new table with its own RLS, limits, and cleanup, plus a list UI to manage links, for a need nobody has stated (a party usually has one co host).
- Diverges from the collections pattern, so two sharing models to maintain.

### Option 3: Publish a snapshot

When the owner shares, store the computed sheet (or a jsonb copy of the plan and its drinks) under the token, with an "update shared copy" action.

**Pros**:
- The co host sees exactly what the owner saw, in the owner's unit and mode, with no client maths.
- The public read is one row and needs no recipe detail calls.

**Cons**:
- Stores derived values, which go stale the moment the owner edits, unless the owner remembers to republish.
- A snapshot taken in the owner's mocktails mode can't respect the viewer's age gate.
- Recipe changes and moderation don't reach the snapshot.

### Option 4: One generic `share_links` table for every shareable thing

A polymorphic table (`kind`, `target_id`, `token`) used by collections and party plans, migrating collections onto it.

**Pros**:
- One sharing system for every future shareable thing.

**Cons**:
- Polymorphic foreign keys can't cascade, so deleted plans and collections would leave dead links behind without extra triggers.
- It rewrites shipped, not yet verified collection sharing for no user facing gain.

## Rationale

Option 1 wins because the hard parts are already solved in this repo. The token minting, the identical 404, the guest check that treats a missing claim as a guest, and the anon role server render with a client side owner check all shipped in spec 0073, and copying them keeps one sharing model to reason about. The engineer chose a live view over a snapshot, which rules out Option 3 on its own: a live link plus client maths means the co host always sees the current plan, and the viewer's age gate and unit choice work without any server knowledge of either.

Option 2 solves a problem nobody has. A party has one co host or a small group sharing one link, and reset already covers "the link reached the wrong person". Option 4 trades a real integrity property (cascading deletes) for an abstraction with two users, and it would reopen collection sharing mid verification.

The main risk in Option 1 is the grant narrowing. It is the right move anyway (the token must not be client writable), and the failure it can cause is loud and testable: the touch trigger is the one known invoker side write, it gets the same `security definer` fix collections used, and the build plan puts an explicit regression check on every plan edit path. Small decisions made while writing: a `readOnly` prop on the existing drink card and merged list (runner up: separate read only components, which would let the two views drift); extracting one share control per app shared with collections (runner up: copying it, which doubles the confirm and failure logic); drinks returned as a jsonb array inside one row (runner up: a second `fetch_shared_party_plan_drinks` function, an extra round trip for at most five rows); and `/p/` kept out of the offline cache so a revoked link can't outlive its revocation on a device.
