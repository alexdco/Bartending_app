# 0074. Snap your bottles: rationale

## Context

Filling a pantry today means typing each bottle into a typeahead search. A real home bar holds 15 to 40 bottles, so the first session is tedious, and drink ideas (spec 0006, 0007) are only as good as the pantry behind them. Scope feature 100 (N-08) asks for a shelf photo that proposes entries the user confirms.

Forces that shaped the design:
- **Cost and abuse.** Vision calls cost more than text calls, and spec 0034 hardened the AI quota against cheap anonymous sessions. Any new AI surface must sit inside those limits, not beside them.
- **Trust.** A misread bottle that lands silently in the pantry corrupts every later recommendation. The user must confirm.
- **Catalog fit.** Pantry rows are keyed by `ingredients.id`. Bottle labels show brands (Tanqueray, Cointreau), and the catalog holds generic names (Gin, Triple sec). Mapping from one to the other is the hard part.
- **Privacy.** A shelf photo can show a home, people, or documents. Keeping it creates storage, retention, and deletion duties.
- **Existing pieces.** The comment photo pipeline (spec 0062, 0067) already shrinks images on both apps and sends JPEGs to Haiku with a forced tool. `generate-drink-idea` already owns reserve, release, and the 429 shape.

The workspace is repo wide: one Edge Function, shared client code, and the web and mobile pantry screens. It's the same backend project for both apps.

## Options considered

### Option 1: Free text answers, matched on the server

Haiku lists what it sees as free text, and the server fuzzy matches each name against `ingredients.normalized_name` and trigram search.

**Pros**: a smaller prompt, and the catalog never enters the model context.
**Cons**: brand names and wording drift ("Tanqueray London Dry", "lime cordial") miss or mismatch often. Fuzzy thresholds need tuning and still produce confident wrong matches.

### Option 2: One stateless function, catalog names in a cached prompt (chosen)

Send the sorted catalog names as a cached prompt prefix. Haiku picks an exact catalog name or null for each bottle, plus the label text. The server checks each pick exactly. The photo goes in the request body and is never stored.

**Pros**: reliable brand to generic mapping, and the server check makes wrong ids impossible. No new tables, bucket, or jobs.
**Cons**: about 3k extra prompt tokens per call (cut by caching). The prompt grows with the catalog. A base64 body is larger than a binary upload.

### Option 3: Upload to a private bucket, function downloads

Mirror the comment photo path: the client uploads to a private bucket, then calls the function with the path, and a cron deletes old files.

**Pros**: a smaller request, the function can retry from storage, and photos can be kept briefly for debugging.
**Cons**: a bucket, RLS policies, an orphan cleanup job, and a retention story to write, all for a photo nobody needs after a few seconds.

### Option 4: Free text first, then a second AI pass to map

Two model calls: read the labels, then map them to the catalog with a text call.

**Pros**: the most accurate mapping, and each call stays focused.
**Cons**: double the latency and spend for one quota slot, plus two failure points.

## Rationale

Option 2 solves the catalog fit force directly. The model is good at "this Tanqueray bottle is Gin" when it can see the allowed answers, and the exact server check means a hallucinated name degrades to an unmatched row the user can fix, not a wrong pantry entry. That serves the trust force with the confirmation step on top. Option 1 moves the hard mapping into fuzzy matching, which is weakest exactly on brand names. Option 4 is more accurate in theory, but it doubles cost per slot against a quota built to bound spend.

Sending the image in the body (rather than Option 3's bucket) serves the privacy force at no build cost. A 1600px JPEG is small, and a photo that's never stored needs no retention policy, RLS, or cleanup cron. Reusing `reserve_ai_generation_slot` with one slot per scan keeps all AI spend under the single spec 0034 budget and its tested release on failure path. Refusing anonymous sessions closes the cheapest abuse route for the most expensive call.

Smaller calls made while writing:
- **Signed in limit reused (10 a day), no weight parameter.** A Haiku image call at 1600px is roughly 1.6k image tokens plus a cached 3k prefix, still a fraction of a cent. Weighting would change the shared RPC for little gain. The runner up was a 2 slot weight.
- **"In your pantry" computed on the client** from the pantry query already loaded on the page, not by the function. It saves a read and keeps the function independent of pantry state. The runner up was a function side join.
- **Exact normalized match only, no fuzzy fallback on the server.** The model already chose from the list, so a near miss is better shown as unmatched with a prefilled search than silently guessed. The runner up was a trigram fallback above a threshold.
- **Haiku 5.5 with an env override**, the same pattern as `screen-comment-photo`. It's the newest vision. The runner up was Haiku 4.5 to match drink ideas.
- **Cap of 30 returned rows (40 from the model).** One shelf rarely holds more, and the cap bounds the review list and output tokens.
