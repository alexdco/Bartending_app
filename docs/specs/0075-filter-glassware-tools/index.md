# 0075. Filter by glassware and tools

**Date**: 2026-12-01
**Status**: In Progress

## Summary

Users tick the bar tools (shaker, mixing glass, blender) and glass families (stemmed, tall, short, and so on) they own, in a new My gear section on Pantry. Search and pantry drink ideas then label drinks with "Needs a shaker" or a quiet "Best in a stemmed glass". A saved "Only drinks I can make with my gear" toggle hides drinks that need a missing tool, and AI drink ideas only suggest methods the user can do. The tool a drink needs comes from its existing `method` (shake, stir, blend), and its glass family comes from its already normalized glass name, so no recipe needs hand tagging. Until a user sets their gear, nothing changes for them.

## Requirements

**User stories**:
- As a home bartender without a shaker, I want shaken drinks marked or hidden, so I only pick drinks I can actually make.
- As a user, I want to say which glasses I own once, so I know when a drink is best served in a glass I don't have.
- As a user with a small kit, I want AI drink ideas that never ask for a blender I don't own.
- As a user who never sets gear, I want the app to behave exactly as it does today.

**Acceptance criteria**:

- **AC-1**: Glass names are normalized everywhere. A one time SQL `update` in the migration (run before anything that reads glass families) sets each non catalog row's glass to the value `canonicalGlass` produces for it. Spec 0036's backfill covered catalog rows only, so today that is just *Hairy Naval* (`47a0473c-07a7-451d-924a-926202045a17`), from `Highball Glass` to `Highball glass`. `/develop` first runs `select distinct glass from recipes where source <> 'catalog'`, then adds an `update` for every value `canonicalGlass` would change. Unknown values are left as they are (lenient). Each of the four write paths, the catalog import (`overrides.ts`), the custom recipes import (`importCustomRecipes.ts`), the admin create and edit save (`adminRecipes.ts`), and submission approval (`submissions/api.ts`), calls `canonicalGlass`, and each has a unit test proving it (add any that is missing). There's no database side normalizer. A verify query (`select glass, count(*) … group by 1` showing no values that differ only by case) is a check, not a gate, since the family lookup ignores case anyway.
- **AC-2**: Every recipe's glass family is computed at read time by `public.glass_family_of(glass)`, an immutable SQL function on the lowercased, trimmed name. The seven families are `stemmed`, `tall`, `short`, `shot`, `wine`, `mug`, and `beer`, mapped exactly as the *Glass family map* below. Jar, mason jar, pitcher, punch bowl, a missing glass, and any unknown glass have a null family and never get a glass note.
- **AC-3**: Every recipe's required tool is computed at read time by `public.required_tool_of(method)`: `shake` gives `shaker`, `stir` gives `mixing_glass`, `blend` gives `blender`, and `build`, `layer`, or a null method give null (no tool needed). A user owns the tool for a recipe when the required tool is null, or their `tools` is null, or `tools` contains it. `mixing_glass` is also satisfied by owning `shaker`.
- **AC-4**: Pantry on web and mobile has a My gear section below the bottles. It has three tool checkboxes (shaker, mixing glass, blender), seven glass family checkboxes (each with a short example line, for example "Stemmed: cocktail, coupe, martini"), and an "I have none of these" checkbox per group. Checking "none" clears the group to `{}` and shows "none" checked with every item unchecked. Ticking any item unchecks "none". The section also has the "Only drinks I can make with my gear" switch, which is disabled with the hint "Set your tools first" while `tools` is null. A group nobody has touched shows "Not set: we assume you have everything." Signed in users and anonymous guests can both save gear, the same as the pantry.
- **AC-5**: Tools and glass families are set independently. A null group means "owns everything", and an empty group means "owns none". Ticking a box in a null group starts that group with just that item, and clearing the last item leaves it empty (not null). A user with no `user_gear` row, or with both groups null, sees search and pantry drink ideas exactly as today: no labels, nothing hidden. With `use_gear` false (the default), both changed database functions return the same rows as before, with the new columns null (`hidden_by_gear` 0). Tests compare default calls against fixtures captured from the live functions before the migration, as spec 0063 did.
- **AC-6**: On the search page (web and mobile), a result card whose recipe needs a tool the user doesn't own shows a chip, "Needs a shaker", "Needs a mixing glass", or "Needs a blender". A card whose glass family the user doesn't own shows a quieter muted line, "Best in a stemmed glass" (by family). This includes `glass_families = {}`, where every recipe with a family gets the note. A card can show both. The chip is text, not only color.
- **AC-7**: With `only_my_gear` on and `tools` not null, search and pantry drink ideas leave out every recipe the user lacks the tool for. The filter runs in Postgres before `limit`/`offset`, in every `sort_order` branch, beside the existing `mocktails_only` filter, so a page of 20 holds up to 20 makeable recipes. Neither function returns a total, and "has more" stays derived from a full page, as today. A missing glass family never hides a recipe.
- **AC-8**: Search and pantry drink ideas show an "Only drinks I can make with my gear" filter chip once `tools` is not null (with tools null it would hide nothing, so it's not shown). The chip, the switch in My gear, and the empty state's "Show all drinks" button read and write the one stored `only_my_gear`, so the setting follows the user across screens, web, and mobile.
- **AC-9**: Pantry drink ideas (the "what can I make" list from `match_recipes_to_pantry`) show the same tool chip and glass note as search (AC-6), on web and mobile.
- **AC-10**: AI drink ideas respect tools. When the user's `tools` is not null, `generate-drink-idea` lists the user's tools and the allowed methods in the prompt: always `build` and `layer`; `shake` with a shaker; `stir` with a shaker or mixing glass (the prompt says "a shaker also works for stirring"); `blend` with a blender. The model's structured output gains a required `method` field (one of `shake`, `stir`, `build`, `blend`, `layer`). An idea whose method needs a tool the user doesn't own, or whose `method` is missing or invalid, fails the check with reason `tool_mismatch`. It goes through the existing single automatic retry, and the retry prompt adds one hint sentence naming the allowed methods (like the name mismatch retry hint). If the retry fails too, the quota slots are given back (spec 0034 AC-4b). When `glass_families` is not null, the prompt also asks the model to serve the drink in one of the owned families. That glass hint is never checked and never shown. When both groups are null, the prompt is unchanged. The `method` field is not returned to clients.
- **AC-11**: The functions return `hidden_by_gear` (the number of rows the gear filter removed for this query, counted before paging, the same value on every row, 0 when the filter is off). When page 1 comes back empty and `hidden_by_gear > 0`, the list shows "No drinks match your gear" (`gear.emptyTitle`) and a "Show all drinks" button (`gear.showAll`), in place of the existing no results copy. The button turns `only_my_gear` off and the list refetches. An empty page 1 with `hidden_by_gear = 0` shows the existing no results copy. An empty later page just ends the list, as today.
- **AC-12**: Web search still renders its first page on the server, unchanged (no gear, no labels). The first client render shows that server list. Once the gear query loads and either group is not null, the client fetches with `use_gear` on under the new key and replaces the list. A brief swap after hydration, and one extra fetch for users with gear set, are accepted. With gear unset, no refetch happens and the server list stays. On mobile (no server render), search and drink ideas wait for the gear query before their first fetch. This added latency is accepted.
- **AC-13**: Search and drink ideas query keys include `gearKey`. It is `"off"` while the gear query is loading, when there is no row, or when both groups are null, and it is the row's `updated_at` otherwise. Server initial data seeds only the `"off"` key. Saving gear (any field) invalidates the search, pantry drink ideas, and gear queries, so no list keeps stale labels or filtering.
- **AC-14**: `user_gear` has owner only row level security (select, insert, update, delete only where `user_id = auth.uid()`). No user can read or change another user's gear. The database functions read only the caller's row. With no session (the server render, or a null `auth.uid()`), `use_gear` treats the gear as unset and raises no error. Gear follows the `user_id` exactly as the pantry does: it stays when a guest becomes an account through the same user, and it isn't merged into a different existing account on sign in (there's no pantry merge either).
- **AC-15**: Gear works in mocktails only mode (spec 0063), since gear holds nothing alcoholic. Both filters apply together: a mocktails only visitor with `only_my_gear` on sees only mocktail safe recipes they have the tool for.
- **AC-16**: PostHog records `gear_updated` (properties: `tools_count`, `glass_families_count`, each null when that group is unset) once per successful gear save (after the debounce in AC-18, not per tick), and `only_my_gear_toggled` (`enabled`, `surface`: `search` | `drink_ideas` | `my_gear` | `empty_state`). Both follow the existing consent rules, so neither fires in mocktails only mode or before consent.
- **AC-17**: Every new message key exists in all nine locale files on both apps (tool names, the seven family names and example lines, chips, notes, toggle, empty state, the unset hint, the disabled switch hint). The checkboxes and switch have accessible labels, the groups are labelled sections, and the existing automated accessibility checks (spec 0058) pass on Pantry and search.
- **AC-18**: A gear change updates the UI optimistically at once. Checkbox ticks are debounced (600 ms) into one upsert of the latest optimistic state, and saves are serialized (one in flight at a time, last write wins). If a save fails, the UI rolls back to the last state the server confirmed, never an older one, and the existing error message pattern shows. The `only_my_gear` toggle saves immediately (no debounce), through the same serialized queue. The UI is never left showing a toggle or checkbox state that wasn't stored.

**Out of scope**: the recipe page, homepage sections, recommendations, popular, favorites, collections, party planner, the homepage hero search, the admin recipe list, the submissions duplicate check (which calls `search_recipes` with 7 positional arguments and keeps working, since `use_gear` defaults to false), and Bartender Mode bar recipes. None of them read gear. A strainer, muddler, or bar spoon as an ownable tool is out of scope too.

## Decision

**Chosen option**: Option 1: Read time requirement functions over `recipes`, one `user_gear` row per user, and an opt in `use_gear` flag on the two list functions, which read the caller's gear themselves.

The tool and glass family each recipe needs are worked out by two immutable Postgres functions, called at query time, from data the catalog already has (`method`, `glass`). Nothing is stored, so nothing goes stale. The user's gear lives in one row with nullable arrays, and filtering and labelling happen in SQL, so paging stays correct.

**Implementation skills**: `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`) · `nextjs-app-router-patterns` (`wshobson/agents`, `.agents/skills/nextjs-app-router-patterns/`) · `react-native-best-practices` (`callstackincubator/agent-skills`, `.agents/skills/react-native-best-practices/`) · `vitest` (`antfu/skills`, `.agents/skills/vitest/`) · `posthog-instrumentation` (`posthog/posthog-for-claude`, `.agents/skills/posthog-instrumentation/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch**:

`recipes` (existing): no schema change apart from the AC-1 glass backfill. Two new functions, both `language sql immutable`, `set search_path = ''`, granted to `anon, authenticated, service_role`:

| Function | Returns | Rule |
|---|---|---|
| `public.glass_family_of(glass text)` | text, null | a `case` on `lower(trim(glass))`, returning one of the 7 family keys or null |
| `public.required_tool_of(method text)` | text, null | `case method when 'shake' then 'shaker' when 'stir' then 'mixing_glass' when 'blend' then 'blender' else null end` |

They're called at read time inside the two list functions (no stored or generated column). This avoids stale stored values when a mapping changes, and keeps `recipes%rowtype` uses in existing functions untouched.

`user_gear` (new):

| Column | Type | Notes |
|---|---|---|
| `user_id` | uuid, PK | FK `auth.users (id)` on delete cascade (idle guest cleanup removes it) |
| `tools` | text[], null | null = not set (owns all) · `{}` = owns none · check: `tools <@ array['shaker','mixing_glass','blender']` |
| `glass_families` | text[], null | same null vs empty rule · check: `<@ array['stemmed','tall','short','shot','wine','mug','beer']` |
| `only_my_gear` | boolean, not null, default false | the hide toggle |
| `updated_at` | timestamptz, not null, default now() | set on every write (trigger or explicit in the upsert) |

Relationships: `auth.users` 1:0..1 `user_gear`. No FK between `user_gear` and `recipes`; matching happens inside the functions. No new indexes: the catalog is about 600 rows and `user_gear` is read by primary key.

**Glass family map** (canonical `GLASS_MAP` names, matched case insensitively):

| Family | Glasses |
|---|---|
| `stemmed` | Cocktail glass, Coupe, Martini glass, Nick and Nora glass, Margarita glass, Margarita/Coupette glass, Whiskey sour glass |
| `tall` | Highball glass, Collins glass, Hurricane glass |
| `short` | Rocks glass, Old-fashioned glass |
| `shot` | Shot glass, Double shot glass, Cordial glass, Pousse cafe glass |
| `wine` | Wine glass, White wine glass, Champagne flute, Balloon glass, Brandy snifter |
| `mug` | Coffee mug, Irish coffee cup, Copper mug, Tiki mug, Beer mug |
| `beer` | Pint glass, Pilsner glass, Beer glass |
| null | Jar, Mason jar, Pitcher, Punch bowl, no glass, any unknown glass |

A TS mirror, `GLASS_FAMILIES` and `GLASS_FAMILY_BY_GLASS` in `packages/shared/src/gear.ts`, drives UI labels. A vitest test asserts every `GLASS_MAP` value (plus `Tiki mug`) has an entry (a family or an explicit null), so a new glass added to the map without a family fails CI. The SQL function lists the same names. `/develop` adds a test that checks the two stay in step (for example, a fixture of the SQL `case` keys parsed from the migration, or a live query in the integration suite).

**State transitions** (per gear group, `tools` and `glass_families` independently):
`null` (not set) → tick an item → `{item}` · `{…}` → untick the last item → `{}` (owns none) · `null` → "I have none of these" → `{}` · `{…}` or `{}` → "I have none of these" → `{}`. There's no in app path back to `null` (a deliberate choice; once set, a group stays set). `only_my_gear`: `false` ⇄ `true` from any of the three controls.

**API surface**:

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `user_gear` table (PostgREST) via shared `fetchUserGear(client)` | select | none (RLS scopes to caller) | `UserGear { tools, glassFamilies, onlyMyGear, updatedAt }`; defaults `{null, null, false, null}` when no row | session (anon or signed in) | network error → explicit error result |
| `user_gear` via shared `saveUserGear(client, patch)` | upsert on `user_id` | `Partial<{ tools, glassFamilies, onlyMyGear }>` | the saved `UserGear` | session | check violation (unknown key) → error result; network → error result (AC-18) |
| `rpc search_recipes` | POST | existing params + `use_gear boolean default false` (8th, last) | existing columns + `missing_tool text`, `missing_glass_family text`, `hidden_by_gear integer` | anon / authenticated | unchanged; null uid with `use_gear` → treated as unset, no error |
| `rpc match_recipes_to_pantry` | POST | existing params + `use_gear boolean default false` (last) | existing columns + `missing_tool text`, `missing_glass_family text`, `hidden_by_gear integer` | anon / authenticated | unchanged |
| `generate-drink-idea` Edge Function | POST | unchanged request | unchanged response | unchanged | new internal failure reason `tool_mismatch` (retried once with a hint, then the existing failure response) |

Both functions change their return type, so each is dropped and created again with its grants, staying `security invoker`, `stable`, `set search_path = ''`. Drop the exact current signatures: `public.search_recipes(text, text, integer, integer, text, text, boolean)` (last defined in `20261119140000_mocktails_only_search_detail.sql`) and `public.match_recipes_to_pantry(real, integer, integer, text, boolean)` (last defined in `20261119150000_mocktails_only_lists.sql`). Start each new body from that latest definition. Inside, when `use_gear` is true, they read `user_gear` where `user_id = auth.uid()` (no row, or a null uid, counts as unset). `missing_tool` is `required_tool_of(r.method)` when the user lacks it per AC-3, else null. `missing_glass_family` is `glass_family_of(r.glass)` when `glass_families` is not null and doesn't contain it, else null. When `only_my_gear` is true and `tools` is not null, rows with a non null `missing_tool` are excluded in the same pre paging position as the `mocktails_only` filter (in `match_recipes_to_pantry`, before the `order by missing_ratio, name, id … limit/offset`; in `search_recipes`, in every `sort_order` branch). `hidden_by_gear` is the count of rows that filter removed from the full unpaged result (a window or a CTE count), 0 when the filter is off. Shared wrappers `searchRecipes` and `fetchDrinkIdeaMatches` gain `useGear?: boolean` (omitted from the RPC args when false, as `mocktailsOnly` is) and map the new fields to `missingTool`, `missingGlassFamily`, and `hiddenByGear`.

Callers: web `recipes/use-recipe-search.ts`, mobile `recipes/use-recipe-search.ts`, web and mobile `drink-ideas/use-drink-ideas.ts` pass `useGear: true` when the gear query has loaded and either group is not null. The web search `page.tsx` server render, `homepage/hero.tsx`, and `admin/admin-recipe-list.tsx` never pass it.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Search / drink ideas card | "Needs a …" chip | `missing_tool` from the function (`required_tool_of(recipes.method)` and `user_gear.tools`), label from locale key `gear.tool.<key>` |
| Search / drink ideas card | "Best in a … glass" note | `missing_glass_family` (`glass_family_of(recipes.glass)` and `user_gear.glass_families`), label `gear.family.<key>` |
| Search / drink ideas list | which rows are hidden | `user_gear.only_my_gear` and `user_gear.tools`, read in SQL for `auth.uid()` |
| Gear empty state | shown or not | `hidden_by_gear` from the function (> 0) and an empty page 1 |
| Search / drink ideas | whether to pass `use_gear` | client gear query: either group not null |
| Filter chip | visible or not, on or off | client gear query: `tools !== null`; `onlyMyGear` |
| Query keys | cache identity | `gearKey` (`"off"` or `updatedAt`, AC-13) plus existing key parts (locale, mocktails mode, sort, query) |
| My gear switch | enabled or disabled | client gear query: `tools !== null` |
| My gear section | checkbox states, unset hint | `user_gear.tools`, `user_gear.glass_families` (null → hint shown) |
| My gear section | family example line | locale key `gear.familyExamples.<key>`, written from the *Glass family map* |
| AI drink idea | owned tools and allowed methods in the prompt | `user_gear.tools` read by the function with the caller's client; methods derived by the AC-3 rule |
| AI drink idea | owned glass hint | `user_gear.glass_families` |
| AI drink idea check | the idea's method | new required `method` enum field in the structured output (missing or invalid → `tool_mismatch`) |
| AI retry hint | allowed methods sentence | derived from `user_gear.tools` by the AC-10 rule |
| `gear_updated` event | `tools_count`, `glass_families_count` | array length of the saved values (null when the group is null) |
| `only_my_gear_toggled` event | `surface` | the control that fired it |

**Key invariants**:
- A recipe's glass family and required tool are always derived at read time from `glass` and `method` by the two immutable functions. They're never stored.
- A null gear group never labels or hides anything, and `use_gear` false never labels or hides anything.
- Glass never hides a recipe. Only `missing_tool` with `only_my_gear` on hides.
- Owning `shaker` always satisfies `mixing_glass`.
- `user_gear.tools` and `glass_families` hold only known keys (check constraints).
- The AI check rejects an idea only on a tool the user lacks, never on glass.

**Security model**: `user_gear` holds non sensitive preferences, owned by one user (anonymous guests included). RLS enabled. Four owner only policies using `(select auth.uid()) = user_id`. Grants to `authenticated` only (anonymous Supabase sessions use the `authenticated` role); no `anon` grant. The list functions stay `security invoker`, so RLS confines their `user_gear` read to the caller. The Edge Function reads gear with the user's own client, never the service role. No compliance scope.

**Configuration required**: none. No new environment variables or secrets.

**Critical test scenarios**:
- Happy path: a user with `tools = {shaker}`, `only_my_gear` off, searches "margarita" → shaken drinks have no chip, blended ones show "Needs a blender"; toggle on → blended drinks disappear and the page still holds 20 rows, verifies **AC-6**, **AC-7**, **AC-8**
- Unset: a user with no `user_gear` row → results and outputs match the pre migration fixtures, verifies **AC-5**
- Substitute: `tools = {shaker}` → stirred drinks show no chip and shaken drinks show no chip; `tools = {mixing_glass}` → stirred drinks show no chip and shaken drinks still show "Needs a shaker", verifies **AC-3**
- Save race: tick three boxes within 600 ms with the second save forced to fail → one upsert of the final state is sent, and a failure rolls back only to the last confirmed state, verifies **AC-18**
- Glass is soft: `glass_families = {short}`, toggle on → a coupe drink shows "Best in a stemmed glass" and is still listed, verifies **AC-6**, **AC-7**
- Glass map: `glass_family_of('HIGHBALL GLASS ')` = `tall`, `glass_family_of('Punch bowl')` and `glass_family_of('Mystery vessel')` are null; every `GLASS_MAP` value has a TS mirror entry, verifies **AC-1**, **AC-2**
- AI failure: `tools = {}` and the model returns `method: shake` twice (or omits `method`) → `tool_mismatch` twice, the retry prompt carries the allowed methods hint, slots returned, existing failure response; `tools = null` → prompt identical to before, verifies **AC-10**
- Empty state: `tools = {}`, toggle on, a query that matches only shaken drinks → `hidden_by_gear > 0`, "No drinks match your gear", tapping "Show all drinks" turns the toggle off and shows them; a query matching nothing at all → the existing no results copy, verifies **AC-11**
- Auth: user B selects or updates user A's `user_gear` → zero rows / RLS denial; `search_recipes(use_gear => true)` as user B never reflects A's gear, verifies **AC-14**
- Save failure: a forced network error on save → the checkbox reverts and the error message shows, verifies **AC-18**
- Mocktails: mocktails mode plus `only_my_gear` → only mocktail safe and makeable recipes, verifies **AC-15**

## Build plan

Tracer Bullet: the first slice threads one tool label from the database to the web search card. Later slices thicken it with the toggle, drink ideas, glass families, AI, mobile, and the finish.

1. **Thread (web, tools only)**: one migration with, in order, the AC-1 glass backfill `update`, `glass_family_of` and `required_tool_of`, the `user_gear` table with RLS and check constraints, and `search_recipes` (drop the exact signature) with `use_gear`, the gear filter in every sort branch, and the three new columns (capture the default call fixtures first). Regenerate `database.types.ts`. Add `packages/shared/src/gear.ts` (types, `GLASS_FAMILIES`, `GLASS_FAMILY_BY_GLASS`, the AC-3 ownership rule as a pure function, `fetchUserGear`, `saveUserGear`) with vitest, plus `useGear` on `searchRecipes`. Add a minimal web My gear section (three tool checkboxes) on Pantry and the tool chip on web search cards. Add or confirm the `canonicalGlass` unit test on each of the four write paths. Satisfies **AC-1**, **AC-2**, **AC-3**, **AC-5**, **AC-6** (tool chip, web), **AC-14**
2. **Toggle and filtering (web search)**: `only_my_gear` filtering, the filter chip and the My gear switch (disabled while tools are unset), the gear empty state driven by `hidden_by_gear`, `gearKey` query keys and invalidation on save, the refetch and swap after hydration, and the debounced, serialized optimistic save with rollback to the last confirmed state. Satisfies **AC-7**, **AC-8**, **AC-11**, **AC-12**, **AC-13**, **AC-18**
3. **Pantry drink ideas (web)**: `match_recipes_to_pantry` (drop the exact signature, fixtures first) gains `use_gear`, the gear filter beside the `mocktails_only` filter before `order by … limit/offset`, and the three columns, plus `useGear` on `fetchDrinkIdeaMatches`. Then add the chip, note, filter chip, and empty state on the web drink ideas list. Satisfies **AC-7**, **AC-8**, **AC-9**, **AC-11**
4. **Glass families (web)**: the seven family checkboxes with example lines, the "I have none of these" checkbox for both groups, the unset hint, and the glass note on search and drink ideas cards. Satisfies **AC-4**, **AC-5**, **AC-6**
5. **AI drink ideas**: in `generate-drink-idea`, read `user_gear` with the existing caller JWT client, add the tool and glass prompt lines and the `tool_mismatch` retry hint, add the required `method` enum to the output schema, and add the `tool_mismatch` check in `idea-checks.ts` with tests (owned, substitute, unset, none, missing method). Satisfies **AC-10**
6. **Mobile**: the My gear section on the Pantry screen, plus chips, notes, filter chip, and empty state on mobile search and drink ideas, using the same shared hooks logic and query key rules. Satisfies **AC-4** to **AC-9**, **AC-11**, **AC-13**, **AC-18** (mobile)
7. **Finish**: PostHog events, every key in all nine locales on both apps, accessible labels and grouping, the spec 0058 checks, and a mocktails mode check with the toggle on. Satisfies **AC-15**, **AC-16**, **AC-17**

## Consequences

**Positive**:
- Every recipe with a known method gets a gear requirement with no hand tagging and no AI pass. New or edited recipes get it automatically, and a mapping change takes effect on the next query (nothing stored to backfill).
- Paging and counts stay correct because filtering is in SQL, matching the mocktails only pattern the team already knows.
- Default calls are unchanged, so the hero search, admin list, and every unlisted surface carry no risk.

**Negative / tradeoffs**:
- The 42 recipes with no method, and any build or layer drink that secretly needs a shaker, are never labelled. A user can still hit a recipe that needs gear they lack.
- Changing the glass family map, or the method to tool rule, needs a migration that replaces the function, plus the TS mirror update.
- The glass to family map exists twice (SQL and TS), held together only by a test.
- Web search with gear set does a visible swap after hydration and one extra fetch. Mobile search waits on the gear query before its first fetch (accepted, AC-12).
- `hidden_by_gear` adds a full result count to each gear filtered query. This is cheap at catalog size but grows with it.
- A guest who signs into a different existing account loses their guest gear, the same as their guest pantry.
- Two more optional params on functions that already carry `mocktails_only` and `sort_order` make their test matrix larger.

**Neutral**:
- Migrations are run by the engineer in the Supabase dashboard SQL editor, per project practice. The backfill and the function redefinitions go in one migration file for slice 1, with later function changes in their own files.
- The AI output schema gains `method`. It is used only for the check and not returned to clients.

## Follow-up

- [ ] Consider running the existing method classifier on the 42 recipes with a null method, so more drinks get a tool requirement (deliberately not part of this feature).
- [ ] If the recipe page later wants "Needs a shaker, you don't have one", it can call the same `required_tool_of` and `glass_family_of` functions. It was left out of scope on 2026-12-01.
- [ ] A strainer or muddler as an ownable tool would need classification of the `straining` column (mostly empty) and the instructions. Revisit if users ask.
