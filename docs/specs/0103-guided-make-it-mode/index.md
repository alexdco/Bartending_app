# 0103. Guided make it mode

**Date**: 2026-12-21
**Status**: In Progress

## Summary

Any recipe (a catalog recipe, your saved version of one, or your own pending submission) can open a full screen guided mode that walks you through making the drink one step per screen, in large type. It starts with a checklist of ingredients and the glass, then shows each step of the instructions, with a tap to start shake or stir timer and the screen kept awake the whole time. At the end you can log the drink to your made it log in one tap. Nothing new is stored on the server: the steps are cut out of the instructions you already have, and your place is saved on your device so you can pick up where you left off.

## Requirements

**User stories**:
- As a home bartender, I want the recipe broken into one big step at a time, so I can follow it from across the counter with wet hands.
- As a home bartender, I want to tick off what I've gathered before I start, so I don't discover a missing bottle halfway through.
- As a home bartender, I want a shake or stir timer right on the step, so I stop guessing how long 15 seconds is.
- As a home bartender, I want the screen to stay on while I make the drink, so I never unlock my phone with sticky fingers.
- As a home bartender, I want to log the drink when I'm done, so my made it history fills itself in.
- As someone who wrote a recipe or saved my own version, I want to make that one step by step too.

**Acceptance criteria**:
- **AC-1 (entry on the recipe page)**: The web recipe page and the mobile recipe screen show a primary "Make it step by step" button directly above the ingredient list. It opens guided mode at `/{locale}/recipes/{slug}/make` on web (the `recipe/[id]/make` stack screen on mobile) carrying what the page shows at that moment: `unit` (the page's single serving unit toggle value: `oz`, `ml`, or `cl`, the shared `CONVERTIBLE_UNITS`), `servings` (only when the batch calculator holds a valid servings count above 1), `version` (when the spec 0083 switcher has a version selected), and `mocktail=1` plus `picks` (when the spec 0076 mocktail switch is on: the per line swap picks read from the existing mocktail provider, each pair `encodeURIComponent(lineKey):encodeURIComponent(substituteId)`, pairs joined by commas, at most 20 pairs; on mobile the same string is one route param). The button sits inside the recipe page's mocktail provider and reads the unit and servings state at tap time. When a matching resume entry exists (AC-12), the button reads "Continue making (step {n})" instead; on web this is worked out on the client after hydration (the server HTML always says "Make it step by step").
- **AC-2 (entry from My recipes)**: On web My recipes and the mobile My recipes screen, each pending or rejected submission row shows a "Make it" action that opens `/{locale}/my-recipes/{id}/make` on web (the `my-recipes/[id]/make` stack screen on mobile). Approved rows keep their existing link to the live catalog recipe, where AC-1 applies. A submission id that is not the caller's, or no longer exists, shows the not found state (AC-15).
- **AC-3 (the guided screen)**: Guided mode fills the whole screen over the site or app chrome (on web, a fixed layer covering the full viewport above the site header, inside the normal `[locale]` layout; no new route group), with a Close control in the top corner that returns to where it was opened (the recipe page with its same query state, or My recipes). Mobile back and the edge swipe do the same. When there is no page to go back to (a refresh, a deep link, or a new tab), Close goes to the recipe page with `version` and `mocktail` put back from the guided params, or to My recipes for a submission. On web the page has `robots: { index: false }` and is not in the sitemap. Leaving at any point asks for no confirmation; progress stays saved for resume (AC-12).
- **AC-4 (checklist step)**: The first screen is the checklist, headed "Get ready". It lists every ingredient line with its amount converted to the chosen unit and scaled to `servings` using the existing unit and batch helpers, then its name. Scaling covers every line with no dilution, whatever scope or dilution the page's batch panel had: volume lines multiply by `servings`, counted lines (dashes, each) go through `batchCount`, and a line measured in parts keeps its measure text unscaled (a ratio doesn't scale). When `servings` is above 1 the checklist heading adds "Scaled for {n} servings, no dilution". Units are exactly the recipe page's toggle units, `oz`, `ml`, and `cl` (`CONVERTIBLE_UNITS`). At 1 serving each line reads as the page's ingredient list reads it in that unit (the rule in web's `lineAmountText`, moved into `packages/shared` so both apps use it; an oz line in oz keeps its original measure text). Above 1 serving each line reads exactly as the page's batch panel shows it with scope `everything` and dilution `none`: the shared `computeBatch` with no part size, so volume lines and ranges are scaled and formatted by `formatBatchAmount` and `formatBatchRange`, counted lines by `batchCount` and `batchCountText` with no "≈" volume hint, and shooter shares (an `each` line on a spirit, liqueur, or unclassified ingredient) and part lines keep their measure text. Batch amounts carry the unit code as the batch panel does today. A mocktail's swapped lines follow the same two rules at their adjusted amounts. There is no `l` and no parts view (the Quick Build parts view of spec 0023 is not offered here). A recipe with no volume line shows no unit toggle, as on the page (spec 0035 AC-4). A mocktail lists each swapped line's swap at its adjusted amount, and a line with no swap is named as in spec 0076. An unparsed line or a part line shows its original measure text unchanged in every unit (spec 0035 AC-4). Below the ingredients comes a Glass row when the recipe has a glass (catalog recipes have no ice or garnish fields; those stay in the step text). A submission's lines are keyed by their position in its ingredient list, and its measures go through `parseMeasure`, so the unit toggle works for it too; servings and mocktail never apply to a submission. Every row is a checkbox, and checking is optional: Next is always enabled, and a counter reads "{checked} of {total} ready". An oz, ml, or cl toggle on this screen switches every amount at once. `servings` is fixed inside guided mode.
- **AC-5 (how steps are made)**: The steps come from the instructions text the recipe already serves in the current locale (a version's own instructions, or a submission's). The shared `buildGuidedSteps` splits the text on line breaks, trims each piece, and drops empty ones. When that leaves a single block, it splits that block into sentences at `.`, `!`, `?`, `。`, `！`, `？`, and `।` followed by a space or the end, never inside a number (`1.5`). A piece that is too short is merged into the step before it (or the next, for the first): under 12 characters for Latin, Cyrillic, and Devanagari text, under 4 characters when the piece is mostly Chinese, Japanese, or Korean characters. If fewer than 2 steps result, the composed fallback is used instead: "Add the ingredients to your {shaker, mixing glass, or glass}" (picked by method, or "Combine the ingredients" when the method is unknown), then the method label, the straining, and "Serve in a {glass}", each its own step, each only when it has a value.
- **AC-6 (one step per screen)**: Each step shows its text in the display type scale, "Step {n} of {total}" with a progress bar, and large Back and Next buttons (Back is hidden on the checklist; on the last step Next reads "Finish"). Long text scrolls inside the step, and type follows the device's or browser's text size setting. When the unit isn't `oz`, `servings` is above 1, or the mocktail is on, each step also shows the line "Ingredients and amounts follow your checklist". Step text is never rewritten.
- **AC-7 (other ways to move)**: On mobile a horizontal swipe moves to the next or previous step, except when it starts within 24 points of the left edge (that stays the stack's back gesture). On web, Right arrow or N goes next, Left arrow or P goes back (Space and Enter keep their normal meaning on a focused button), T starts or pauses the timer when the step has one, and Escape closes guided mode (or first closes an open glossary popover). Keys do nothing while focus is in a text field.
- **AC-8 (which step gets the timer)**: A timer is offered only when the method is `shake` or `stir` (a catalog recipe's checked method; for a version, its original's method; a submission has no method, so it gets no timer). It goes on the first step whose text contains a word from the shared shake or stir keyword list for the text's language (for example shake, shaken, agitar, secouer, シェイク, 摇, 흔들), always checked together with the English list, since untranslated catalog text falls back to English. If none matches, it goes on the step before the first step containing a strain or pour keyword, or on the first step when that strain step is step 1, and failing that, on step `ceil(total / 2)`. It never goes on the checklist. In the composed fallback (AC-5) it goes on the method step. One timer per recipe at most. A catalog recipe whose method is null gets no timer even when its text says shake; that is deliberate.
- **AC-9 (timer length)**: The timer's length is read from its step's text, or else the step right after it, when that text names seconds (a number or a range like `10–15`, `10-15`, `10 to 15`, `10～15`, followed by a seconds word for that language, such as seconds, sec, segundos, secondes, 秒, 초, секунд, सेकंड): the top of a range is used, clamped to 3 to 120 seconds. Minutes are not read ("1 minute" uses the default). The seconds word lists and range separators live in the shared keyword tables, one entry per locale (the English list is always included). Otherwise it defaults to 12 seconds for shake and 30 seconds for stir.
- **AC-10 (timer behavior)**: The timer step shows a large "Start {n} s timer" button. A tap starts the countdown; while it runs, a tap pauses and another tap resumes, and a long press (or a separate Reset button, for keyboard and screen reader users) resets it. The countdown is computed from a stored end time, so it stays right if the screen locks or the app goes to the background. Moving to another step keeps it running in a small pill shown on every step, which jumps back to the timer step when tapped. At zero the screen shows a full color change and "Done" (a still color change, with no flashing, when reduced motion is on), a short vibration fires (React Native `Vibration` on mobile, `navigator.vibrate` on web where the browser has it; where it doesn't, such as iOS Safari, only the visual change and the announcement happen), and a polite live announcement says "Timer done". No sound plays, and there is no push or local notification. If the timer ran out while the app was in the background or the tab was hidden, coming back shows the Done state at once with no vibration.
- **AC-11 (keep awake)**: The screen is kept awake automatically for as long as guided mode is open, and released when it closes: `expo-keep-awake` with its own tag on mobile, the Screen Wake Lock API on web, which takes the lock again when the tab becomes visible. Where the browser lacks the API or refuses the lock, a one line note says "Your screen may turn off on its own". There is no toggle, and no other screen is affected.
- **AC-12 (resume)**: The current step index and checked rows are saved on the device (`sessionStorage` on web, `AsyncStorage` on mobile) under a key built from the kind (`recipe` or `submission`), the id, the version id or none, mocktail on or off, and servings. Each entry stores a fingerprint: a hash of the step texts plus, for each checklist line in order, its name and raw measure (before conversion), plus the mocktail picks (the unit is left out). It is saved on every step change and every check or uncheck. On mobile, guided entries older than 2 hours are also deleted when the app starts. On web, two tabs on the same key share nothing (`sessionStorage` is per tab). Opening guided mode with a matching entry less than 2 hours old returns to the saved step with the same rows checked. A fingerprint that differs starts at the checklist with the note "This recipe changed, so we started over". Changing the unit keeps your place. A running timer is not resumed. Reaching Finish deletes the entry, and entries older than 2 hours are deleted when read.
- **AC-13 (finish)**: After the last step a finish screen shows "Ready to serve" with the drink's name. For a catalog recipe or a version, any session (guest or signed in) sees "Log it", which logs a make of the catalog recipe (a version logs its original, AC-14) dated the device's local today through the existing spec 0079 `logMake`. Success turns the button into "Logged {drink}", disabled until Start over (making it again is a new make). A failure shows "Couldn't log {drink}, try again" with the button still active, and the 20 a day limit shows the spec 0079 message. A version whose original is gone or hidden shows no Log it. A submission's finish screen shows no Log it. Every finish screen offers "Back to recipe" (or "Back to My recipes" for a submission) and "Start over".
- **AC-14 (versions and mocktails)**: With `version`, the checklist and steps use that version's lines and instructions, and glass, method, and straining come from the original's `fetchRecipeDetail` (the same read the route already makes for the slug). If that read fails while the version loads, the version still opens with no Glass row and no timer. An unknown id, another user's id, or a version hidden in the current mode is ignored and the original shows, as on the recipe page (spec 0083 AC-6). With `mocktail=1` on a catalog recipe whose mocktail switch would show, the checklist is `buildMocktailVersion` with the carried picks (an invalid or missing pick falls back to the default swap). A result that still has alcohol is labelled "Lower alcohol version" at the top, as in spec 0076. `mocktail` is ignored with a version (the switch is hidden there) and on a recipe with no swaps. Logging a version or a mocktail logs the original recipe's id.
- **AC-15 (states and offline)**: While loading, guided mode shows a skeleton of the checklist. A recipe, version, or submission that doesn't exist or isn't visible shows "We couldn't find this recipe" with a link back. In mocktails only mode (spec 0063), a recipe the recipe page would refuse shows that same unavailable state. A failed load shows "Couldn't load this recipe" with Retry. Once loaded, guided mode needs no network for any step, the checklist, the timer, or resume; only Log it does. On mobile, opening from the recipe screen reuses the cached recipe detail query, so the first step shows without a new fetch.
- **AC-16 (glossary terms, waits on spec 0084)**: Once spec 0084's shared matcher and its popover and sheet exist, technique terms in a catalog recipe's steps are marked with that matcher, in the language `instructions_locale` names. A tap opens the definition in the spec 0084 popover (web) or bottom sheet (mobile) without leaving the step. Version steps, submission steps, composed fallback steps, and the checklist stay plain text (the spec 0084 rule for versions).
- **AC-17 (analytics)**: New builders in the shared `analytics.ts` send `guided_mode_opened` (`kind`: `recipe`, `version`, or `submission`; `variant`: `original` or `mocktail`; `resumed`: boolean; `step_count`; `recipe_id`, the catalog recipe's id, which for a version is its original's, left out for a submission or a version whose original is gone), `guided_mode_completed` (`kind`, `step_count`, `seconds_taken`, `recipe_id` when there is one) when the finish screen shows, and `guided_timer_started` (`method`, `seconds`). `DrinkLoggedSource` gains `guided_mode`, sent by Log it. No step text, ingredient name, or submission content goes in any property.
- **AC-18 (strings and accessibility)**: Every new string is in every web and mobile locale file (all 9). Moving to a step moves focus to its heading on web, and the heading holds "Step {n} of {total}" and the step text, so it is read once with no extra live announcement. On mobile, a polite accessibility announcement reads "Step {n} of {total}" and the step text. Checklist rows are real labelled checkboxes. The timer exposes its remaining seconds and running or paused state, Back, Next, Start, and Close are at least 48 by 48 points, and colors come from the design tokens at the contrast `design.md` requires.

## Decision

**Chosen option**: Option 2: Client side guided mode built from existing data, with shared step logic.

Guided mode is a new route on each app, with all of its non UI logic (step splitting, timer placement and length, the fingerprint, and the resume key) in one pure shared module, reading only the data each recipe kind already serves and storing progress only on the device.

**Implementation skills**: `react-native-best-practices` (`callstackincubator/agent-skills`, `.agents/skills/react-native-best-practices/`) · `nextjs-app-router-patterns` (`wshobson/agents`, `.agents/skills/nextjs-app-router-patterns/`) · `vitest` (`antfu/skills`, `.agents/skills/vitest/`) · `posthog-instrumentation` (`posthog/posthog-for-claude`, `.agents/skills/posthog-instrumentation/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch**:

No database change. Guided mode reads existing data and writes only through the existing spec 0079 `made_it_entries` insert.

Device only state (one entry per resume key, never sent to the server):

| Field | Type | Notes |
|---|---|---|
| key | string, required | `guided:v1:{kind}:{id}:{versionId or none}:{mocktail ? 1 : 0}:{servings or 1}` |
| fingerprint | string, required | `guidedFingerprint(steps, checklistLines, servings, picks)`, a short stable hash (FNV 1a over the joined text) |
| stepIndex | integer, required | 0 is the checklist; clamped to the step count on read |
| checked | readonly string[] | checklist row keys (`ing:{sortOrder}` for catalog and version lines, `ing:{index}` for submission lines, and `glass`) |
| savedAt | ISO timestamp, required | entries older than 2 hours are dropped on read |

Shared types in `packages/shared/src/guidedMode.ts` (pure, no I/O):

| Type | Fields |
|---|---|
| `GuidedSource` | `kind: "recipe" \| "submission"`, `id`, `versionId: string \| null`, `instructions`, `instructionsLanguage`, `method: RecipeMethod \| null`, `straining`, `glass`, `lines` (key, name, raw measure, parsed amount, max amount, unit, `category`, null for submission lines). Mapped from `RecipeDetail` ingredients, `RecipeVersionLine`, or `SubmissionIngredientPayload` (through `parseMeasure`) by one adapter per kind in `guidedMode.ts` |
| `GuidedStep` | `index`, `text`, `composed: boolean`, `timer: { method: "shake" \| "stir"; seconds: number } \| null` |
| `GuidedChecklistRow` | `key`, `label`, `displayAmount: string \| null` |
| `GuidedResume` | the device state above |

**State transitions** (one guided session, held in component state):

`loading → ready(step 0, checklist) → step 1 … step N → finished`, with `loading → not_found | unavailable | error` (`error → loading` on Retry). Back goes to the previous step; Start over goes from `finished` to step 0 and clears checks. Timer: `idle → running → paused → running … → done`, and Reset goes from any state back to `idle`. The timer lives outside the step state, so it survives moving between steps.

**API surface** (all existing reads and the one existing write; nothing new on the server):

| Surface | Kind | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `fetchRecipeDetail` (shared, `fetch_recipe_detail`) | RPC read | `id`, `locale` | lines, instructions, `instructions_locale` (once 0084 lands), method, straining (returned by the RPC today but not mapped: task 1 adds it to `RecipeDetail`), glass, mocktail swaps, alcoholic status. Catalog recipes have no ice or garnish columns | any session | not found → null |
| `fetchRecipeVersion` (shared, `fetch_recipe_version`) | RPC read | `id`, `locale`, `mocktailsOnly` | lines, instructions, `recipeId`, `originalVisible` | owner only | null → ignore, show original |
| `fetchMyRecipeSubmission` (shared, `fetch_my_recipe_submission`) | RPC read | `id` | name, instructions, ingredients (name, measure), glass, locale, status | the author, non anonymous | `not_found` → null |
| `logMake` (shared, `made_it_entries` insert) | table insert | client `id`, `recipeId`, `madeOn` | the entry | any session | `made_it_limit`, network |
| `buildGuidedSteps(source)` | pure | `GuidedSource` | `readonly GuidedStep[]` | n/a | none (always at least 1 step) |
| `buildGuidedChecklist(lines, unit, servings, mocktail, locale)` | pure | lines, unit, servings, mocktail version, locale | `readonly GuidedChecklistRow[]` | n/a | none |
| `parseGuidedParams(query)` | pure | raw query or route params | `{ unit, servings, versionId, mocktail, picks }` with bad values dropped (`unit` outside `CONVERTIBLE_UNITS`, `parts` included, reads as `oz`) | n/a | none |
| `guidedFingerprint`, `guidedResumeKey`, `readGuidedResume(raw, now)` | pure | as named | string, or `GuidedResume \| null` | n/a | corrupt JSON → null |
| Web routes | page | `[slug]` + query; `[id]` | the guided screen | page level as the recipe page | AC-15 states |
| Mobile screens `recipe/[id]/make`, `my-recipes/[id]/make` | stack screen | route params as on web | the guided screen | as above | AC-15 states |

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Open from recipe page | current unit | `toggleUnit` state (`ConvertibleUnit`: `oz`, `ml`, `cl`) in `apps/web/src/recipes/recipe-measures.tsx` (and its mobile equivalent), read at tap time |
| Checklist | unit options | `CONVERTIBLE_UNITS` from `units.ts`, the same three the recipe page toggle offers |
| Open from recipe page | servings | the batch panel's validated servings (`validateServings`), sent only when above 1 |
| Open from recipe page | version id | spec 0083 `?version` (web) or `version` route param (mobile) |
| Open from recipe page | mocktail on, picks | `?mocktail=1` (spec 0076) and `MocktailPicks` from the mocktail provider, encoded as `picks=lineKey:substituteId,…` |
| Checklist | converted, scaled amounts | at 1 serving, the `lineAmountText` rule (moved into `packages/shared`); above 1, `computeBatch` with scope `everything`, dilution `none`, no part size (`formatBatchAmount`, `formatBatchRange`, `batchCount`, `batchCountText`); submission measures parsed first through `parseMeasure` |
| Checklist | mocktail lines | `buildMocktailVersion({ ingredients, picks })` over `fetch_recipe_detail`'s swaps |
| Checklist | glass | `recipes.glass` (a version's from its original's `fetchRecipeDetail`; a submission's from the submission) |
| Checklist | scaling rule | every line, no dilution, counted lines through `batchCount`; part lines and shooter shares keep their measure text (`computeBatch`'s own rules, using each line's `category`) (AC-4) |
| Composed fallback, timer fallback | straining | `fetch_recipe_detail.straining`, newly mapped into `RecipeDetail` |
| Steps | step text | the served `instructions` (catalog in the current locale, a version's, or a submission's) through `buildGuidedSteps` |
| Steps | text language (keywords, glossary) | `instructions_locale` from spec 0084 when present; until then the UI locale for catalog text; a submission's own `locale`; a version's: the UI locale. Keyword matching always adds the English lists |
| Composed fallback | method label | `toRecipeMethod` plus the existing translated method labels (`quickBuildMethodText`) |
| Timer | method | catalog `method` column (a version uses its original's; a submission has none) |
| Timer | seconds | parsed from the timer step's text (AC-9), else the constants `GUIDED_DEFAULT_SECONDS = { shake: 12, stir: 30 }` in `guidedMode.ts` |
| Timer | end time | `Date.now()` at Start plus remaining milliseconds, held in component state |
| Resume | saved state | device storage under `guidedResumeKey` (AC-12) |
| "Continue making (step n)" | n | `readGuidedResume` on the recipe page for the same key and fingerprint inputs |
| Log it | `recipeId` | the catalog recipe id; for a version, `RecipeVersionDetail.recipeId` (hidden when null or `originalVisible` is false) |
| Log it | `madeOn` | `localDateString(new Date())` from `recipeJournal.ts` |
| Log it | entry `id` | `crypto.randomUUID()` on web, `expo-crypto` on mobile, as spec 0079 does |
| Analytics | `seconds_taken` | finish time minus the time step 0 first showed in this session, rounded to whole seconds |

**Key invariants**:
- Guided mode never changes step text. Amounts are only converted and scaled in the checklist.
- `buildGuidedSteps` always returns at least one step and is deterministic for the same input (the fingerprint depends on it).
- At most one timer per recipe, and only for `shake` or `stir`.
- Resume entries never leave the device and never hold anything beyond the fields above.
- Only Log it writes to the server, and only through `logMake`, so every spec 0079 rule (RLS, the 20 a day limit, date bounds) applies as is.
- The keep awake lock is held only while a guided screen is mounted.

**Security model**:
- Catalog recipes: any session, the same reads as the recipe page. Mocktails only mode refuses what the recipe page refuses.
- Versions: owner only through `fetch_recipe_version`; anyone else's id is ignored and the original shows.
- Submissions: only the author, through `fetch_my_recipe_submission` (which already refuses anyone else and anonymous sessions). Web's `/my-recipes` layout already gates signed out and guest sessions.
- Logging: spec 0079's owner only RLS and column grants; the user id is never sent.
- No new personal data. Resume state is local, stores no free text from the user, and is keyed only by ids.
- Analytics carry ids and counts only, never content.

**Configuration required**: none. No new env vars, secrets, or dependencies (`expo-keep-awake` and React Native `Vibration` are already in the mobile app; Screen Wake Lock is already used by web Quick Build).

**Critical test scenarios**:
- Happy path: open a shake recipe from the web recipe page in ml with 4 servings, tick 2 rows, walk every step, start the timer on the shake step (length read from "10–15 seconds" as 15), finish, Log it, and see the entry on the made it history, verifies **AC-1**, **AC-4**, **AC-6**, **AC-8**, **AC-9**, **AC-10**, **AC-13**.
- Splitting: a one paragraph TheCocktailDB text splits into sentences without breaking "1.5 oz"; "Mix it as a ordinary drink." falls back to composed steps, verifies **AC-5**.
- Resume: leave on step 3, come back within 2 hours and land on step 3 with the same checks; edit the version, reopen, and see the "This recipe changed" note at the checklist, verifies **AC-12**.
- Failure: Log it while offline shows the retry message and keeps the button; the 21st log that day shows the limit message, verifies **AC-13**, **AC-15**.
- Access: another user's version id shows the original; another user's submission id shows not found; an alcoholic recipe in mocktails only mode shows the unavailable state, verifies **AC-2**, **AC-14**, **AC-15**.
- Device: on mobile the screen does not lock during a 2 minute session, and the timer is still right after backgrounding for 20 seconds, verifies **AC-10**, **AC-11**.

## Build plan

Tracer Bullet: one real catalog recipe goes through the whole pipe on web first (shared logic, route, checklist, steps, finish, log), then each segment thickens, then mobile, then the extra recipe kinds, then the glossary once spec 0084 exists. No migration in any slice.

1. **Thin thread on web.** Map `straining` into `RecipeDetail` in `recipes.ts`; shared `guidedMode.ts` with the per kind source adapters, `buildGuidedSteps` (line and sentence split, short piece merge, composed fallback), `buildGuidedChecklist` (with web's `lineAmountText` rule moved into `packages/shared` and the web ingredient list switched to it, and `computeBatch` for servings above 1), `parseGuidedParams`, and unit tests beside it; the web route `apps/web/src/app/[locale]/recipes/[slug]/make/page.tsx` (noindex, client screen in `apps/web/src/guided-mode/`) reading `fetchRecipeDetail` through TanStack Query; the "Make it step by step" button above the ingredient list carrying `unit` and `servings`; checklist with optional checks, counter, and unit toggle; one step per screen with Back, Next, progress, and the text amount hint; Close; finish screen with Log it through `logMake`; loading, not found, unavailable, and error states. Satisfies **AC-1**, **AC-3**, **AC-4**, **AC-5**, **AC-6**, **AC-13**, **AC-15**.
2. **Timer and keep awake on web.** Shared keyword tables for all 9 locales (shake, stir, strain, pour, seconds words), `findTimerStep`, `parseStepSeconds`, and defaults with tests; the timer component with end time math, pause, reset, the running pill, the done state, `navigator.vibrate`, and reduced motion; Wake Lock taken again on visibility and the unsupported note (reusing the Quick Build web wake lock code, moved to a shared web hook if it isn't one yet); keyboard keys. Satisfies **AC-7**, **AC-8**, **AC-9**, **AC-10**, **AC-11**.
3. **Resume, versions, and mocktails on web.** `guidedFingerprint`, `guidedResumeKey`, `readGuidedResume` with tests; `sessionStorage` save and read; "Continue making (step n)" on the recipe page; `version` through `fetchRecipeVersion` plus the original's glass, method, and straining from `fetchRecipeDetail`, and Log it rules for a missing original; `mocktail=1` and `picks` through `buildMocktailVersion`, with the lower alcohol label. Satisfies **AC-1**, **AC-12**, **AC-13**, **AC-14**.
4. **Mobile parity.** `apps/mobile/src/guided-mode/` and the `recipe/[id]/make` stack screen on the stack navigation from spec 0102, reusing the cached detail query; the button on the recipe screen with the same params; checklist, steps, swipe (clear of the left edge), timer with React Native `Vibration`, `expo-keep-awake` with its own tag, `AsyncStorage` resume, versions, and mocktails. Satisfies **AC-1**, **AC-3** to **AC-15** on mobile.
5. **Submissions on both apps.** `/my-recipes/[id]/make` on web and `my-recipes/[id]/make` on mobile through `fetchMyRecipeSubmission`; measures through `parseMeasure`; "Make it" on pending and rejected rows; finish with no Log it and "Back to My recipes"; no timer. Satisfies **AC-2**, **AC-13**, **AC-15**.
6. **Finish.** Analytics builders and events (including the `guided_mode` drink logged source), strings in every locale on both apps, the accessibility pass (focus, announcements, checkbox labels, timer state, target sizes), and integration checks of the access rules. Satisfies **AC-17**, **AC-18**, **AC-14**, **AC-15**.
7. **Glossary terms (waits on spec 0084).** When spec 0084's `glossary.ts` matcher, `instructions_locale`, and the popover and sheet are built, mark terms in catalog steps on both apps and switch the keyword language source to `instructions_locale`. If spec 0084 isn't built when you reach this task, leave it open; the rest of the feature can still be marked done. Satisfies **AC-16**.

## Consequences

**Positive**:
- Every recipe gets a guided flow on day one with no migration, no backfill, and no translation job.
- All step, timer, and resume logic lives once in `packages/shared` as pure functions, so web and mobile can't drift and it is all unit testable.
- Reuses Quick Build's keep awake work, spec 0079's log, and spec 0076 and 0083's switches, so guided mode always shows what the recipe page showed.

**Negative / tradeoffs**:
- Steps are only as good as the instructions text. Old one paragraph rows split by sentence can give awkward steps, and the text's own amounts stay in oz while the checklist is in ml (the hint line covers this, it doesn't fix it).
- Keyword tables in 9 languages will miss some phrasings, so the timer sometimes lands on the fallback step. They need a little upkeep when the catalog text changes style.
- Resume is per device (and per tab on web), so it doesn't follow you from phone to laptop.
- `picks` in the URL makes guided links longer and ties them to the mocktail line keys; a change to those keys breaks old links (they fall back to the default swaps, never an error).

**Neutral**:
- Web gets two new noindex routes; mobile gets two new stack screens.
- The recipe page needs read access to its unit and servings state at tap time, which may mean lifting state out of `recipe-measures.tsx` and `batch-panel.tsx` a little.

## Follow-up

- [ ] Task 7 depends on spec 0084 (feature 108), which isn't built yet.
- [ ] Consider a "Make it" entry on the standalone version view (`/saved/versions/[id]`) for versions whose original is gone; out of scope here.
- [ ] Guided mode for bar house recipes is deliberately left to Quick Build (spec 0023); revisit only if bartenders ask for it.
- [ ] If the split steps prove poor for old catalog rows, a later spec could store cleaned steps (the option set aside in rationale.md).
