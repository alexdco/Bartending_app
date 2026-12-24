# 0094. Strainer and muddler as gear

**Date**: 2026-12-14
**Status**: In Progress

## Summary

Users can now tick a strainer and a muddler in My gear, next to the shaker, mixing glass, and blender. Unlike those three, a recipe's method can't tell us whether it needs either one (a shaken Caipirinha is dumped, not strained, and many built drinks are muddled). So the existing method classifier also decides, per recipe, whether it needs a strainer or a muddler. It stores the answer in a new `recipes.extra_tools` column, which admins can override in the recipe form. Search and drink ideas then label ("Needs a strainer") and, with "Only drinks I can make with my gear" on, hide drinks that need a tool the user lacks, exactly like the shaker today. AI drink ideas respect both tools too.

## Requirements

**User stories**:
- As a home bartender with a Boston shaker and no strainer, I want drinks that must be strained marked or hidden, so I only pick drinks I can make.
- As a user without a muddler, I want mojitos and caipirinhas flagged, so I'm not halfway through a drink before I find out.
- As an admin, I want to correct a wrong strainer or muddler call, and to set it on recipes I add or approve, so the labels stay right.
- As a user who never sets gear, I want the app to behave exactly as it does today.

**Acceptance criteria**:

- **AC-1**: `recipes` gains `extra_tools text[]` (null means not classified yet, `{}` means the drink needs neither) and `extra_tools_source text`. Database checks enforce three rules. First, `extra_tools <@ array['strainer','muddler']`. Second, `extra_tools_source in ('classifier','admin')`. Third, a pairing rule: `extra_tools_source` is null exactly when `extra_tools` is null. No default: every existing row starts null/null.
- **AC-2**: The method classifier (`methodAndAliasClassification.ts`) returns two more required booleans per item, `needs_strainer` and `needs_muddler`, in the same call as method, straining, and aliases. The prompt defines them like this. A strainer is needed when the drink is strained out of a shaker or mixing glass, including a fine or double strain (one `strainer` key covers a fine mesh one). It isn't needed when the drink is dumped, poured unstrained, served with the shaking ice, built, blended, or layered. A muddler is needed when the steps muddle, crush, or mash fruit, herbs, sugar, or spice. It isn't needed for clapping or slapping herbs, gently pressing a garnish, or stirring sugar until it dissolves. The booleans become `extra_tools` in the fixed order `strainer`, `muddler` (`{}` when both are false), written with source `classifier`. On a normal hash gated run, `--all`, and `--null-only`, `extra_tools` is written alongside the method. A normal run also selects every live recipe whose `extra_tools` is null, whatever its hash, so rows that arrive later through the catalog or custom imports get classified on the next run. Those rows still get a full classification and write, as a changed hash does. The select also reads `extra_tools_source`. A pure `extraToolsColumnsUpdate(currentSource, needsStrainer, needsMuddler)`, beside `methodColumnsUpdate`, builds the columns. It returns `{}` for an `admin` source. The extra tools are written by a second update per item, separate from the method, straining, and hash update, filtered by `id` and `.or("extra_tools_source.is.null,extra_tools_source.eq.classifier")`. So an admin save that lands mid run is not overwritten, and the guard never blocks the method write. The two updates aren't atomic, which is harmless since the column sets are independent. An item whose `needs_strainer` or `needs_muddler` is missing or not a boolean gets no extra tools write (its method write proceeds as today). A failed batch writes nothing, as today. Saving edited instructions doesn't reclassify on save; the next run picks the change up through the hash. The classifier tests include a small gold set of mapping fixtures: a Caipirinha that is dumped (`{muddler}`), a Mojito (`{muddler}`), a Whiskey Sour (`{strainer}`), and a Highball (`{}`).
- **AC-3**: `pnpm classify-method-and-aliases --extra-tools-only` classifies every live recipe (`deleted_at is null`) whose `extra_tools` is null, whatever its hash. It writes only `extra_tools` and `extra_tools_source = 'classifier'`, and leaves `method`, `method_source`, `straining`, aliases, and `method_source_name_hash` untouched. Combining it with `--all` or `--null-only` stops with an error before any call. When it finishes it queries again and prints how many recipes need a strainer, how many need a muddler, how many need neither, and the names still null. Rerunning it retries exactly those. After the build it runs once against the live project, rerun until `select count(*) from recipes where deleted_at is null and extra_tools is null` returns 0.
- **AC-4**: The admin recipe form (`admin-recipe-form.tsx`, used for create, edit, and submission approval) shows two checkboxes next to Method, "Needs a strainer" and "Needs a muddler", with a hint that the classifier never changes an admin pick. `_upsert_recipe_core` gains `p_set_extra_tools boolean default false` and `p_extra_tools text[]`. When `p_set_extra_tools` is true, `p_extra_tools` must be non null and a subset of `{strainer, muddler}`, or the call raises `extra tools must be strainer or muddler`. The value is stored deduplicated in the fixed order with source `admin`. `admin_upsert_recipe` and `admin_approve_recipe_submission` gain the same two parameters (last, defaulted) and pass them through. A create or an approval always sends `p_set_extra_tools = true` (unticked boxes store `{}`), so no new null arrives from the admin paths. On edit, if both boxes are unchanged from what was loaded and the loaded `extra_tools` is not null, the save sends `p_set_extra_tools = false`, so an unrelated edit doesn't turn a classifier pick into an admin pick. A loaded null is always sent. The admin recipe fetch in `adminRecipes.ts` selects `extra_tools` so the form has the loaded value. A direct RPC create with `p_set_extra_tools = false` leaves null/null, which is accepted: the SQL doesn't force it, and the next normal classifier run (AC-2) fills it. The `admin-approve-submission` Edge Function passes both values through unchanged.
- **AC-5**: `user_gear.tools` accepts `strainer` and `muddler` (check widened to `<@ array['shaker','mixing_glass','blender','strainer','muddler']`). `GEAR_TOOLS` lists the five in that order. Ownership: a strainer or muddler is owned only when `tools` is null or contains it. Nothing substitutes for either, and owning a shaker still covers the mixing glass (spec 0075 AC-3). My gear on web and mobile shows five tool checkboxes in that order. The strainer has the hint "Tick this if your shaker has a built in strainer". "I have none of these" clears all five. `gear_updated` keeps its shape, with `tools_count` now ranging 0 to 5.
- **AC-6**: `search_recipes` and `match_recipes_to_pantry` replace `missing_tool text` with `missing_tools text[]`. With `use_gear` on and `tools` not null, it holds, in order, the method tool the user lacks (spec 0075 AC-3 rule), then `strainer` if `extra_tools` contains it and the user doesn't own it, then `muddler` likewise. It is null when nothing is missing (never `{}`), and null when `tools` is null, `use_gear` is false, or `extra_tools` is null and the method tool is owned. A row is hidden when `only_my_gear` is on, `tools` is not null, and `missing_tools` is not null. Filtering and `hidden_by_gear` keep their spec 0075 position (before paging, every sort branch). `hidden_by_gear` counts hidden rows, each once, however many tools it lacks. `missing_glass_family` and every other column are unchanged. A default call (`use_gear` false) returns the same rows and values as before the migration, with `missing_tools` null.
- **AC-7**: Search and pantry drink ideas cards on web and mobile show one chip per entry in `missingTools`, in its order ("Needs a shaker", "Needs a strainer", "Needs a muddler"), so up to three chips. Chips are text, not only color. Labels come from the existing `gear.needs.<tool>` keys, with `needs.strainer` and `needs.muddler` added. The shared wrappers map `missing_tools` to `missingTools: readonly GearTool[] | null`, and `missingTool` is removed everywhere.
- **AC-8**: AI drink ideas: the structured output of `generate-drink-idea` gains required booleans `needs_strainer` and `needs_muddler`, defined as in AC-2. When `tools` is not null, the prompt lists the owned tools (all five possible) and says which of strainer and muddler the user lacks, so the drink must not need it. An idea that needs an unowned strainer or muddler fails the check with `tool_mismatch`, like a method mismatch. It goes through the existing single retry, whose hint sentence also names the missing tools, and quota slots are given back if the retry fails too. A missing or non boolean `needs_strainer` or `needs_muddler` fails as `tool_mismatch` when `tools` is not null, and passes when `tools` is null, the same as a missing method today. The method check runs first, then the two tools, all under the one `tool_mismatch` reason. With `tools` null the prompt is unchanged. Neither field is returned to clients. In `idea-checks.ts`, the hand copy gains both tools in its `GEAR_TOOLS`, ownership rule, and `TOOL_PROMPT_NAMES` ("a strainer", "a muddler"). With the widened list, `ideaGearFromRow` keeps stored strainer and muddler ticks. `toolMismatchHint` is reworded to name the allowed methods and the tools the user lacks. Its test keeps comparing against `packages/shared/src/gear.ts`. The two booleans are added to the structured output schema in `index.ts`, right after `method`. The locale specific prompt blocks are left untouched.
- **AC-9**: A user with no `user_gear` row, or with `tools` null, sees no change on any screen. Mocktails only mode works with the new tools exactly as with the old ones (spec 0075 AC-15). RLS on `user_gear` and `recipes` is unchanged. The recipe page, Bartender Mode, the hero search, the admin list, and every other surface that doesn't pass `use_gear` don't change.
- **AC-10**: Every new string exists in all nine locale files on both apps: `gear.tool.strainer`, `gear.tool.muddler`, `gear.needs.strainer`, `gear.needs.muddler`, and `gear.strainerHint`. The two admin checkbox labels and the admin hint (`needsStrainer`, `needsMuddler`, `extraToolsHint` in the admin recipe form's namespace, beside `methodHint`) exist in all nine web locale files. The new checkboxes have accessible labels inside the existing labelled tools group, and the spec 0058 accessibility checks pass on Pantry, search, and the admin recipe form.
- **AC-11**: No persisted cache serves an old shaped row. Checked at design time: the web keep set (`src/offline/persist-keys.ts`) holds recipe detail, favorites, pantry, gear, profile, and the bar keys, but no search or drink ideas lists. The mobile persister keeps only bar and glossary keys. Old persisted gear rows stay valid. So neither buster changes, and the build only confirms that `["recipes","detail"]` carries no `missingTool`. Query keys keep `gearKey` as today, so a gear save still invalidates the lists.

**Out of scope**: a bar spoon, jigger, or any other new tool; the recipe page gear note (deferred, "Gear on the recipe page"); Bartender Mode bar recipes; changing or using the existing free text `straining` column; an admin list filter for extra tools; mobile admin; migrating existing `user_gear` rows (the live table has 0 rows).

## Decision

**Chosen option**: Option 1: Classifier decided, stored `recipes.extra_tools` with its own source, admin override, and a `missing_tools` array from the two list functions.

The existing Haiku method classifier decides per recipe whether it needs a strainer or a muddler. The result is stored in `recipes.extra_tools` (protected from the classifier once an admin sets it, through `extra_tools_source`), and the gear functions combine it with the method's tool into one ordered `missing_tools` array that labels and filters exactly like the shaker does today.

**Implementation skills**: `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`) · `nextjs-app-router-patterns` (`wshobson/agents`, `.agents/skills/nextjs-app-router-patterns/`) · `react-native-best-practices` (`callstackincubator/agent-skills`, `.agents/skills/react-native-best-practices/`) · `vitest` (`antfu/skills`, `.agents/skills/vitest/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch**:

`recipes` (existing), two new nullable columns:

| Column | Type | Notes |
|---|---|---|
| `extra_tools` | text[], null | null = not classified (needs neither, at read time) · `{}` = needs neither · check `extra_tools <@ array['strainer','muddler']` · stored in the fixed order `strainer`, `muddler` |
| `extra_tools_source` | text, null | check in (`classifier`, `admin`) · pairing check: `(extra_tools is null) = (extra_tools_source is null)` |

No index: the catalog is about 674 rows, and the column is read inside the list functions' existing scans. Column comments name this spec. Seven existing functions use `recipes%rowtype` (in `catalog_lock`, `catalog_source_hash`, `fame_on_arrival`, `user_submitted_recipes`, `admin_taste_axis`, `classify_recipes_no_method`, and `recipe_style_tips_allergens`). They gain two trailing fields, which they ignore. `/develop` confirms none does a positional `insert into recipes select` that would break. The rule for imports: a re-import must leave `extra_tools` as it is. `/develop` confirms the catalog import (`packages/import-job`, including `lockDiff.ts`) and `importCustomRecipes.ts` upsert named columns only, and adds the two columns to any explicit column list that would overwrite them. A newly imported row arrives null, and the next normal classifier run fills it (AC-2).

`user_gear` (existing, 0 live rows): only the `tools` check changes, to `tools <@ array['shaker','mixing_glass','blender','strainer','muddler']` (drop and add the named constraint). Null and `{}` keep their meaning.

Relationships unchanged: `auth.users` 1:0..1 `user_gear`. Recipes and gear meet only inside the functions.

**Ownership rule** (SQL inside both functions, and the TS mirror `ownsTool` in `gear.ts` plus the hand copy in `idea-checks.ts`):

| Tool | Owned when `tools` is null, or contains | Also satisfied by |
|---|---|---|
| `shaker` | `shaker` | none |
| `mixing_glass` | `mixing_glass` | `shaker` |
| `blender` | `blender` | none |
| `strainer` | `strainer` | none |
| `muddler` | `muddler` | none |

**`missing_tools` computation** (both functions, beside the existing `missing_glass_family`):

```sql
case when use_gear and gr.tools is not null then
  nullif(array_remove(array[
    (case
       when public.required_tool_of(r.method) is null then null
       when public.required_tool_of(r.method) = any (gr.tools) then null
       when public.required_tool_of(r.method) = 'mixing_glass'
            and 'shaker' = any (gr.tools) then null
       else public.required_tool_of(r.method)
     end)::text,
    (case when 'strainer' = any (coalesce(r.extra_tools, '{}'::text[]))
           and not ('strainer' = any (gr.tools)) then 'strainer' end)::text,
    (case when 'muddler' = any (coalesce(r.extra_tools, '{}'::text[]))
           and not ('muddler' = any (gr.tools)) then 'muddler' end)::text
  ], null), '{}'::text[])
end as missing_tools
```

The method part is the spec 0075 `missing_tool` expression, unchanged (as in `20261211120000_translated_merge_aliases.sql`). In `match_recipes_to_pantry`, keep its `gear_` prefixed internal names (`gear_missing_tools`) and map them to `missing_tools` in the output. Hidden means `only_my_gear and tools is not null and missing_tools is not null`.

**State transitions**:
- `recipes.extra_tools`: `null/null` (not classified) → classifier → `{…}/classifier` · `null/null` or `{…}/classifier` → admin save → `{…}/admin` · `{…}/classifier` → classifier rerun (hash changed, `--all`, or `--null-only`) → `{…}/classifier` · `{…}/admin` is final for the classifier, and only an admin save changes it. There's no path back to null.
- `user_gear.tools`: unchanged from spec 0075. Ticking a box in a null group starts it with that item, and unticking the last leaves `{}`.

**API surface**:

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `rpc search_recipes` | POST | unchanged (8 params, `use_gear` last) | existing columns with `missing_tool` replaced by `missing_tools text[]` | anon / authenticated | unchanged |
| `rpc match_recipes_to_pantry` | POST | unchanged | same replacement | anon / authenticated | unchanged |
| `user_gear` via shared `saveUserGear` | upsert | `tools` may include `strainer`, `muddler` | `UserGear` | session | check violation → `invalid_gear` (unchanged) |
| `rpc admin_upsert_recipe` | POST | existing + `p_set_extra_tools boolean default false`, `p_extra_tools text[] default null` (last) | recipe id | admin (unchanged check) | `extra tools must be strainer or muddler` |
| `rpc admin_approve_recipe_submission` | POST | existing + the same two (last) | recipe id | admin | same |
| `admin-approve-submission` Edge Function | POST | request gains `extraTools: ("strainer" \| "muddler")[]` | unchanged | admin | the new raise maps to its existing 422 |
| `generate-drink-idea` Edge Function | POST | unchanged | unchanged | unchanged | `tool_mismatch` now also covers strainer and muddler |
| `classify-method-and-aliases` script | CLI | new `--extra-tools-only` | console summary (AC-3) | service role, run locally | `--extra-tools-only` with `--all` or `--null-only` → error before any call |

Both list functions change return type, so each is dropped by its exact current signature and created again with its grants, staying `security invoker`, `stable`, `set search_path = ''`. Start `search_recipes` from `20261211120000_translated_merge_aliases.sql` and `match_recipes_to_pantry` from `20261204140000_taste_recommendations_pantry.sql`. Checked on 2026-12-14: the two newer migrations (`20261213120000_garnish_prep_counts`, `20261214120000_unlock_dismissals`) don't redefine either. Repeat every grant from those source files after recreating, including `anon` execute, since guests call both.

The three admin functions change signature in **one migration file (migration C)**, so a failure can't leave them out of step. Body sources: `_upsert_recipe_core` from `20261209150000_classify_recipes_no_method.sql` (`create or replace`, same 17 parameters as `20261204160000_admin_taste_axis.sql`), and the two outer functions from `20261204160000_admin_taste_axis.sql`. Drop the outer functions first, then the core, by these exact signatures:
- `public.admin_upsert_recipe(uuid, text, text, text, text, text, jsonb, jsonb, jsonb, boolean, text, boolean, smallint)`
- `public.admin_approve_recipe_submission(uuid, timestamptz, uuid, text, text, text, text, text, jsonb, jsonb, jsonb, boolean, text, boolean, smallint, text, text)`
- `public._upsert_recipe_core(text, text, uuid, uuid, uuid, text, text, text, text, text, jsonb, jsonb, jsonb, boolean, text, boolean, smallint)`

Each is recreated with `p_set_extra_tools boolean default false, p_extra_tools text[] default null` last. Restate each `revoke all … from public, anon` and `grant execute … to authenticated` exactly as `20261204160000_admin_taste_axis.sql` does (the core stays revoked from everyone). Regenerate `database.types.ts` in the same commit as each migration.

Shared code: `GEAR_TOOLS`, `ownsTool` in `gear.ts`; `missingTools` mapping in `recipes.ts` and `drinkIdeas.ts`; `extraTools` in the admin recipe types, fetch, validator, and save in `adminRecipes.ts`; `extraToolsColumnsUpdate` and the flag in `methodAndAliasClassification.ts` and `scripts/classify-method-and-aliases.ts`. `gear_updated` in `analytics.ts` needs no change (`tools_count` is a plain number). Callers to update:
- `apps/web/src/recipes/use-recipe-search.ts:55` (the fallback row sets `missingTool: null`)
- web and mobile `recipe-card.tsx` (chips built from `gear.needs.${missingTool}`, now a loop)
- web `drink-ideas-page-client.tsx`, mobile `drink-ideas.tsx`, and web `pantry-page-client.tsx` (each copies `missingTool` into card props)
- both apps' `my-gear-section.tsx` (five boxes and the hint)

Tests and fixtures that reference `missing_tool` / `missingTool`, to update: `recipes.test.ts`, `drinkIdeas.test.ts`, `gearAnalytics.test.ts` (one more tools case), and `supabase/tests/gear_search_check.sql`, `gear_drink_ideas_check.sql`, `mocktails_only_lists_check.sql`, `taste_discovery_check.sql`, and `classify_recipes_no_method_check.sql`.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Classifier run | `needs_strainer`, `needs_muddler` | Haiku structured output from `recipes.instructions` and name, per the AC-2 definitions |
| Classifier run | whether to write a recipe's extra tools | `recipes.extra_tools_source` (skip `admin`); `--extra-tools-only`: `extra_tools is null` |
| Classifier summary | counts and names still null | a fresh query on `recipes` after the run |
| Admin form | checkbox initial state | loaded `recipes.extra_tools` (null → both unticked) |
| Admin save | `p_set_extra_tools` | create or approval → true; edit → false only when both boxes are unchanged and loaded `extra_tools` is not null |
| Admin save | `p_extra_tools` | the two checkboxes, in the fixed order |
| Search / drink ideas card | chips and their order | `missing_tools` from the function (`required_tool_of(recipes.method)`, `recipes.extra_tools`, `user_gear.tools`), labels from the `gear.tool.<key>` chip keys |
| Search / drink ideas list | which rows are hidden, `hidden_by_gear` | `user_gear.only_my_gear`, `user_gear.tools`, and `missing_tools`, in SQL for `auth.uid()` |
| My gear | five checkbox states, strainer hint | `user_gear.tools`, `GEAR_TOOLS` order, locale keys |
| AI prompt | owned tools, the tools the user lacks | `user_gear.tools` read with the caller's client |
| AI check | the idea's strainer and muddler needs | required `needs_strainer`, `needs_muddler` in the structured output |
| AI retry hint | missing tools sentence | derived from `user_gear.tools` |
| Cache buster | bumped or not | whether a persisted key holds a mapped list row (AC-11), checked at build time |

**Key invariants**:
- `extra_tools` and `extra_tools_source` are both null or both set. `extra_tools` holds only `strainer` and `muddler`.
- The classifier never changes a recipe whose `extra_tools_source` is `admin`.
- A null `extra_tools` never labels or hides anything.
- A null `tools`, or `use_gear` false, never labels or hides anything.
- `missing_tools` is null or a non empty array, always in the order method tool, strainer, muddler.
- Nothing substitutes for a strainer or a muddler. A shaker still covers a mixing glass.
- Glass never hides a recipe (unchanged).

**Security model**: Unchanged. `recipes` columns are readable as today and written only by the security definer admin functions (admin checked) and the service role classifier. `user_gear` keeps its four owner only RLS policies. The list functions stay `security invoker`. The AI function reads gear with the caller's client. No compliance scope.

**Configuration required**: none new. The backfill uses the existing local `ANTHROPIC_API_KEY` and `SUPABASE_SERVICE_ROLE_KEY`, run by the engineer.

**Critical test scenarios**:
- Happy path: `tools = {shaker, mixing_glass}`, toggle off, search "mojito" → a mojito with `extra_tools = {muddler}` shows "Needs a muddler"; a shaken and strained sour shows "Needs a strainer"; toggle on → both disappear and the page still fills to 20, verifies **AC-5**, **AC-6**, **AC-7**
- Order: `tools = {}` and a shaken, strained, muddled recipe → chips "Needs a shaker", "Needs a strainer", "Needs a muddler" in that order, verifies **AC-6**, **AC-7**
- No substitution: `tools = {shaker}` → a stirred drink with `{strainer}` shows only "Needs a strainer" (the mixing glass is covered), verifies **AC-5**, **AC-6**
- Unclassified: `extra_tools` null on a built recipe, `tools = {}` → no chip, never hidden, verifies **AC-6**
- Unset: no gear row, or default `use_gear` false → output equals the pre migration fixtures except `missing_tools` null in place of `missing_tool` null, verifies **AC-6**, **AC-9**
- Pairing: inserting `extra_tools = {strainer}` with a null source, or `{spoon}`, is rejected, verifies **AC-1**
- Admin guard: an admin set `{}` on a mojito, then `--all` and `--extra-tools-only` run → still `{}/admin`, verifies **AC-2**, **AC-4**
- Admin edit: editing only the name of a recipe with `{strainer}/classifier` → still `classifier`; ticking muddler → `{strainer, muddler}/admin`; creating a recipe with both unticked → `{}/admin`, verifies **AC-4**
- Flags: `--extra-tools-only --all` → error, no Haiku call; a run where one batch fails → those names print as still null, and a rerun fills them, verifies **AC-3**
- AI: `tools = {shaker}` and the model returns `needs_muddler: true` twice → `tool_mismatch` twice, the hint names muddler, slots returned; `tools` null → prompt identical to before, verifies **AC-8**
- Auth: user B's `search_recipes(use_gear => true)` never reflects user A's tools; a non admin calling `admin_upsert_recipe` with `p_set_extra_tools` is denied as today, verifies **AC-9**, **AC-4**

## Build plan

Tracer Bullet: the first slice threads a strainer from the classifier through Postgres to a web search chip. Later slices add drink ideas, the admin override, AI, and mobile, then finish.

1. **Thread (classifier → search → web)**: deploy the dual shape web mapper first (Migration plan, phase 1), then migration A with the `recipes` columns and checks, the widened `user_gear.tools` check, and `search_recipes` dropped by its exact signature and recreated with `missing_tools` (capture default call fixtures first). The engineer runs it in the SQL editor. Regenerate `database.types.ts`. In shared code: `GEAR_TOOLS` and `ownsTool` with vitest, `missingTools` in `recipes.ts`, classifier output booleans, the prompt definitions, the admin source write guard, and `--extra-tools-only` with its summary (unit tests for the flag clash and the boolean to array mapping). Web: five checkboxes and the strainer hint in My gear, and one chip per tool on the web search card. The engineer runs the backfill until the null count is 0. Satisfies **AC-1**, **AC-2**, **AC-3**, **AC-5**, **AC-6** (search), **AC-7** (web search)
2. **Pantry drink ideas (web)**: migration B drops and recreates `match_recipes_to_pantry` with `missing_tools` (fixtures first), plus the `drinkIdeas.ts` mapping and the chips on the web drink ideas list. Satisfies **AC-6**, **AC-7**
3. **Admin override**: migration C covers `_upsert_recipe_core` and the two outer admin functions (drop and recreate with grants) and the AC-4 validation. Then the shared admin types, validator, and save; the form checkboxes with the edit unchanged rule; and the `admin-approve-submission` pass through (redeploy). Satisfies **AC-4**
4. **AI drink ideas**: the output booleans, prompt lines, `tool_mismatch` extension, retry hint, and the `idea-checks.ts` hand copy with tests (owned, unowned, unset, missing fields). Redeploy `generate-drink-idea`. Satisfies **AC-8**
5. **Mobile**: five checkboxes and the hint in My gear, and chips on search and drink ideas, through the shared mappers. Satisfies **AC-5**, **AC-7** (mobile)
6. **Finish**: strings in all nine locales on both apps (admin strings on web), accessibility checks, confirm the AC-11 recipe detail shape, remove the dual shape mapper fallback, a mocktails mode check, and `supabase/tests/strainer_muddler_gear_check.sql` (pairing, ownership, order, unset, admin guard, a row counted once in `hidden_by_gear`). Satisfies **AC-9**, **AC-10**, **AC-11**

## Migration plan

**Strategy**: no flag; additive columns first, then a backfill, in step with the client changes.
**Phases**:
1. **Web first.** Deploy web with a mapper that reads both shapes: `missing_tools ?? (missing_tool ? [missing_tool] : null)`. That way the web app keeps its chips whichever function is live. Remove the fallback in the Finish slice, once B is live too.
2. **Then migration A**, run in the SQL editor. It adds nullable columns (no default, so no table rewrite), widens the `user_gear` check, and replaces `search_recipes`. An old mobile build reads `missing_tool` as undefined, and its `?? null` keeps it from crashing, so it shows no tool chip until it updates.
3. The backfill (`--extra-tools-only`) fills `extra_tools`. Until it finishes, recipes behave as "needs neither".
4. Migration B ships with slice 2, with the same tolerant mapper already in place. For migration C, run the SQL first, then redeploy `admin-approve-submission`. The old function sends no new params, and the defaults keep it working.
**Rollback**: recreate the previous `search_recipes` and `match_recipes_to_pantry` definitions from their source migrations and revert the clients. The new columns can stay, since nothing old reads them.
**Risks**: a mobile build in the stores reads `missing_tool`, so shaker chips disappear for those users until they update (accepted, since the live `user_gear` table has 0 rows today). The classifier may over or under call a strainer on vague instructions; the admin override is the fix.

## Consequences

**Positive**:
- Strainer and muddler needs reflect what the instructions actually say, including dumped drinks and muddled built drinks, which a method rule can't see.
- The admin override and the protected source follow the proven spec 0054/0090 pattern, so the classifier and admins never fight.
- One `missing_tools` array means one hide rule and one chip renderer, and the next tool (a bar spoon) is a new key, not a new column.

**Negative / tradeoffs**:
- Unlike spec 0075's read time functions, `extra_tools` is stored, so it goes stale if instructions change, until the next hash gated classifier run or an admin edit.
- About 68 Haiku calls for the backfill, and one more call output per normal run.
- Replacing `missing_tool` breaks old clients' tool chips until they update, and changes two return types, two admin signatures, and `_upsert_recipe_core` again.
- Users with a cobbler shaker must also tick strainer, one extra step that the hint explains.
- The tool ownership rule now lives in three places (SQL, `gear.ts`, `idea-checks.ts`), held together by tests.

**Neutral**:
- Migrations run in the Supabase dashboard SQL editor, per project practice. The backfill runs locally with the service role key.
- The free text `straining` column is untouched and still shown in Bartender Mode.

## Follow-up

- [ ] Once the recipe page gear note ("Gear on the recipe page", deferred) is designed, it can read `extra_tools` and the same ownership rule.
- [ ] Consider having the "Gear aware starter kit" (deferred, from spec 0077) count strainer and muddler too.
