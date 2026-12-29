# 0108. Mobile hardcoded strings sweep

**Date**: 2026-12-28
**Status**: Proposed

## Summary

About 226 English strings on mobile screens never go through i18next (the translation library), so a Japanese or Russian user still sees "Working solo", "Retry", or "Batch this recipe". This spec first adds a test that fails on any untranslated text in a mobile screen file, starting from a checked in list of today's offenders. Then it moves every string into all nine locale files, slice by slice, until the list is empty. The screens in spec 0060's store screenshots go first, because feature 82's localized captures wait on them.

## Context

Mobile has had i18next since spec 0020, and `apps/mobile/AGENTS.md` says every user facing string goes through it, with the key in all nine locale files (`en`, `es`, `pt`, `fr`, `ru`, `hi`, `ja`, `ko`, `zh`). Nothing enforces that rule. A parse of `apps/mobile/src` with the TypeScript compiler on 2026-12-28 found 226 untranslated strings in 40 files: about 126 JSX text nodes (text written directly between tags) and about 100 string props (`label` 42, `title` 40, `placeholder` 15, accessibility props 3). The inventory is below.

The gap is real and visible. `app/service.tsx` renders "Working solo", "Current menu", "86 list", and "Couldn't load this bar". `drink-ideas/drink-ideas-section.tsx` renders "Something new" and "Couldn't generate an idea", even though `common.somethingWentWrong` and `common.retry` already exist. Screen readers read untranslated `accessibilityLabel` text in English too.

Two features depend on this. Feature 82 (spec 0060, store screenshots) cannot capture its six locale sets until the screens in those shots read correctly in each language. The Nov 28 code review (finding I-06) also asked for a test that fails when JSX text isn't wrapped in `t()`. The scope row says the test should mirror "the web i18n review test", but no such web test exists. The only web i18n tests (`chineseStrings.test.ts`, `koreanStrings.test.ts`) check catalog content, not JSX. So this test is new on both apps, and web has the same unguarded gap.

Existing guards already cover the catalogs. `apps/mobile/src/i18n/locales.test.ts` fails when a locale lacks a key family `en.json` has. `placeholderMessages.test.ts` (spec 0047 AC-12) fails when a message with a non `count` placeholder is not on the reviewed list. Chinese and Korean character scans run on `zh.json` and `ko.json`. So the gap is that nothing finds text that never reaches a catalog at all, and with 40 files spread across many features, any fix without a guard would slowly regress.

### Inventory (2026-12-28, untranslated strings per file)

| File (under `apps/mobile/src`) | Count | File | Count |
| --- | --- | --- | --- |
| `app/service.tsx` | 22 | `app/bartender-build/[kind]/[id].tsx` | 5 |
| `app/bar-recipe-form.tsx` | 20 | `app/learn/[category]/index.tsx` | 5 |
| `comments/comment-section.tsx` | 16 | `app/quizzes/index.tsx` | 5 |
| `shopping-list/shopping-list-section.tsx` | 14 | `app/recipe/[id]/more-like-this.tsx` | 5 |
| `drink-ideas/drink-ideas-section.tsx` | 12 | `homepage/drink-ideas-carousel.tsx` | 5 |
| `app/quizzes/[id].tsx` | 11 | `recipes/batch-result-lines.tsx` | 5 |
| `comments/photo-draft-field.tsx` | 10 | `app/learn/[category]/[id].tsx` | 4 |
| `app/bartender-search.tsx` | 8 | `app/recipe/[id]/index.tsx` | 4 |
| `app/favorites.tsx` | 8 | `app/learn/index.tsx` | 3 |
| `app/popular.tsx` | 8 | `comments/comment-photo-thumbnails.tsx` | 3 |
| `recipes/batch-panel.tsx` | 7 | `drink-ideas/generated-recipe-card.tsx` | 3 |
| `app/bar-invite-accept.tsx` | 6 | `app/(tabs)/index.tsx` | 2 |
| `app/bar-invite.tsx` | 6 | `app/auth/callback.tsx` | 2 |
| `recipe-recommendations/recommendations-section.tsx` | 6 | `app/auth/reset-password.tsx` | 2 |
| `app/(tabs)/search.tsx` | 5 | `homepage/recently-viewed-carousel.tsx` | 2 |
| `homepage/recommendations-carousel.tsx` | 2 | `recipes/ingredient-list.tsx` | 2 |
| `homepage/carousel.tsx`, `homepage/drink-of-the-day-hero.tsx`, `mocktails/recipe-mocktails-gate.tsx`, `quizzes/quiz-explanation.tsx`, `ratings/recipe-rating.tsx`, `recipe-versions/*` | 1 each | | |

This first count used a fixed prop list and missed Alert and screen option strings. The guard test's own first run is the authoritative baseline.

## Requirements

**User stories**:
- As a mobile user who reads Japanese (or any of the nine languages), I want every label, button, empty state, error, and screen reader label in my language, so the app doesn't switch to English halfway through a screen.
- As the developer, I want a test that fails the moment someone writes English straight into a mobile screen, so the sweep stays done.
- As the store listing owner (feature 82), I want the six screenshot screens fully translated first, so localized captures can start.

**Acceptance criteria**:

- **AC-1**: A vitest test, `apps/mobile/src/i18n/no-hardcoded-strings.test.ts`, parses every `.tsx` file under `apps/mobile/src` except `*.test.tsx` and anything under `__tests__/` or `__mocks__/`, using `ts.createSourceFile` (syntax only, no type checker). It finds the source folder from `import.meta.url`, not the working directory, because vitest runs from the repo root. It fails if it scans fewer than 100 files, so a broken finder can't pass silently. It reports a violation for each "string leaf" with a letter (Unicode `\p{L}`, so any script counts) found in these places:
  - (a) JSX text.
  - (b) A JSX child expression (`{"Retry"}`).
  - (c) A JSX attribute in `USER_FACING_PROPS`, one constant in the test. It starts with `title`, `label`, `placeholder`, `accessibilityLabel`, `accessibilityHint`, `aria-label`, `alt`, `subtitle`, `description`, `message`, `emptyText`, `actionLabel`. The build adds every text prop the `components/` define (for example `Input.label`, `Select.label`, `SegmentedControl.label`, `Spinner.label`, `EmptyState.title`, `HintRow.title`).
  - (d) Any object literal property in a `.tsx` file whose name is in `USER_FACING_PROPS`, `headerTitle`, `headerBackTitle`, or `tabBarLabel`. This catches screen options, `options={[{ label: "Hot" }]}`, and module level tab or option arrays.
  - (e) The first or second argument of `Alert.alert` or `Alert.prompt`, the `text` of a button object in their buttons array, the first argument of `ToastAndroid.show`, and the `message` and `title` of the `Share.share` content object.

  A "string leaf" is a string literal or template literal. The finder looks through conditionals (`a ? "Yes" : "No"`), `||`, `??`, `&&`, binary `+`, parentheses, and `as`/`satisfies`, and checks each leaf by the same rule. A string passed through a plain variable (`const L = "Retry"; <Text>{L}</Text>`) is not traced. That gap is accepted (see Consequences). Each violation prints as `path:line  "text"`.
- **AC-1a**: A second check fails when a props type in `apps/mobile/src/components/**/*.tsx` has a `string` (or `string | undefined`) prop whose name matches `/(label|title|text|hint|placeholder|message|description)$/i` and is in neither `USER_FACING_PROPS` nor an `IGNORED_PROPS` set (each ignored entry has a one line reason, for example `testID`). This keeps the prop list current.
- **AC-1b**: Text is normalized before matching or storing. JSX text is trimmed, with each run of whitespace collapsed to one space. A template literal is stored as its fixed parts joined with `{}` where each `${}` value goes (`` `Hi ${name}` `` becomes `Hi {}`). Paths are stored relative to `apps/mobile/src` with forward slashes (`split(path.sep).join("/")`), so Windows and CI produce the same baseline.
- **AC-2**: Text with no letter (digits, `·`, `×`, `%`, `→`, emoji) always passes. Any other text passes only if it matches an `EXEMPT` entry in the test file: `{ text, file?, reason }`, applying to every file when `file` is left out. It is seeded with `Cocktailist` (the brand name). No inline disable comment is honored. The test also fails when an `EXEMPT` entry matches no source text (a stale exemption).
- **AC-3**: The test lands with a checked in baseline, `apps/mobile/src/i18n/hardcoded-strings-baseline.json`, listing every current violation as `{ file, text }`. It has no line numbers, so unrelated edits don't churn it. It is sorted by file then text and written one entry per line, so git merges two slices' deletions cleanly. Matching counts occurrences per `file + text`: having more copies of a key in the source than the baseline lists fails the test (a new literal), and having fewer also fails (a fixed entry left behind), so each slice must delete what it fixed. Running with `UPDATE_BASELINE=1` writes the file, and it refuses to run (it throws) when the result would add any entry to a baseline that already exists. The known blind spot: swapping a fixed string for a new literal with the exact same text in the same file nets to zero and passes.
- **AC-4**: When the feature is done, the baseline file is deleted, the test reads an empty baseline when the file is absent, and the test passes. No JSX text or guarded prop literal remains on mobile.
- **AC-5**: User visible English built outside JSX is swept by hand and translated: strings in `.ts` files under `apps/mobile/src` that end up on screen (thrown or returned error messages shown to the user, toast and notification text, share sheet text, `Alert` text built in helpers). The sweep's grep results are listed in the slice PR, and each hit is either moved to `t()` (or returns a key that the caller translates) or marked as not user visible with a reason.
- **AC-6**: Every new key exists in all nine mobile locale files (`locales.test.ts` key parity passes). Keys go under the feature's existing namespace (`service.workingSolo`, `batch.title`). New namespaces are added only where a feature has none (for example `learn`, `quizzes`, `shoppingList`, `barInvite`, `auth`). A string used on several screens reuses or joins `common` (for example `common.retry`, `common.somethingWentWrong`, a new `common.loading`). No key is created twice for the same English meaning in the same namespace. Before adding a key, search `en.json` for an existing value with the same English text and meaning, and reuse it.
- **AC-7**: Strings with values inside use i18next interpolation (`{{name}}`) and the existing plural forms (`_one`, `_other`, plus `_few` and `_many` where `ru` needs them), never concatenation of translated pieces. Numbers shown inside them use the locale aware formatting from spec 0055. Any new message with a non `count` placeholder is added to `placeholderMessages.ts`, and its `ru` wording follows spec 0047 AC-12 (the value stands alone as a label).
- **AC-8**: The translations follow each locale's spec (0045 to 0052) for glossary terms, register, and character rules. A second model pass reviews every new `ja`, `zh`, and `ko` string against its spec, and its findings are fixed before the slice merges. The findings and how each was resolved go in the slice's PR description. The Chinese and Korean catalog scans pass.
- **AC-9**: On the Android emulator, the screens in spec 0060's six shots show no English (other than `EXEMPT` text) in all nine locales, and every other swept screen shows none in `ru` and `ja`. No text is clipped or overlaps. Overflow found there is fixed by letting text wrap (removing a fixed width, or allowing more lines), never by truncating the translation.
- **AC-10**: The first sweep slice covers every string on spec 0060's shot screens (home with drink ideas, search, recipe detail, batch panel, learn, plus the age gate, sign in, and language picker the capture flow passes through). The slice PR lists each of spec 0060's six shots with the source files it renders, read from `capture-all.yaml` and the shot list in spec 0060. Feature 82's six locale task can start once that slice merges.
- **AC-11**: Each slice ships to installed apps by hand after it merges, with `eas update --channel production` from `apps/mobile` on the current runtime. Nothing is published to the `screenshots` channel, which feature 82 builds separately. No native build is needed, because the change is JS and JSON only.

## Options considered

### Option 1: Vitest AST guard with a shrinking baseline, then sliced sweep

A test parses each screen file with the TypeScript compiler and fails on untranslated text. It starts from a baseline list of today's violations, so new ones fail at once, and each slice of the sweep removes its entries until the list is gone.

**Pros**:
- Blocks new literals from day one, while the old ones are fixed in reviewable slices.
- Runs in `pnpm test` and CI with no new dependency (`typescript` is already installed).
- Exact control over what counts as user facing (Alert, screen options, the app's own component props).

**Cons**:
- A custom test to maintain. A new text prop on a component has to be added to its list, or literals passed to it slip through.
- Doesn't show errors in the editor as you type, only when tests run.

### Option 2: ESLint rule (`eslint-plugin-i18next` `no-literal-string`)

Add the community lint rule to `apps/mobile/eslint.config.js` and fix what it reports.

**Pros**:
- Feedback in the editor and in `expo lint`, which the pre commit hook already runs.
- Maintained by others, with configurable JSX and attribute modes.

**Cons**:
- A new dependency in a flat config owned by `eslint-config-expo`.
- Its attribute mode is noisy on React Native (`testID`, `variant`, `style` keys, route names), so it needs a long ignore list. It has no simple "baseline of known violations" mode, so 226 errors either block every commit or need per line disables, which AC-2 rules out.

### Option 3: Sweep everything, then add the guard

Do one large pass over all 40 files, then add a test with no baseline.

**Pros**:
- No baseline file to manage.
- Simplest to plan.

**Cons**:
- One very large PR touching many features and nine catalogs, which is hard to review and to translate well.
- New literals can land during the sweep, and feature 82 waits for the whole pass instead of the first slice.

## Decision

**Chosen option**: Option 1: Vitest AST guard with a shrinking baseline, then sliced sweep

Land `no-hardcoded-strings.test.ts` with a baseline of today's violations first, then sweep the screens in slices (shot screens first), deleting baseline entries as you go, until the baseline file is gone.

**Implementation skills**: `vitest` (`antfu/skills`, `.claude/skills/vitest/`) · `react-native-best-practices` (`callstackincubator/agent-skills`, `.claude/skills/react-native-best-practices/`)

## Rationale

The real risk here is regression, not the one time effort. Forty files across a dozen features means the sweep takes several PRs, and other features keep landing on mobile meanwhile. A guard that only turns on at the end (Option 3) leaves that window open. A guard that turns on fully at the start would fail on 226 known strings. The baseline resolves both: new literals fail today, known ones are tracked by name, and the "entry no longer matches" rule makes each slice delete what it fixed, so the list can only shrink.

A vitest test over an ESLint rule because the definition of "user facing" here is app specific: React Native's `Alert.alert`, Expo Router screen options, and this app's own `Input`, `Spinner`, and `EmptyState` props. A short AST walk names exactly those, with no ignore list for `testID` and style keys, and it has a natural baseline. The cost is that the prop list must be kept current, which is why AC-1 keeps it as one constant beside the test. The ESLint plugin is noted as a follow up if editor feedback turns out to matter.

The `.ts` strings are swept once by hand (AC-5) instead of guarded, because a guard over every string literal in `.ts` files would mostly flag translation keys, routes, and query names, and the exemption list would bury the real hits. Alert and screen options are guarded because those are how English most commonly reaches the screen outside JSX in an Expo app.

## Feature design

**Data model sketch**: No database change. The only new data is two files: the baseline JSON (`readonly { file: string; text: string }[]`, sorted by file then text) and new keys in the nine `apps/mobile/src/i18n/locales/*.json` files.

**API surface**: No endpoint. The test's surface:

| Piece | Input | Output | Failure |
| --- | --- | --- | --- |
| `findHardcodedStrings(path, source)` (pure, in the test file or a sibling `hardcodedStrings.ts`) | file path, source text | `readonly { file, line, text }[]` | none, returns an empty list |
| Test "no new hardcoded strings" | all `.tsx` under `apps/mobile/src`, baseline, `EXEMPT` | pass, or a list of new violations | fails with `path:line  "text"` per item |
| Test "baseline has no fixed entries" | same | pass, or the stale entries | fails, telling you to delete them |
| Test "no stale exemptions" | `EXEMPT`, all sources | pass, or unused entries | fails |
| Test "the finder catches each kind" | small inline fixtures for AC-1 (a) to (e) and AC-2 | expected violations | guards the finder itself |

**Value sourcing**:

| Action | Value produced / displayed | Source |
| --- | --- | --- |
| Screen renders a label | translated text | `t("<namespace>.<key>")` from `useTranslation()`, resolved from `locales/<active>.json`, falling back to `en` (`fallbackLng: DEFAULT_LOCALE` in `i18n/index.ts`) |
| Screen renders a count or name in text | interpolated value | the component's own prop or query data, passed as `t(key, { count, name })` |
| Number inside a string | formatted number | spec 0055's locale aware formatter, formatted before interpolation |
| Guard decides "user facing prop" | prop name list | the `USER_FACING_PROPS` constant in the test (AC-1 c) |
| Guard decides "allowed text" | exemption | the `EXEMPT` constant (AC-2), or no letter in the text |
| Guard decides "known violation" | baseline entry | `hardcoded-strings-baseline.json` (AC-3), empty when absent (AC-4) |
| Translation for each locale | text in `es` to `zh` | written in the slice from the English text plus the screen it appears on, under specs 0045 to 0052 (AC-8) |

**Key invariants**:
- The baseline only shrinks: a slice may remove entries, never add them. Regenerating it to hide a new literal is a review blocker.
- `en.json` is the source for every key, and the other eight files carry the same key families.
- No translated sentence is built by joining translated fragments.
- Text from the database (recipe names, ingredient names, glossary entries, AI drink idea text) is not this sweep's job and is never a literal in source, so the guard does not see it.

**Security model**: Not applicable. No data access or permission changes.

**Configuration required**: None.

**Critical test scenarios**:
- Happy path: after slice 2, every shot screen in `ja` shows Japanese only, and the guard passes with the remaining baseline, verifies **AC-9**, **AC-10**
- New literal: add `<Text>Hello</Text>` to any screen, and the guard fails naming that file and line, verifies **AC-1**, **AC-3**
- Fixed entry left in the baseline: translate one string without removing its entry, and the guard fails telling you to delete it, verifies **AC-3**
- Each finder kind: fixtures for JSX text, `{"x"}` child, `label="x"`, `options={[{ label: "x" }]}`, `Alert.alert("x")`, `Share.share({ message: "x" })`, `{ headerTitle: "x" }`, `{c ? "Yes" : "No"}`, `{a ?? "x"}`, `{"Hi " + name}`, a CJK literal, and `"·"` (passes), verifies **AC-1**, **AC-2**
- Normalization: multi line JSX text and `` `Hi ${name}` `` store as `Hi {}`, and a Windows style path stores with forward slashes, verifies **AC-1b**
- Prop list drift: a fixture props type with an unlisted `footerText: string` fails, verifies **AC-1a**
- Baseline writer: `UPDATE_BASELINE=1` with a new literal present throws instead of adding it, verifies **AC-3**
- Stale exemption: an `EXEMPT` entry no source uses fails, verifies **AC-2**
- Key parity: a key added to `en.json` only fails `locales.test.ts`, verifies **AC-6**
- Russian overflow: the batch panel and service screen in `ru` wrap without clipping, verifies **AC-9**

## Build plan

The project builds with Tracer Bullet. Here the thin thread is the guard plus one real screen fixed end to end in all nine languages and shipped. Each later slice thickens it by a set of features.

1. Thin thread, guard and one screen: write `findHardcodedStrings` with its fixture tests (every AC-1 place, the expression cases, normalization, a CJK literal, `"·"` passing), the `USER_FACING_PROPS`, `IGNORED_PROPS`, and `EXEMPT` constants, the AC-1a props check, and the `UPDATE_BASELINE=1` writer, then generate `hardcoded-strings-baseline.json` from its first run. Then fix `drink-ideas/drink-ideas-section.tsx` end to end (reuse `common.retry` and `common.somethingWentWrong`, add `drinkIdeas` keys in all nine locales, second pass on `ja`/`zh`/`ko`), delete its baseline entries, check it on the emulator in `ja` and `ru`, and ship it as an EAS Update. Satisfies **AC-1**, **AC-1a**, **AC-1b**, **AC-2**, **AC-3**, **AC-6**, **AC-8**, **AC-11**
2. Shot screens: everything on spec 0060's six shots and the capture path: `app/(tabs)/index.tsx`, the `homepage/` carousels and hero, `drink-ideas/generated-recipe-card.tsx`, `app/(tabs)/search.tsx`, `app/recipe/[id]/index.tsx`, `app/recipe/[id]/more-like-this.tsx`, `recipes/batch-panel.tsx`, `recipes/batch-result-lines.tsx`, `recipes/ingredient-list.tsx`, `recipe-recommendations/`, `ratings/`, `mocktails/`, `app/learn/`, plus any age gate, sign in, and language picker strings the first guard run finds. Emulator check of the shot screens in all nine locales. Ship. Then tell feature 82 its locale task can start. Satisfies **AC-6**, **AC-7**, **AC-8**, **AC-9**, **AC-10**, **AC-11**
3. Heavy screens: `app/service.tsx`, `app/bar-recipe-form.tsx`, `app/bar-invite.tsx`, `app/bar-invite-accept.tsx`, `app/bartender-search.tsx`, `app/bartender-build/`, `shopping-list/`. Emulator check in `ru` and `ja`. Ship. Satisfies **AC-6**, **AC-7**, **AC-8**, **AC-9**, **AC-11**
4. Remaining screens: `comments/` (including photo draft and thumbnails), `app/quizzes/`, `quizzes/`, `app/favorites.tsx`, `app/popular.tsx`, `app/auth/`, `recipe-versions/`, and anything else left in the baseline. Delete the baseline file and confirm the guard passes with none. Emulator check in `ru` and `ja`. Ship. Satisfies **AC-4**, **AC-6**, **AC-7**, **AC-8**, **AC-9**, **AC-11**
5. Hand sweep of `.ts` strings: grep `apps/mobile/src/**/*.ts` (not tests) for English that reaches the screen (error messages, toasts, notifications, share text, Alert helpers), list the hits in the PR, translate or justify each, and ship. Satisfies **AC-5**, **AC-6**, **AC-8**, **AC-11**

Tasks 3, 4, and 5 are independent of each other once task 2 lands. If two slices run in parallel, expect baseline JSON merge conflicts; resolve them by keeping only the entries still present in both branches.

## Consequences

**Positive**:
- Every mobile screen reads in the user's language, including what screen readers announce.
- New English literals fail in CI from the first slice on, so this becomes a one time cost.
- Feature 82 is unblocked after slice 2, not after the whole sweep.

**Negative / tradeoffs**:
- About 226 strings times eight languages of new translation, with a second model pass on three of them, which is real review effort per slice.
- The guard only knows the props in its list. AC-1a catches a new text prop in `components/`, but a text prop on a component defined elsewhere (inside a feature folder) still needs adding by hand.
- A string held in a plain variable or constant and then rendered is not traced, so `const L = "Retry"` slips through. Object literal properties with a guarded name are still caught (AC-1 d).
- Line free matching means swapping a fixed string for a new literal with the same text in the same file passes unnoticed (AC-3).
- Strings built in `.ts` files are swept once but not guarded, so they can regress.
- Longer `ru` and `hi` text may force small layout changes on dense screens (service, batch panel).
- The baseline JSON is a merge conflict magnet while slices run at the same time.

**Neutral**:
- Web is not covered and has no equivalent guard (see Follow-up).
- Database content stays under its own translation features (catalog translation, spec 0091 aliases, glossary).
- The scope row's "mirroring the web i18n review test" points at a test that doesn't exist. This spec defines the mobile guard from scratch.

## Migration plan

**Strategy**: Incremental, one EAS Update per slice on the current runtime (no feature flag, since every change is a text swap behind the existing `en` fallback).
**Phases**:
1. Slice 1 lands the guard and baseline plus one screen. From here on, new literals fail CI.
2. Slices 2 to 5 each translate a set of screens, delete their baseline entries, and ship.
3. Slice 4 deletes the baseline file, so the guard runs with no known exceptions.
**Rollback**: Revert the slice's commit and publish an EAS Update with the reverted bundle (or roll back the update in EAS). A missing key falls back to English through `fallbackLng`, so a bad catalog never shows a raw key.
**Risks**: A translation that reads wrong in one locale (caught by the second pass on `ja`, `zh`, and `ko` and the emulator check); a layout that clips in `ru` or `hi` on a screen not checked in those locales; baseline merge conflicts between parallel slices.

## Follow-up

- [x] A web equivalent of this guard (JSX text and string props in `apps/web/src`, next-intl `t()`), enrolled as feature 160. The finder could move to `packages/shared` once both apps use it.
- [x] (On the Deferred list.) If editor feedback is wanted later, consider `eslint-plugin-i18next` alongside the test, configured to match `USER_FACING_PROPS`.
- [x] Update feature 83's scope row (done): the "web i18n review test" it mirrors doesn't exist, so the guard is defined here.
