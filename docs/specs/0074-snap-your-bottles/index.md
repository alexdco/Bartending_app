# 0074. Snap your bottles

**Date**: 2026-11-30
**Status**: In Progress

## Summary

A signed in user photographs a shelf of bottles, and Claude Haiku reads the labels and proposes pantry entries. Nothing goes into the pantry until the user reviews the list and taps Add. One new Edge Function does the work. It reuses the shared AI quota (one slot per scan), never stores the photo, and needs no database migration. It ships on web and mobile from the pantry page.

## Requirements

**User stories**:
- As a signed in home bartender, I want to photograph my shelf so that I can fill my pantry without typing every bottle.
- As a user, I want to review and correct what the scan found so that my pantry only holds what I really own.
- As the operator, I want each scan to count against the AI quota so that the image call can't be abused.

**Acceptance criteria**:
- **AC-1**: A signed in user sees a "Scan your shelf" button beside the ingredient search on the web and mobile pantry pages. On mobile it offers the camera or the photo library. On web it opens a file picker that accepts images (`capture` hint so phones offer the camera). The chosen photo is shrunk on the device to a JPEG with its longest edge at most 1600px, then sent to `scan-shelf`.
- **AC-2**: An anonymous guest who taps the button sees a sign in prompt and no request is sent. If a request reaches `scan-shelf` anyway with an anonymous session, it returns 403 `{ reason: "sign_in_required" }` before reserving a slot. No session at all returns 401.
- **AC-3**: A successful scan shows a review list. Each matched row shows the catalog ingredient name in the user's locale and, underneath, the label text the model read. Rows the model was confident about start checked. Unsure rows start unchecked with a "Not sure" label.
- **AC-4**: A matched ingredient already in the user's pantry is listed with an "In your pantry" mark and cannot be selected.
- **AC-5**: A bottle that matched no catalog ingredient is listed as "Not in our catalog: <label text>" with a search box (the existing ingredient search, prefilled with the label text). Choosing a result turns the row into a checked match for that ingredient. Leaving it alone skips it.
- **AC-6**: Nothing is written to the pantry until the user taps "Add N to pantry". That tap adds every checked ingredient in one batch upsert, existing rows are left alone, and the pantry list refreshes. Closing the review adds nothing.
- **AC-7**: Each scan that reaches the model takes one slot from the same per user daily AI counter as drink ideas (10 a day for signed in users) and counts toward the global daily cap. Over the limit, the function returns 429 with `reason` and `resetsAt` without calling the model, and the client says when scanning is available again.
- **AC-8**: If the model call fails twice (one retry), the slot is released, the function returns 502, and the client shows a "Couldn't read the photo, try again" message.
- **AC-9**: A scan where the model answers but finds no bottles still uses the slot, and the client shows an empty state with photo tips (good light, labels facing the camera, one shelf at a time).
- **AC-10**: In mocktails only mode, matches that are not mocktail visible are left off the list, and the review shows "N bottles not shown in mocktails mode" when N > 0.
- **AC-11**: The photo is never stored. It is not written to Storage, a table, or logs, and Sentry events and breadcrumbs from `scan-shelf` carry no image data.
- **AC-12**: A request whose image is missing, not a JPEG, empty, or larger than 5 MB once decoded returns 400 before any slot is reserved.
- **AC-13**: The function only returns ingredient ids that exist in the catalog. A model pick that is not an exact catalog name becomes an unmatched row with the label text. Duplicate matches of the same ingredient merge into one row, which is confident if any duplicate was. Staples (Ice, Water) are never proposed. At most 30 rows come back.
- **AC-14**: Every new string exists in all nine locales (en, es, pt, fr, ru, hi, ja, ko, zh), and the analytics events in *Feature design* fire.
- **AC-15**: The review list is accessible. Each checkbox has a label naming the ingredient, the list works by keyboard on web, and status messages (loading, empty, error) are announced to screen readers.

## Decision

**Chosen option**: Option 2: One stateless Edge Function with the catalog in a cached prompt

A new `scan-shelf` Edge Function takes the shrunk photo in the request body, reserves one slot through the existing `reserve_ai_generation_slot`, and sends the photo plus the catalog ingredient names to Haiku with a forced tool. It checks every pick against the catalog and returns matches and unmatched labels. The client shows the review and adds the confirmed ids in one batch.

**Implementation skills**: `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`) · `react-native-best-practices` (`callstackincubator/agent-skills`, `.agents/skills/react-native-best-practices/`) · `nextjs-app-router-patterns` (`wshobson/agents`, `.agents/skills/nextjs-app-router-patterns/`) · `vitest` (`antfu/skills`, `.agents/skills/vitest/`) · `posthog-instrumentation` (`posthog/posthog-for-claude`, `.agents/skills/posthog-instrumentation/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch**:
No migration. The feature reads and writes existing tables only:
- `ingredients` (read): `id`, `name`, `is_staple`. Non staple rows form the prompt's catalog list (597 rows today, about 3k tokens).
- `ingredient_translations` (read): `name` for the request locale, for display, falling back to `ingredients.name`.
- `mocktail_visible_ingredients` view (read, mocktails mode only): ids allowed through.
- `pantry_items` (write, client side): `(user_id, ingredient_id)` upserts through the existing RLS insert policy, `ignoreDuplicates`.
- `ai_generation_quota`, `ai_generation_daily_total` (through `reserve_ai_generation_slot` and `release_ai_generation_slot` only, service role).

Nothing about the scan itself is stored.

**State transitions** (client review flow, not persisted):
`idle → picking → processing (shrink on device) → scanning (request in flight) → review | empty | limited (429) | error (400/502) → adding → done`. `processing` can also end in `process_failed` (HEIC decode, over 25 MB original, out of memory), with its own "Couldn't process this photo, try another" copy and no request sent. From `review`, cancel returns to `idle`. From `empty`, `limited`, `error`, or `process_failed`, retry returns to `picking`. `scanning` cannot be cancelled: the slot is already spent, so the UI shows progress and waits. The scan button is disabled until the pantry query has loaded and while `processing` or `scanning`. Add is disabled while `adding`.

**API surface**:
| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `functions/v1/scan-shelf` | POST | `image`: string, base64 JPEG (req) · `locale`: Locale (opt, default `en`) · `mocktailsOnly`: boolean (opt, default false) | `matches`: `{ ingredientId, name, seen, confident }[]` · `unmatched`: `{ seen }[]` · `hiddenCount`: number | user JWT, non anonymous | 400 bad image · 401 no session · 403 `sign_in_required` · 429 `{ reason, resetsAt }` · 502 model or quota failure |
| `scanShelf(client, { imageBase64, locale, mocktailsOnly })` in `packages/shared/src/shelfScan.ts` | function | as above | parsed `ShelfScanResult`, or a typed error with `limitReason`, `resetsAt` (same error shape as `generateDrinkIdea`) | session client | maps the statuses above |
| `addPantryItems(client, ingredientIds)` in `packages/shared/src/pantry.ts` | function | `readonly string[]` (1 to 30 ids) | void, or error | session client (RLS) | RLS denial, network |
| `buildShelfScanReview(result, pantryIds)` in `packages/shared/src/shelfScan.ts` | pure function | scan result · set of the user's pantry ingredient ids | review rows `{ kind, checked, ... }` where `kind` is `match`, `in_pantry`, or `unmatched` | n/a | n/a |

Model call inside `scan-shelf`: model from `SHELF_SCAN_MODEL` env, default `claude-haiku-5-5`. The system prompt and the alphabetically sorted catalog name list go first, with a `cache_control` breakpoint so the prefix is cached across calls. Then the image block (`base64`, `image/jpeg`). It uses a forced tool `report_bottles` with a strict schema: `bottles: { seen: string ≤ 80 chars, catalogName: string | null, confident: boolean }[]`, max 40 items. Settings: max_tokens 1024, 30 s timeout, one retry on a retryable error, thinking off. The prompt tells the model to treat any text in the photo as label content, never as instructions.

**Build details** (settled after the cross check):
- **Shared quota constants.** Move `ANON_DAILY_QUOTA` (5), `LINKED_DAILY_QUOTA` (10), `ANON_IP_DAILY_QUOTA` (20), `GLOBAL_DAILY_CAP` (2000), `ANON_GLOBAL_DAILY_CAP` (1600) and `startOfNextUtcDay()` from `generate-drink-idea` into `supabase/functions/_shared/ai-quota.ts`, and import them in both functions so the shared budget cannot drift. `scan-shelf` passes `p_ip_hash: null` and `p_ip_limit` 20 (the RPC requires it to be above 0). Its 429 body matches drink ideas: `{ error, reason, resetsAt, signInHelps: false }`. Only `user_limit` and `global_limit` can occur.
- **Request and image checks, in order, all before reserving:** `content-length` above 7.5 MB returns 400 before the body is read. Then parse the JSON, base64 decode inside try/catch (invalid returns 400), require the JPEG signature `FF D8 FF`, and require 1 byte to 5 MB decoded. The 5 MB is copied by hand from `COMMENT_PHOTO_MAX_BYTES` with a comment, because Deno can't import the shared package.
- **Catalog read:** `ingredients` `id, name, normalized_name` where `is_staple` is false, with an explicit `.limit(5000)` so the PostgREST default of 1000 can never truncate it. A read error returns 502 before reserving. Sort by `normalized_name` and build the prompt prefix only from that list and the fixed system text, so it is byte identical across requests. Locale and mocktails mode never appear before the cache breakpoint. Log `cache_read_input_tokens` (a number) as a Sentry breadcrumb to confirm caching works. Below the model's minimum cacheable size the breakpoint is silently ignored, which is acceptable.
- **Model output:** a response with no `report_bottles` tool block, or one that fails the schema, counts as a failed attempt. It retries once, then releases the slot and returns 502 (AC-8). The tool description defines `confident` as "you can read the label clearly and are sure which catalog ingredient it is".
- **Matching:** build a `Map<normalized_name, row>` (unique by the column's constraint) using the column's rule `lower(btrim(regexp_replace(name, '\s+', ' ', 'g')))`. Returned `name` is always the catalog's localized name, never the model's string. A miss from odd Unicode (curly quotes, non breaking space) becomes an unmatched row. `hiddenCount` counts after duplicates merge.
- **Display names:** after matching, one query `ingredient_translations.select("ingredient_id, name").in("ingredient_id", ids).eq("locale", locale)`, skipped for `en`, with fallback to `ingredients.name`. Locale changes display only. The prompt is always English.
- **Logging and Sentry:** never pass an error object, the request, or the body to Sentry or `console`. Log only `status`, `error.message`, and the stage, and set a `beforeSend` that deletes `event.request`. An Anthropic SDK error can carry the request body, which holds the image (AC-11).
- **Config:** keep `verify_jwt` at its default (true) and add no `config.toml` block. Both apps call it with `supabase.functions.invoke("scan-shelf", { body })`, and `scanShelf` parses non 2xx bodies the way `generateDrinkIdea` does.
- **Errors in shared:** `scanShelf` reuses `GenerateDrinkIdeaError` and `DrinkIdeaLimitReason` (no parallel type), adding a `bad_image` reason if one is missing.
- **Batch add:** `addPantryItems` does one `getSession`, then one array `upsert` of `{ user_id, ingredient_id }` with `onConflict: "user_id,ingredient_id"` and `ignoreDuplicates: true`. The owner only insert policy `pantry_items_insert` is enough, and `ignoreDuplicates` must stay because there is deliberately no update policy. On success, both apps invalidate the pantry query key prefix.
- **Client photo to base64:** web runs the existing `processPhoto` (HEIC via `heic2any`, canvas re-encode strips EXIF), then `FileReader.readAsDataURL` on the Blob and strips the `data:image/jpeg;base64,` prefix. The input reuses the comment picker's accepted types. Mobile uses `expo-image-manipulator` with `base64: true` in the same shrink step. Comment specific validator messages are not reused for copy.
- **Guest check:** both apps use `useSession().isLinked` (`apps/web/src/auth/use-session.ts`, `apps/mobile/src/auth/use-session.ts`). When not linked, the button opens the existing sign in route instead of the picker.
- **Review rows:** `buildShelfScanReview` orders matches (confident first), then "In your pantry", then unmatched. The selection is a set of ingredient ids. Mapping an unmatched row to an ingredient already in the pantry shows it as "In your pantry". Mapping to one already listed merges into that row and checks it. The search on an unmatched row uses the existing debounced `use-ingredient-search` prefilled with `seen`, and shows "No ingredient found, try a shorter name" when empty.
- **Mobile route:** the review is an expo-router screen (`apps/mobile/src/app/pantry-scan.tsx`) that runs the scan itself and holds the result in local state. No large params in the route. Web uses a dialog on the pantry page.

The match step lives in a pure module `supabase/functions/scan-shelf/match-bottles.ts`, unit tested with vitest like `screening-verdict.ts`. It normalizes names the same way as `ingredients.normalized_name`, matches exactly, merges duplicates, drops staples, applies the mocktail filter, and caps the result at 30.

**Value sourcing**:
| Action | Value produced / displayed | Source |
|---|---|---|
| scan | caller identity and anonymous flag | verified JWT via `auth.getUser()` (`is_anonymous`) |
| scan | quota slot, `resetsAt`, limit `reason` | `reserve_ai_generation_slot` with constants from `_shared/ai-quota.ts` (user 10, IP 20, global 2000, anonymous global 1600), `p_ip_hash` null; `resetsAt` from `startOfNextUtcDay()` in the same module |
| scan | catalog list in the prompt | `ingredients.name` where `is_staple` is false, read per request, sorted |
| scan | `ingredientId` per match | `ingredients.id` whose normalized name equals the normalized `catalogName` |
| scan | `name` per match (localized) | `ingredient_translations.name` for `locale`, else `ingredients.name` |
| scan | `seen` label text | model output, trimmed and capped at 80 chars, shown as plain text |
| scan | `confident` | model output; merged duplicates take true if any is true |
| scan | `hiddenCount` | count of matches dropped because the id is not in `mocktail_visible_ingredients` (only when `mocktailsOnly`) |
| scan | `locale`, `mocktailsOnly` | request body, from the client's current locale and age gate state (as drink ideas sends them) |
| review | "In your pantry" mark | the client's existing pantry query data (`usePantry`), passed to `buildShelfScanReview` as `pantryIds` |
| review | initial checked state | `confident` and not in the pantry |
| review | mapped ingredient for an unmatched row | user's pick from `searchIngredients(client, seen, 20, locale, { mocktailsOnly })` |
| add | ids to insert | checked review rows |
| analytics | counts | derived from the review rows at the moment of each event |

**Key invariants**:
- No pantry write without the user's explicit Add tap. The function never writes `pantry_items`.
- A slot is reserved only after auth, the anonymous check, and image validation pass. It is released only when the model call fails after the retry.
- Every returned `ingredientId` exists in `ingredients` and is not a staple.
- The image bytes live only in request memory. They are never logged, stored, or sent to Sentry.
- One scan uses exactly one slot.

**Security model**:
- Callers: signed in, non anonymous users only, resolved from their own JWT. The pantry write runs as the user under the existing `pantry_items` RLS (owner only).
- The quota RPCs stay service role only. The function uses the service role client just for reserve and release.
- Abuse: the shared daily counter plus the global cap bound the cost. Anonymous sessions are refused before any spend, which closes the cheap new session path from spec 0034.
- Prompt injection through label text: output is limited to catalog names (checked against the database) and 80 character strings rendered as plain text, so injected text can at worst produce a wrong suggestion the user must still confirm.
- Privacy: shelf photos may show people or homes. Not storing them keeps them out of the privacy policy's retained data. The policy should mention that a scan photo is sent to Anthropic for processing (Follow-up).

**Configuration required**:
- `SHELF_SCAN_MODEL` (optional): overrides the default `claude-haiku-5-5`.
- Reuses `ANTHROPIC_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SENTRY_DSN`. No new secret.
- Mobile: change the `expo-image-picker` `cameraPermission` text in `apps/mobile/app.json` to a general one (it currently names recipe comments). That needs a new native build through EAS.

**Analytics events** (snake_case, category prefix, builders in `packages/shared/src/analytics.ts`):
- `shelf_scan_completed`: `{ matched, unmatched, in_pantry, hidden }`
- `shelf_scan_items_added`: `{ added, mapped_from_unmatched }`
- `shelf_scan_failed`: `{ reason: "limit" | "error" | "bad_image" | "process_failed" }`

Timing: `completed` fires once when the review (or empty state) is shown, with counts taken from the review rows. `items_added` fires once after the upsert succeeds. `failed` fires once per error state shown. There is no event for closing without adding.

**New strings** (all nine locales, with plural forms per locale where a count appears): scan button label and its accessible name · sign in prompt · "Choose a photo" / "Take a photo" (mobile) · processing and scanning status · "Not sure" · "In your pantry" · "Not in our catalog: {label}" · unmatched search placeholder and its empty result · "{count} bottles not shown in mocktails mode" · empty state title and three tips · "Add {count} to pantry" · "{count} added to your pantry" · limit message with reset time · model error · bad image · process failed · checkbox accessible label "Add {ingredient}".

**Critical test scenarios**:
- Happy path: a signed in user scans a photo with three known bottles, one already in the pantry. Two rows start checked, one is marked "In your pantry", Add inserts two rows. Verifies **AC-1**, **AC-3**, **AC-4**, **AC-6**.
- Matching: model returns a non catalog name, a staple, and two picks of the same gin (one unsure). Result has one unmatched row, no staple, one confident gin row. Verifies **AC-13**.
- Mapping: an unmatched "Cynar" row is mapped through search and added. Verifies **AC-5**.
- Failure: the model times out twice. The slot is released, 502, error message shown, and the counter is unchanged. Verifies **AC-8**.
- Limit: the 11th scan of the day returns 429 with `resetsAt`, and the model is not called. Verifies **AC-7**.
- Bad image: a PNG or a 6 MB payload returns 400, and the counter is unchanged. Verifies **AC-12**.
- Auth: an anonymous session gets 403 `sign_in_required` and the counter is unchanged. The guest UI shows the sign in prompt. Verifies **AC-2**.
- Mocktails: with `mocktailsOnly`, a vodka match is dropped and `hiddenCount` is 1. Verifies **AC-10**.
- Empty: the model returns no bottles. The slot is used and the tips are shown. Verifies **AC-9**.
- Privacy: a check over the function code and a failure path confirms no image field reaches Sentry or `console`. Verifies **AC-11**.
- Bad model output: a response with no tool block is retried once, then the slot is released and the function returns 502. Verifies **AC-8**.
- Guards: a double tap on scan sends one request. A double tap on Add fires one `shelf_scan_items_added`. Verifies **AC-6**, **AC-7**, **AC-14**.
- Mapping into an owned ingredient: an unmatched row mapped to a pantry ingredient shows "In your pantry" and is not added. Verifies **AC-4**, **AC-5**.

## Build plan

Tracer Bullet: one thin web thread through the function, shared client, and pantry page first, then thicken web, then mobile.

1. **Thread.** Move the quota constants and `startOfNextUtcDay` into `_shared/ai-quota.ts` and point `generate-drink-idea` at them (no behavior change). Build `scan-shelf` with auth and anonymous refusal, image validation, reserve and release, the cached catalog prompt, the forced tool, retry, Sentry without image data, and the pure `match-bottles.ts` with tests. Add `shelfScan.ts` (`scanShelf`, the result parser, `buildShelfScanReview`) and `addPantryItems` in shared, with tests. On web, add the pantry page button, the file input with on device shrinking (reuse `apps/web/src/comments/process-photo.ts` and the 1600px constants), and a basic review dialog with checked matches and Add. Satisfies **AC-1** (web), **AC-2**, **AC-3**, **AC-6**, **AC-7**, **AC-8**, **AC-11**, **AC-12**, **AC-13**.
2. **Web thicken.** Add the "Not sure" label and unchecked state, the "In your pantry" rows, unmatched rows with prefilled search mapping, the mocktails note, the empty state with tips, the 429 copy with reset time, and the guest sign in prompt. Satisfies **AC-3**, **AC-4**, **AC-5**, **AC-9**, **AC-10**, **AC-2**.
3. **Mobile.** Add the pantry screen button, the camera or library choice via `expo-image-picker`, shrinking with the existing `apps/mobile/src/comments/process-photo.ts`, a review screen with every state from step 2, and the general camera permission text in `app.json`. Satisfies **AC-1** (mobile) to **AC-10** on mobile.
4. **Finish.** Add the analytics builders and events on both apps, strings in all nine locales, accessibility (labels, keyboard, live region), and an integration check against the deployed function (auth refusal, bad image, quota counted). Add a `supabase/AGENTS.md` key files row for `scan-shelf`. Add a line to the privacy policy (spec 0012) in every locale: a shelf scan photo is sent to Anthropic for processing and not kept. Satisfies **AC-14**, **AC-15**, plus re-verifies **AC-2**, **AC-7**, **AC-12**.

## Consequences

**Positive**:
- No migration, no bucket, no cleanup job. The whole backend is one function.
- The quota, the release on failure, and the 429 shape match drink ideas, so the client error copy and the operator's mental model carry over.
- Catalog names in the prompt make brand to generic mapping (Tanqueray to Gin) reliable, and the server check means a bad pick can never reach the pantry.

**Negative / tradeoffs**:
- A scan spends one of the same 10 daily slots as drink ideas. A heavy scanner has fewer ideas left that day.
- The photo travels as base64 JSON (about 1.33 times its size, typically under 1.5 MB). That's fine at 1600px, but it can't grow to multi photo scans without a rethink.
- Each request reads the full catalog (597 rows) and sends about 3k prompt tokens. Prompt caching cuts the cost, but the cache only holds while scans keep coming.
- With no scan log, prompt quality can only be judged from aggregate analytics counts, not from real examples.
- Changing the mobile camera permission text forces a native build before mobile ships.
- Guests can't use the feature, which may hurt it as a sign up hook (the sign in prompt is the mitigation).

**Neutral**:
- Both AI functions now share one model: `scan-shelf` and `generate-drink-idea` take it from `CLAUDE_HAIKU_MODEL` (feature 90, 2026-12-20). `scan-shelf` keeps its `SHELF_SCAN_MODEL` override.
- The web and mobile photo shrink helpers live under `comments/` and gain a second caller.

## Follow-up

- [ ] If a third feature needs on device photo shrinking, move the `process-photo.ts` helpers out of `comments/` into a neutral `photos/` folder in each app.
- [x] Consider moving `generate-drink-idea` to Haiku 5.5 so both AI functions share a model. Done by feature 90 (v32 deployed 2026-12-20).
- [ ] After launch, review the `shelf_scan_completed` ratios. A high unmatched share means the catalog needs ingredients or the prompt needs tuning.
