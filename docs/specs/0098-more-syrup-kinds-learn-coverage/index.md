# 0098. More syrup kinds and Learn coverage

**Date**: 2026-12-19
**Status**: In Progress

## Summary

The homemade syrup tracker (spec 0082) learns two more things: rich honey syrup, as a "Rich" type of honey syrup that keeps about 28 days, and shrubs (fruit, sugar, and vinegar syrups), as a new kind that keeps about 28 days. Both windows rest on sources gathered during design. A reviewed seed tags the new catalog rows plus three syrups the first seed missed. The Learn article "Simple Syrup and Other Bar Syrups, Explained" is extended so it gives a storage time for every kind the tracker knows, and the date editor links to it. Building it takes one small migration, a constant change in `packages/shared`, a small editor change on both apps, a reviewed seed, and a reviewed article migration. There is no new table, no new service, and no change to drink matching.

## Requirements

**User stories**:
- As someone who makes rich honey syrup, I want the tracker to know it keeps longer than 1:1, so I'm not told to throw out good syrup.
- As someone who makes shrubs, I want them tracked with their own window, because they keep very differently from sugar syrups.
- As a home bartender, I want the Learn article to tell me how long each syrup I track keeps, and I want it to agree with the tracker.
- As that bartender, I want one tap from the date editor to the article, so I can see where a window comes from.
- As the catalog owner, I want new and missed syrup rows tagged through the same reviewed seed as before.

**Acceptance criteria**:

- **AC-1 (shrub kind)**: `shrub` is a tracked kind. A pantry row whose ingredient has `syrup_kind = 'shrub'` behaves exactly like any other tracked kind (spec 0082 AC-1 to AC-8). It shows the kind label "Shrub". The web admin "Syrup kind" select lists Shrub after Flavored, and saving it goes through the existing `admin_set_ingredient_syrup_kind`.
- **AC-2 (windows)**: `SYRUP_KINDS` becomes `simple` {`standard` 30, `rich` 180}, `grenadine` {`standard` 7}, `honey` {`standard` 14, `rich` 28}, `orgeat` {`standard` 14}, `flavored` {`standard` 7}, `shrub` {`standard` 28}. State thresholds are unchanged from spec 0082 AC-4, so honey `rich` and `shrub` each show Use soon at 1 to 6 days left (`ceil(28 × 0.2) = 6`) and Past safe window at 0 or fewer.
- **AC-3 (type picker)**: The date editor shows the Type choice for every kind that offers more than one variant (`syrupVariantsFor(kind).length > 1`). Today that means `simple` and `honey`. Each app decides this from the shared function, not from a hardcoded `kind === "simple"`. The option labels are "1:1" and "Rich 2:1" for simple, and "1:1" and "Rich 2:1 or 3:1" for honey. The default is 1:1 when you first add a date, including for the catalog row "Rich Honey Syrup (2:1 Honey-To-Water Ratio)". When you edit, the stored type is shown, and "Made a fresh batch" keeps it.
- **AC-4 (server rules)**: The `ingredients.syrup_kind` check accepts `shrub`. The `homemade_batches_validate` trigger accepts variant `rich` when the kind is `simple` or `honey`, and still rejects it on every other kind with `invalid_variant`. Every other spec 0082 AC-10 rule is unchanged. Two twins are pinned. (1) The SQL kind list equals the `SYRUP_KINDS` keys: `homemadeSyrup.test.ts` (today at `:30-43`, reading the 0082 migration) reads the newest migration that defines `ingredients_syrup_kind_check` (the 0098 one), and `homemade_syrup_check.sql` (today hardcoding the list at `:93`) gets the six kind list. (2) The rich kinds: both tests hold the literal list `simple,honey`. The TS test asserts it equals the kinds whose `SYRUP_KINDS` entry has a `rich` key. The SQL test tries a `rich` batch on every kind and asserts that exactly those two succeed. The existing TS assertions "rich only on simple" (`:46-60`) and "shrub is an unknown kind" (`:147`) are rewritten to match.
- **AC-5 (seed)**: `/develop` drafts `docs/specs/0098-more-syrup-kinds-learn-coverage/syrup-kind-proposals.json` from the live catalog, in the same shape as the spec 0082 file. Proposed: `rich honey syrup (2:1 honey-to-water ratio)` → `honey`, `mixed berry shrub` → `shrub`, `cinnamon syrup` → `flavored`, `peach syrup` → `flavored`, `turbinado or demerara syrup` → `simple`. Any other candidate the draft finds goes under a `"your call"` list with a reason (for example `Rosemary-Infused Maple Syrup` and `Fresh Pressed Ginger Juice (mixed With An Equal Part Of Sugar)`). The excluded list names, with a reason, the cordials, `Oleo Saccharum`, `Falernum`, `Velvet Falernum`, junk measure rows (`Spoonful Orgeat Syrup (...)`, `Spoonful Calvados Gum Syrup (...)`), and the liqueur `Pierre Ferrand Dry Curaçao Or Rhum Clément Créole Shrubb`. **The build stops for your review.** The seed migration then tags exactly the approved rows by `normalized_name`, reusing the 0082 seed's pattern (a temporary `approved_syrup_kinds` table inside `begin`/`commit`). It fails whole if any approved name matches zero rows or more than one, and it never changes a row that already has a non null `syrup_kind`. Its down file lists exactly the approved names and clears only rows whose `syrup_kind` still equals the seeded kind, so a later admin edit survives a rollback.
- **AC-6 (article coverage)**: The published article "Simple Syrup and Other Bar Syrups, Explained" (id `73be1b10-c078-414f-a12f-1c18da1e8346`) gives a refrigerated storage time for every tracked kind and type, and each one agrees with `SYRUP_KINDS`: simple 1:1 about a month, rich 2:1 up to about six months, grenadine about a week, honey 1:1 about two weeks, rich honey about four weeks, orgeat about two weeks, infused or flavored syrups about a week, and shrubs about four weeks. It adds a short orgeat section and a short shrub section, and it ends its storage section with a "How long each keeps" list in that order. Spoilage signs (cloudiness, mold, fizzing, sour or off smell) stay. It says these are guidelines for refrigerated syrup in a clean, sealed bottle, not tested safety limits. The title and category don't change. The `summary` column is updated to mention honey syrup, orgeat, and shrubs.
- **AC-7 (article review gate)**: `/develop` drafts the new body and writes a change log in `rationale.md` under *Article change log*, one line per changed claim with its source from *Window sources*. **The build stops for your review.** Only after you approve does it write the migration. The migration replaces the body by id, wrapped in `replace(..., chr(13), '')`. Inside one `begin`/`commit`, before the `update`, it checks that the live `md5(body_markdown)` (the raw stored value, which is LF only, because 0033 stripped CRs) equals `b562ed3205d4f7f2c1e01ae9855cb0f6` (the spec 0033 text). If it doesn't, it raises an error and changes nothing, so an edit made in the admin Learn tab is never overwritten. A vitest, `homemadeSyrupArticle.test.ts`, reads the article migration file and asserts that each kind's storage phrase in the "How long each keeps" list matches its `SYRUP_KINDS` days, under a fixed mapping (7 "about a week", 14 "about two weeks", 28 "about four weeks", 30 "about a month", 180 "up to about six months"), so the article and the constant can't drift apart unnoticed. No quiz question or glossary term points at this article (checked 2026-12-19), so nothing else goes stale. The header comment records the new md5. `status` and `published_at` are untouched. A rollback file restores the 0033 body.
- **AC-8 (editor link)**: Under the window line in the date editor, on web and mobile, a quiet link reads "How long syrups keep". On web it is a `Link` from `@/i18n/navigation` (which adds the locale prefix) to `/learn/other/{buildLearnArticleSlugPath(id, title)}`. The article route resolves by the id in the slug, so a later title change still opens the right page. On mobile it pushes `/learn/other/{id}`. The id and title come from one shared constant, `SYRUP_STORAGE_ARTICLE`, in `homemadeSyrup.ts`. The link is a real link on web (keyboard reachable), and it has an accessible name on mobile.
- **AC-9 (sourced windows)**: The honey `rich` (28) and `shrub` (28) windows each cite their sources in `rationale.md` under *Window sources* and in the comment beside `SYRUP_KINDS`. Spec 0082's AC-14 rule carries over: a source may shorten a window, but a longer one needs your sign off.
- **AC-10 (older clients)**: A mobile build from before this change keeps working. It reads `shrub` as an unknown kind, so the row shows no tracker. It reads a honey `rich` batch as `standard`, so it shows the shorter 14 day window (the existing `pantrySyrupFromRow` rule, `homemadeSyrup.ts:167-182`, called from `pantry.ts`). Neither case crashes or shows a wrong "Fresh". Accepted tradeoff: an old build has no Type picker for honey, so a fresh batch or edit saved there sends `standard` and resets a rich honey batch to 1:1. That errs toward the shorter window, and it ends as people update.
- **AC-11 (analytics)**: The existing spec 0082 events carry the new values with no shape change (`kind: "shrub"`, and `variant: "rich"` with `kind: "honey"`). One new event, `syrup_storage_link_opened` {`kind`, `platform`}, fires when the editor link is tapped. It is built by `buildSyrupStorageLinkOpenedEvent` in `analytics.ts` and listed in `ANALYTICS_EVENT_NAMES` the same way as the spec 0082 events. Its `kind` is typed `SyrupKind`, so `shrub` flows with no change. No ingredient names or dates are sent.
- **AC-12 (locales and accessibility)**: Three new keys under `homemadeSyrup`: `kind.shrub` ("Shrub"), `variant.richHoney` ("Rich 2:1 or 3:1"), and `storageLink` ("How long syrups keep"). They go in all nine locales in both `apps/web/messages/*.json` and `apps/mobile/src/i18n/locales/*.json`, and the existing locale parity tests pass. The admin select reads its labels from the same `homemadeSyrup.kind.*` keys. The Type choice keeps its label for screen readers on every kind that shows it, with the rich option reading the per kind label.
- **AC-13 (matching unchanged)**: Nothing here changes what counts as owned. Shrub and rich honey rows past their window still count in matching, drink ideas, recommendations, and the shopping list. No RPC changes, and `fetch_pantry_items` is untouched.

## Decision

**Chosen option**: Option 1: Extend the curated kinds in place.

Rich honey becomes a second variant of `honey` and shrub becomes a sixth kind, both in the existing `SYRUP_KINDS` constant and its SQL twin, with windows sourced in design. The one existing Learn article is extended through a guarded, reviewed migration, and the editor links to it.

**Implementation skills**: `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`) · `react-native-best-practices` (`callstackincubator/agent-skills`, `.agents/skills/react-native-best-practices/`) · `nextjs-app-router-patterns` (`wshobson/agents`, `.agents/skills/nextjs-app-router-patterns/`) · `vitest` (`antfu/skills`, `.agents/skills/vitest/`) · `posthog-instrumentation` (`posthog/posthog-for-claude`, `.agents/skills/posthog-instrumentation/`)

## Rationale

Reasoning, options, window sources, and the catalog inventory: see [rationale.md](rationale.md).

## Feature design

**Data model sketch** (no new table, no new column):

| Object | Change |
|---|---|
| `ingredients.syrup_kind` check | drop and add `ingredients_syrup_kind_check` with `('simple','grenadine','honey','orgeat','flavored','shrub')` |
| `public.homemade_batches_validate()` | `create or replace`: the rich rule becomes `if new.variant = 'rich' and v_kind not in ('simple', 'honey') then raise ... 'invalid_variant'`. Everything else stays byte for byte the same, including `set search_path` and the date rule |
| `homemade_batches` | unchanged (its `variant in ('standard','rich')` check already covers rich honey) |
| `learn_articles` row `73be1b10-…` | `body_markdown` and `summary` replaced (data, not schema) |
| `SYRUP_KINDS` (TypeScript) | `honey: { standard: 14, rich: 28 }`, add `shrub: { standard: 28 }`, with the source comment updated |
| `SYRUP_STORAGE_ARTICLE` (TypeScript, new) | `{ id: "73be1b10-c078-414f-a12f-1c18da1e8346", title: "Simple Syrup and Other Bar Syrups, Explained", category: "other" } as const` |

Three migrations, timestamped on 2026-12-19 so they sort after `20261205120000` and in phase order: `20261219120000_more_syrup_kinds.sql`, `20261219130000_more_syrup_kinds_seed.sql`, and `20261219140000_learn_syrup_storage.sql`, each with a matching `supabase/rollbacks/<same>_down.sql`. (If `/develop` builds on a later day, it keeps that day's date and the same order.) The kinds migration runs inside `begin`/`commit`. It does `alter table ... drop constraint ingredients_syrup_kind_check` and then `add constraint ingredients_syrup_kind_check check (syrup_kind in (...))`, kept on one line because the TS twin test parses it. The function uses `create or replace`, so the trigger and grants stay and no new revoke is needed. The rollback holds the full old function body, copied from `20261204170000_homemade_syrup_tracker.sql`. The rollback first sets `variant = 'standard'` on honey batches that are `rich`, then sets `syrup_kind = null` on `shrub` rows (their batches stay stored but ignored, per spec 0082 AC-18), and only then restores the old check and trigger, so the old constraints never meet rows they would reject.

**State transitions**: unchanged from spec 0082. A honey row now moves between 1:1 and Rich through Edit, the same way a simple row does.

**API surface**:

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `homemade_batches` upsert (unchanged) | POST | `variant: 'rich'` now valid for honey | none | owner RLS | `invalid_variant` for rich on any kind but simple or honey |
| `rpc admin_set_ingredient_syrup_kind` (unchanged code) | POST | `p_kind` may now be `'shrub'` | none | admin check inside | `invalid_kind` comes from the check constraint, which now includes shrub |
| `rpc fetch_pantry_items` | | untouched | | | |
| Learn article page (existing route) | GET | web `/{locale}/learn/other/{slug}`, mobile `/learn/other/{id}` | the article | public | none new |

Shared changes in `packages/shared/src/homemadeSyrup.ts`: `SYRUP_KINDS`, `SYRUP_STORAGE_ARTICLE`, and a new pure helper `syrupHasTypeChoice(kind) = syrupVariantsFor(kind).length > 1`. In `analytics.ts`: the `syrup_storage_link_opened` builder plus a test. `SyrupKind` widens to include `shrub` automatically, because it is `keyof typeof SYRUP_KINDS`. The admin select already maps over `SYRUP_KIND_LIST`, so it gains Shrub with no list edit (the label key is what's added).

Variant label keys: keep `homemadeSyrup.variant.standard` and `homemadeSyrup.variant.rich` for simple, and add `homemadeSyrup.variant.richHoney` ("Rich 2:1 or 3:1"). The editor picks the rich label with `kind === "honey" ? "variant.richHoney" : "variant.rich"`. Put that choice in one small per app helper, beside the picker, and don't spread it around. Three spots change in each editor (web `apps/web/src/pantry/homemade-syrup-tracker.tsx:224-235`, mobile `apps/mobile/src/pantry/homemade-syrup-tracker.tsx:257-268`): the `kind === "simple"` gate becomes `syrupHasTypeChoice(kind)`, the fixed options array takes the per kind rich label, and the screen reader label for the choice uses the same label. The "keeps about N days" line already reads `syrupWindowDays`, so it needs no change. `shrub` goes last in `SYRUP_KINDS`, because the admin select follows its key order.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Row render | shrub is trackable | `fetch_pantry_items.syrup_kind = 'shrub'` |
| Row render | "Shrub" label | `syrup_kind` → `homemadeSyrup.kind.shrub` |
| Row render | window for rich honey or shrub | `SYRUP_KINDS[kind][variant]` (AC-2) |
| Editor | whether Type shows | `syrupHasTypeChoice(kind)` |
| Editor | rich label text | `kind` → `variant.rich` or `variant.richHoney` |
| Editor | default type | stored `variant` when editing, else `standard` (unchanged) |
| Editor link | article id, title, category | `SYRUP_STORAGE_ARTICLE` |
| Editor link | web slug | `buildLearnArticleSlugPath(id, title)` from `seo.ts` |
| Editor link | locale prefix (web) | the current next-intl locale, the same way other Learn links build it |
| Link event | `kind` | the editor's row kind |
| Seed | which rows to tag | the approved `syrup-kind-proposals.json`, matched by `normalized_name` |
| Article migration | expected old md5 | `b562ed3205d4f7f2c1e01ae9855cb0f6` (live value checked 2026-12-19) |
| Article migration | new body and summary | the text you approve at the AC-7 stop |
| Article storage times | each figure | `SYRUP_KINDS`, rounded into words (14 → "about two weeks", 28 → "about four weeks") |

**Key invariants**:
- The SQL kind list equals the `SYRUP_KINDS` keys, and the trigger's rich kinds equal the kinds with a `rich` key. Both are pinned by tests.
- The article's storage time for each kind agrees with `SYRUP_KINDS`, pinned by `homemadeSyrupArticle.test.ts` (AC-7). If you change one, the test fails until you change the other.
- A seed never overwrites an existing non null `syrup_kind`.
- The article migration never overwrites text it didn't expect (md5 guard).
- Freshness never changes what counts as owned.

**Security model**: unchanged from spec 0082. `homemade_batches` stays owner only under RLS. `syrup_kind` is written only by the admin RPC or a reviewed seed. `learn_articles` is written only by the migration (run by you in the SQL editor) or the existing admin Learn tab. No new grants, no PII, no compliance scope.

**Configuration required**: none.

**Critical test scenarios**:
- Happy path: tag Rich Honey Syrup, add it to the pantry, add a date, switch Type to "Rich 2:1 or 3:1" → "keeps about 28 days". Date 21 days ago → Fresh. 22 days ago → Use soon. 28 days ago → Past safe window, and the banner lists it. Verifies **AC-2**, **AC-3**
- Boundaries: `syrupFreshness` for shrub at ages 21, 22, 27, 28 → Fresh, Use soon, Use soon, Past. Honey `rich` the same. Honey `standard` is unchanged at 14. Verifies **AC-2**
- Server rules: a direct upsert of `rich` on honey succeeds, while `rich` on shrub, orgeat, grenadine, or flavored is rejected with `invalid_variant`. The admin sets `shrub` → it succeeds. The admin sets `'cordial'` → `invalid_kind`. Verifies **AC-1**, **AC-4**
- Twins: the SQL check fails if the kind list or the rich kind list drifts from `SYRUP_KINDS`. The article test fails if a storage phrase drifts. Verifies **AC-4**, **AC-7**
- Older client: feed a pantry row with `syrup_kind = 'shrub'` and one with honey `rich` through `pantrySyrupFromRow` logic using a frozen copy of the five kind constant → no tracker for the shrub row, and 14 days for honey. Verifies **AC-10**
- Article guard: run the article migration against a body whose md5 differs → it raises and the row is unchanged. Run it twice on the expected body → the second run raises (the md5 is now the new one) and nothing changes. Verifies **AC-7**
- Seed guard: an approved name with zero matches makes the whole seed fail. A row already tagged is left as it is. Verifies **AC-5**
- Link: tap "How long syrups keep" on web (en and es) and mobile → the article opens and `syrup_storage_link_opened` fires with `kind`. Verifies **AC-8**, **AC-11**
- Matching: a past window shrub still satisfies its recipe in `match_recipes_to_pantry`. Verifies **AC-13**

## Build plan

Tracer Bullet: one new type end to end on web first, then thicken.

1. **Thin thread (rich honey on web)**: the `more_syrup_kinds` migration (the check list with `shrub`, the trigger's rich rule) and its rollback, `SYRUP_KINDS` with the AC-9 source comment, `syrupHasTypeChoice`, and `homemadeSyrup.test.ts` boundaries plus the twin pins. Update `supabase/tests/homemade_syrup_check.sql`. In the web editor, replace `kind === "simple"` with `syrupHasTypeChoice(kind)` and add the honey rich label (English). Satisfies **AC-2**, **AC-3**, **AC-4**, **AC-9**
2. **Shrub on web**: the `homemadeSyrup.kind.shrub` label (English), and check that the admin select lists it and saves through the RPC. Satisfies **AC-1**
3. **Mobile**: the same `syrupHasTypeChoice` change and labels in `apps/mobile/src/pantry/homemade-syrup-tracker.tsx`, and a check of the AC-10 older client behavior. Satisfies **AC-1**, **AC-3**, **AC-10**
4. **Seed**: draft `syrup-kind-proposals.json` from the live catalog (proposals, your call, excluded), **stop for your review**, then write the seed migration and rollback that tag exactly the approved rows. Satisfies **AC-5**
5. **Article**: draft the new body and summary, and write the *Article change log* in `rationale.md`. **Stop for your review.** Then write the guarded migration, the rollback that restores the 0033 body, and `homemadeSyrupArticle.test.ts`. Satisfies **AC-6**, **AC-7**
6. **Editor link**: `SYRUP_STORAGE_ARTICLE`, the link on web and mobile, and the `syrup_storage_link_opened` event with its test. Satisfies **AC-8**, **AC-11**
7. **Finish**: strings in all nine locales on both apps, the accessibility pass, and the matching check. Satisfies **AC-12**, **AC-13**

## Migration plan

**Strategy**: in order, no flag. Each step is safe on its own.
**Phases**:
1. Apply `more_syrup_kinds` in the SQL editor. Existing clients are unaffected: nothing is tagged `shrub` yet, and no client sends rich honey yet.
2. Deploy web and ship mobile with the new constant and the picker. (If the clients go out first, a rich honey save fails with `invalid_variant` and rolls back inline, so the order matters, but a mistake isn't harmful.)
3. Apply the reviewed seed.
4. Apply the reviewed article migration.
**Rollback**: each phase has its own down file. Run them in reverse order (article, seed, kinds).
**Risks**: someone edits the article in the admin Learn tab between design and step 4. The md5 guard stops the migration, and the draft is then redone on top of the live text.

## Consequences

**Positive**:
- Rich honey users stop getting told to throw out good syrup at 14 days, and shrub makers get a real reminder.
- The article and the tracker finally tell the same story for every kind, and the editor shows you where the numbers come from.
- Three syrups the first seed missed get tracked.
- No new table, column, RPC change, or service.

**Negative / tradeoffs**:
- Both new windows rest on thin sources (a commercial syrup maker for rich honey, a food safety newsletter quoted secondhand for shrubs). No lab tested figure exists for either, so the article says "guideline".
- Shrub makers may find 28 days cautious, since many drinks writers say shrubs keep for months. That's the deliberate choice for a safety reminder.
- The "Rich Honey Syrup" row defaults to 1:1, so it shows 14 days until you switch it once.
- The article is English only. Users in other locales get a translated tracker that links to English text.
- Cordials, oleo saccharum, and falernum stay untracked.
- The article and `SYRUP_KINDS` agree through a test on the migration file, not on the live row. An edit made later in the admin Learn tab isn't caught.
- Old mobile builds reset rich honey to 1:1 when they save, and show 14 days until people update (AC-10).

**Neutral**:
- You apply the migrations by hand in the SQL editor, as usual.
- This builds on spec 0082's code, and feature 105 is still in progress (verify and test pending). It's best to build this after `/check verify homemade syrup tracker`, so failures don't mix.

## Follow-up

- [ ] Cordials: revisit if users ask, with a sourced window and a decision on homemade versus bought (most catalog cordials are bought).
- [ ] Oleo saccharum and falernum: consider tagging them `flavored` in a later seed.
- [ ] Translate the syrup article when the Learn section gets translations, so non English users read the same storage times.
- [ ] Still open from spec 0082: tag syrups during the catalog import, or add an admin "syrup kind not reviewed" filter. This seed shows rows do slip through.
