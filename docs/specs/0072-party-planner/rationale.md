# 0072. Party planner: rationale

## Context

Hosts plan more than one drink for a crowd. The app already scales one recipe at a time (spec 0022, hardened by 0035 and 0054) and keeps a shopping list that records only which ingredients are on it, not how much (spec 0031). A host planning three drinks for twenty people has to batch each recipe separately, add up shared ingredients by hand, work out how many bottles that means, and then add each ingredient to the list with no quantity. Scope row 95 (N-03) asks for one combined batch sheet and one merged list rounded to bottles.

The forces that shaped the design:
- **Guests get the full experience.** The pantry and shopping list already work for anonymous sessions through owner scoped RLS, and that posture is a product promise.
- **Batch maths is hard won.** Rounding once from unrounded ml, counted lines, ranges, and method dilution each took a spec to get right. A second implementation would drift.
- **The data is coarse.** Ingredients carry only five categories (`spirit`, `liqueur`, `wine_beer`, `citrus`, `other`), so any bottle size rule can only be as precise as that.
- **Web and mobile both ship it**, sharing logic through `packages/shared` per `AGENTS.md`.
- **Mocktails only mode and the moderation of user submitted recipes** mean a recipe in a saved plan can later become hidden or unreadable.

## Options considered

### Option 1: Owner scoped tables, quantity columns, shared read time maths (chosen)

`party_plans` and `party_plan_drinks` store only the user's inputs. `partyPlan.ts` computes batches (through `computeBatch`), the merged list, and bottles at read time. A `send_party_list` RPC writes quantities into new nullable columns on `shopping_list_items`.

**Pros**: one batch engine; nothing derived goes stale; recipe fixes flow into saved plans; same RLS and hook patterns as pantry and shopping list; atomic send.
**Cons**: a migration on an existing table; up to 5 detail fetches per plan; the shopping list quantity is a snapshot until the next send.

### Option 2: Plans stored on the device only

Keep plans in local storage (web) and device storage (mobile), and send ingredients to the existing list with no schema change.

**Pros**: no migration, no RLS; fastest to build.
**Cons**: no cross device sync for signed in users, which breaks the app's sync promise; the list still can't hold quantities; two storage implementations.

### Option 3: One plan row with a jsonb drinks document and a stored computed sheet

A single `party_plans` row holding drinks and the last computed batch and merged list as jsonb.

**Pros**: one table; one read; the sheet is frozen and never shifts.
**Cons**: stored derived values go stale when recipes are fixed; the database can't enforce limits or the recipe foreign key inside jsonb; a cascade on recipe delete is impossible.

### Option 4: Merge in SQL

A Postgres function computes the merged list server side from the plan.

**Pros**: one round trip; the same numbers for every client.
**Cons**: duplicates `computeBatch`'s counted line, range, and rounding rules in SQL, two implementations that will drift; harder to unit test.

## Rationale

Option 1 is the only one that keeps a single batch engine (the hard won correctness in specs 0035 and 0054) while honoring the guest and sync promise. Storing only inputs and computing at read time means catalog fixes (reparses, freshness, spec 0056) reach saved plans automatically, and an unreadable or mocktail hidden recipe degrades to a card instead of a broken sheet. Option 2 fails the sync promise. Option 3 stores derived data that goes stale, and gives up database enforced limits. Option 4 forks the batch rules.

The shopping list change is the one real cost. Quantities had to live somewhere the list can show them, and nullable columns keep every existing row and code path unchanged. Storing the raw need in ml (plus its unit and bottle size), rather than a rounded count or a text note, keeps formatting per locale and lets a later per ingredient bottle size change the display without touching data. Replacing on re-send, rather than summing, makes the send idempotent, which matters because autosave invites users to tweak and send again.

Bottle rounding is limited to the three alcohol categories because the data can't tell soda from syrup. Rounding `other` to cartons would be confidently wrong for bitters and eggs. The engineer accepted that beer rounds to 750 ml in exchange for no new data entry.
