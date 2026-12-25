# 0084. Technique glossary links

**Date**: 2026-12-05
**Status**: In Progress

## Summary

Recipe instructions and Learn articles will mark bar technique words (dry shake, double strain, muddle, express) as tappable terms. Tapping one shows a short definition in a popover on web or a bottom sheet on mobile, with an optional "Read more" link to a Learn article. The term list, definitions, and every way a term is written in each of the 9 languages come from a reviewed seed, the same flow used for recipe notes and mocktail substitutes. The words are matched in the language the text is actually written in, so English fallback instructions get English explanations.

## Requirements

**User stories**:
- As a home bartender reading a recipe, I want to tap "dry shake" and see what it means, so I can make the drink without leaving the page.
- As a reader in Japanese or Spanish, I want the explanation in my language whenever the instructions are in my language.
- As a reader of a Learn article, I want the same explanations there, so the glossary works the same everywhere.
- As the app owner, I want to approve which terms exist, how each is written in each language, and what each definition says, so nothing unreviewed reaches readers.

**Acceptance criteria** (the contract, each criterion is IDed and independently checkable):

- **AC-1 (recipe instructions)**: On the web recipe page and the mobile recipe screen, for every catalog, admin, or approved community recipe, the instructions show each linkable glossary term (AC-5) as a tappable term at its first occurrence in that text. The term keeps the original text exactly as written (case and spelling), shown with a dotted underline so it is not marked by color alone. Every other character of the instructions renders exactly as today, line breaks included.
- **AC-2 (explanation UI)**: On web, clicking a term, or pressing Enter or Space on it, opens a popover anchored to the term showing the term's localized name as a heading, its definition, and "Read more" when AC-6 allows. Escape, a click outside, or the close button closes it. Escape and the close button return focus to the term; a click outside leaves focus where the click put it (Radix's default, see [rationale](rationale.md#outside-click-focus-2026-12-22)). Only one popover is open at a time. On mobile, tapping a term opens a bottom sheet (React Native `Modal`, slide up, transparent backdrop) with the same content and a Close button. The Close button or a tap on the backdrop closes it on both platforms, and the Android back action does too (`onRequestClose`). On close, screen reader focus returns to the term on both apps.
- **AC-3 (matching)**: A shared pure matcher in `packages/shared` finds terms in a text using the reviewed forms for the text's locale (AC-4).
  - **Folding**: text and forms are compared after one shared fold, `foldGlossaryText`: Unicode NFC, curly apostrophes (U+2018, U+2019, U+02BC) to `'`, any run of whitespace (including no break space U+00A0 and narrow no break space U+202F) to one space, then lowercase. The fold keeps a map from folded positions back to the original text, so the segments always rejoin to the exact original.
  - **Boundaries**: for `en`, `es`, `pt`, `fr`, `ru`, `hi` a match must sit on word boundaries: the character before and after is not a Unicode letter, number, or combining mark (`\p{L}`, `\p{N}`, `\p{M}`). A hyphen or apostrophe is a boundary, so "dry-shake" and "dry shake" are separate forms the seed lists when both occur. For `ja`, `ko`, `zh` a match is a plain substring (no spaces in ja and zh; Korean attaches particles directly to words). Forms are matched literally (regex metacharacters escaped).
  - **Choosing matches**: scan left to right. At each position, drop terms already linked in this text, then take the longest remaining form that matches there. Matches never overlap ("dry shake" wins over "shake"). A term's first occurrence is its earliest match across all of its forms; later matches of the same term stay plain text.
  - **Scope of one text**: one recipe's instructions (a single text field), or one Learn article. Markdown and HTML are never produced from instruction text; it stays plain text.
- **AC-4 (text language)**: Terms are matched and explained in the language the text is written in. The recipe detail read returns a new `instructions_locale` field: the requested locale when `nullif(btrim(recipe_translations.instructions), '')` is not null for it, else `en` (a request for `en` always returns `en`). A Spanish reader of a recipe with no Spanish instructions sees English text with English terms and definitions. Learn article bodies are always matched as `en`. UI labels (Read more, Close) stay in the reader's UI locale.
- **AC-5 (what is linkable)**: A term is linked in a text only when it has `link_in_text = true`, a translation row in the text's locale, and at least one form in that locale. A term missing any of these is simply not linked there; English is never shown inside non English text.
- **AC-6 (Read more)**: "Read more" shows only when the term's `learn_article_id` is set and that article's status is `published`. It opens the article (web `/[locale]/learn/[category]/[slug]` built with the existing article slug helper from the article's English `title` and `id`; mobile `learn/[category]/[id]`; `category` is the `learn_articles.category` value, which is also the URL segment). The link reads "Read more"; when the UI locale is not `en` it adds a translated "(in English)" note, since Learn is English only. In mocktails only mode (spec 0063) it is hidden when `isMocktailsHiddenLearnCategory(category)` is true (`spirits`, `wine`, `beer`). This check runs in the client component, so cached HTML never depends on the mode. Archiving or unpublishing the article removes "Read more" on the next recipe page load, and on Learn pages after their 60 second cache window.
- **AC-7 (Learn articles)**: The web Learn article page and the mobile Learn article screen link terms in any text inside a paragraph or list item, bold and italic text included. Never in headings, link text, inline or block code, images, or tables. On mobile the token pass tracks link depth (`link_open` to `link_close`) to skip link text. First occurrence per term per article, counted in document order; text in a skipped node uses up nothing, so a term first seen in a heading still links at its first paragraph occurrence. A term whose `learn_article_id` is this article is removed from the matcher before matching. The admin article preview (spec 0069) shows no links.
- **AC-8 (web rendering)**: On web, the glossary is read on the server with the page and the term markup is in the server rendered HTML. The recipe page renders on every request today, so its glossary read runs per request, in parallel with the recipe read, wrapped in React `cache`. Learn article pages read it inside their existing 60 second revalidation. Definitions travel with the page, so opening a popover makes no network request. Links appear with the text, never after hydration. No glossary structured data (JSON-LD) is added; recipe and Learn JSON-LD are unchanged.
- **AC-9 (mobile caching)**: On mobile, the glossary is one TanStack query per locale (`["glossary", locale]`) with `staleTime` 24 hours and `gcTime` of at least 24 hours. Its key prefix `glossary` is added to the persisted prefixes, and the persisted cache buster is bumped to `bartender-mode-v3`. Within 24 hours of the glossary's last read in a locale, opening another recipe in that locale, or relaunching the app within the persister's 24 hour `maxAge` (counted from the last cache write, not from the glossary read) and opening one, makes no glossary request and its terms still link. After 24 hours the glossary is read again. A first launch with no network has no links (AC-10). The persister saves a query only when it holds data (`query.state.data !== undefined`, plus the prefix check), so a pending or failed first read is never saved, and a query that keeps its data through a failed refetch stays saved. `data: null` (Quick Build "not found") counts as data and is saved, on purpose. This rule applies to every persisted prefix and changes no stored shape, so the buster stays `bartender-mode-v3`. It only protects what is in storage: a query restored in the `error` status keeps that status until a refetch succeeds, and what a screen then shows is that screen's rule, not this AC's (see Follow-up and [rationale](rationale.md#persist-rule-2026-12-23)). This AC does not make recipes readable offline (see Follow-up).
- **AC-10 (failure)**: If the glossary cannot be read (network error, function error), the text renders exactly as it does today with no links and no message. A malformed row (missing slug, name, definition, or any form) is dropped alone and the rest still link. Each failure goes to Sentry once per page or screen load, tagged `feature: glossary` with a fixed fingerprint so repeats group into one issue (web server and mobile). A recipe or Learn page never fails or blanks because of the glossary.
- **AC-11 (where links never appear)**: Links are opt in: text renders with links only where glossary terms are passed (the two recipe surfaces and the two Learn surfaces). Everything else renders plain by default: a selected recipe version or the standalone version view (spec 0083; switching to a version on the recipe page shows its plain text), Quick Build and Service screens, share cards, Open Graph images, search result snippets, and comments. In the print view terms print as plain text with no underline.
- **AC-12 (data rules)**: The database enforces: `slug` unique, lowercase kebab case, 1 to 60 characters; translation `name` 1 to 60 and `definition` 1 to 280 characters after trimming; `form` equals `btrim(form)` and is 1 to 40 characters; a form belongs to a term and locale that have a translation row; no two forms in one locale share the same lowercased text (across all terms, a backstop to the folded check in AC-13); `locale` is a known locale. Anyone (guest or signed in) can read all three tables; no client can insert, update, or delete any of them. Content arrives only through reviewed seed migrations.
- **AC-13 (content pipeline)**: A proposal script scans the catalog's English instructions for candidate technique phrases and writes a candidates file with the number of recipes using each; the build stops until you approve 20 to 30 English terms. A draft script (Claude Haiku, offline, never live) then writes, for each approved term and each of the 9 locales, the name, an alcohol neutral definition (fits any drink, no spirit named as required), and the surface forms (inflections and spellings that occur in that locale's instructions), plus the suggested `link_in_text` and `learn_article_id` (empty when no fitting published article exists). The build stops again until you review that proposals file. The seed migration is generated only from the reviewed file, after checks that refuse to generate it when: a term has no `en` row, two forms in one locale are equal after `foldGlossaryText`, or a `ja`, `ko`, or `zh` form is shorter than 2 characters. A report lists, for every term and locale, how many recipe instructions it matches, any form that matches nothing, `ja`/`ko`/`zh` forms that match inside a longer catalog word, and terms with no Read more article.
- **AC-14 (analytics)**: Through new builders in the shared `analytics.ts`, opening a term (tap, click, or keyboard) sends `glossary_term_opened` (`term_slug`, `locale` = the text's locale, `surface`: `recipe` or `learn`) every time it opens, and tapping Read more sends `glossary_read_more_clicked` (`term_slug`, `surface`). Both follow the existing consent and mocktails only rules of `track`. No definition text or instruction text goes in any property.
- **AC-15 (strings and accessibility)**: Every new UI string ("Read more", "(in English)", "Close", the term's accessible hint with a `{term}` placeholder in each app's format) exists in all 9 web and mobile locale files. On web the term is a `<span role="button" tabindex="0">` inside the text flow, inheriting font, color, and line height, so a multi word term wraps at a line end exactly like plain text (a native `<button>` always lays out as an inline block, even with `display: inline`, so it can never wrap; see [rationale](rationale.md#web-term-element)). It is a single tab stop, Enter or Space toggles it (Space does not scroll the page), and it has `aria-haspopup="dialog"` and `aria-expanded`. The popover is a labelled dialog. On mobile the term is a pressable text span with `accessibilityRole="button"` and a hint ("Shows what {term} means"), and the sheet is announced with its term name.

## Decision

**Chosen option**: Option 1: Reviewed glossary tables plus a shared runtime matcher.

Store terms, per locale definitions, and per locale surface forms in three seed only tables; read them through one `fetch_glossary(p_locale)` function; find matches at render time with one pure matcher in `packages/shared` used by both apps.

**Implementation skills**: `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`) · `nextjs-app-router-patterns` (`wshobson/agents`, `.agents/skills/nextjs-app-router-patterns/`) · `react-native-best-practices` (`callstackincubator/agent-skills`, `.agents/skills/react-native-best-practices/`) · `posthog-instrumentation` (`posthog/posthog-for-claude`, `.agents/skills/posthog-instrumentation/`) · `vitest` (`antfu/skills`, `.agents/skills/vitest/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch**:

| Table | Key | Columns | Constraints and relationships |
|---|---|---|---|
| `glossary_terms` | `id uuid` default `gen_random_uuid()` | `slug text not null` · `link_in_text boolean not null default true` · `learn_article_id uuid null` · `created_at`, `updated_at timestamptz not null default now()` | `slug` unique, check `^[a-z0-9]+(-[a-z0-9]+)*$` and length 1 to 60 · `learn_article_id` FK `learn_articles(id)` on delete set null |
| `glossary_term_translations` | (`term_id`, `locale`) | `term_id uuid not null` · `locale text not null` · `name text not null` · `definition text not null` | FK `term_id` → `glossary_terms` on delete cascade · FK `locale` → `supported_locales` · check trimmed `name` 1 to 60, trimmed `definition` 1 to 280 |
| `glossary_term_forms` | `id bigint generated always as identity` | `term_id uuid not null` · `locale text not null` · `form text not null` | composite FK (`term_id`, `locale`) → `glossary_term_translations` on delete cascade · check trimmed `form` 1 to 40 · unique index on (`locale`, `lower(form)`) |

`link_in_text` replaces the name `link_in_instructions` from the design conversation, because the same switch governs Learn articles too. Same meaning, clearer name.

**State transitions**: none. Terms have no lifecycle; a term is present or not, and linkable or not.

**API surface**:

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `fetch_glossary(p_locale text)` Postgres function, `security invoker`, `stable` | RPC | `p_locale` (req, a supported locale) | one row per linkable term in that locale: `slug`, `name`, `definition`, `forms text[]`, `learn_article jsonb` (`id`, `title`, `category`, only when published, else null) | public (anon and authenticated) | unknown locale → empty set (never an error) |
| `fetch_recipe_detail(p_id, p_locale)` (existing, changed) | RPC | unchanged | adds `instructions_locale text` | unchanged | unchanged |
| `fetchGlossary(client, locale)` in `packages/shared/src/glossary.ts` | function | Supabase client, locale | `GlossaryResult` (`{ ok: true, value: GlossaryTerm[] }` or `{ ok: false, error: "unknown", cause }`) | n/a | malformed rows dropped one by one, never a throw |
| `foldGlossaryText(text)` in `packages/shared/src/glossary.ts` | pure function | text | `{ folded: string, toOriginal: readonly number[] }` (folded index to original index) | n/a | none |
| `createGlossaryMatcher(terms, locale)` and `findGlossaryMatches(matcher, text, alreadyLinked)` in `packages/shared/src/glossary.ts` | pure functions | terms, locale, text, `ReadonlySet<string>` of slugs already linked | `{ segments: (string \| { slug, text })[], linked: ReadonlySet<string> }`, where each term segment's `text` is the original slice | n/a | none |

`fetch_glossary` filters to `link_in_text = true` and terms with a translation and at least one form in `p_locale`, so AC-5 lives in SQL and both apps get only linkable terms. The `linked` set is threaded through calls so a Learn article (many text nodes) links each term once (AC-7) without shared mutable state. The matcher is built once per term list and locale (`useMemo` on the client, React `cache` on the server), not per render.

**Rendering per surface**:
- Web recipe page: the server component calls `fetchGlossary` for `instructions_locale` (wrapped in React `cache`, in parallel with the other reads) and passes terms to a client `GlossaryText` component that renders segments, with each term a Radix `Popover` (already used by the homemade syrup tracker). `GlossaryText` with no terms renders the plain text, which is the default everywhere else (AC-11). The mocktails only Read more rule runs inside it.
- Web Learn article: `LearnArticleBody` takes an optional `glossary` prop; when present, a small remark plugin rewrites `text` nodes that descend from a `paragraph` or `listItem` (bold and italic included), skipping anything under `heading`, `link`, `linkReference`, `inlineCode`, `code`, `image`, `table`. Each term becomes a node with `data.hName = "glossary-term"` and its slug in `data.hProperties`, which react-markdown's `components` map renders with the same popover component. `linked` is threaded in document order.
- Mobile recipe screen: `RecipeInstructions` uses `useGlossary(instructionsLocale)` and renders nested `Text` spans; a term span opens `GlossarySheet`.
- Mobile Learn article: a markdown-it core rule (registered on the `markdownit` instance passed to `react-native-markdown-display`) walks inline children in document order inside `paragraph_open` and list items, tracks link depth (`link_open` to `link_close`), skips code, and splits `text` tokens into `glossary_term` tokens with a matching render rule.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Recipe page links | the text's locale | `instructions_locale` from `fetch_recipe_detail` (requested locale when `recipe_translations.instructions` is not null, else `en`) |
| Learn article links | the text's locale | constant `en` (Learn is English only until feature 64) |
| Any surface | which terms can link | `fetch_glossary(text locale)` rows (`link_in_text`, translation, forms) |
| Matcher | surface forms | `glossary_term_forms.form` for the text's locale |
| Matcher | word boundary or substring | derived from the text's locale: substring for `ja`, `ko`, `zh`, boundaries otherwise (constant in `glossary.ts`) |
| Popover / sheet | heading and definition | `glossary_term_translations.name`, `.definition` in the text's locale |
| Popover / sheet | "Read more", "(in English)", "Close" labels | UI locale message files; "(in English)" shown when the UI locale is not `en` |
| Matcher | folded text and the position map | `foldGlossaryText` applied to the text and to every form |
| Read more | target URL | `learn_article.id`, `.title`, `.category` from `fetch_glossary`; web slug via the existing article slug helper |
| Read more | visible or hidden | `learn_article` not null (published, from SQL) and, in mocktails only mode, `isMocktailsHiddenLearnCategory(category)` is false |
| Learn self link rule | the current article id | the article page's resolved article id, compared to `learn_article.id` |
| `glossary_term_opened` | `term_slug`, `locale`, `surface` | the term's `slug`, the text's locale, the rendering surface |
| Seed report | match counts per term and locale | the draft script run against `recipe_translations.instructions` and `recipes.instructions` |

**Key invariants**:
- No two terms claim the same words in one locale: equal after `foldGlossaryText` is refused by the seed checks, and the unique (`locale`, `lower(form)`) index is the database backstop.
- A form never exists without that locale's name and definition (composite FK).
- The matcher never changes the text: concatenating all segments gives back the input exactly.
- Matches never overlap, and each slug appears at most once per text (per article for Learn).
- A glossary failure never changes how the text itself renders.
- Definitions are alcohol neutral (review rule enforced in the draft prompt and the review checklist, not by the database).

**Security model**: All three tables have RLS on with one `select` policy for `anon` and `authenticated` (`using (true)`), and no insert, update, or delete policy, so the API can only read. `fetch_glossary` is `security invoker` and reads only published Learn articles through the existing `learn_articles` read policy. Writes come only from seed migrations that you run in the SQL editor. No personal data is involved; analytics carry only slugs and locales.

**Configuration required**: none new. The draft script uses the existing `ANTHROPIC_API_KEY` and service role setup that the recipe notes and substitute scripts already use.

**Critical test scenarios**:
- Happy path: a Spanish reader opens a recipe whose Spanish instructions say "Agita en seco..." and the reviewed form matches; the term opens a popover with the Spanish definition and Read more, verifies **AC-1**, **AC-2**, **AC-4**, **AC-6**.
- Matcher: with both `dry-shake` and `shake` linkable, "Dry shake, then shake with ice, then shake again" links "Dry shake" as `dry-shake` and the first plain "shake" as `shake`, and leaves the last one plain; the segments rejoin to the exact input; "milkshake" never matches "shake"; a Japanese form matches inside unspaced text, verifies **AC-3**.
- Folding: French text with a no break space and a curly apostrophe matches a form written with a plain space and `'`, and the segments still rejoin to the exact original, verifies **AC-3**.
- False match fixtures: known Korean, Japanese, and Chinese words that contain a short form are not linked when the form list follows the 2 character minimum, and the report flags any that are, verifies **AC-3**, **AC-13**.
- Wrapping: a multi word term at the end of a line wraps like plain text on web, verifies **AC-15**.
- English fallback: a Japanese reader of a recipe with no Japanese instructions gets English links and definitions, verifies **AC-4**.
- Failure: `fetch_glossary` errors; the recipe renders plain instructions, no message, one Sentry event, verifies **AC-10**.
- Mocktails only: a term pointing at a spirits article shows no Read more in the mode, verifies **AC-6**.
- Permission: an anonymous client's insert into any glossary table is refused, and a duplicate form in one locale is rejected, verifies **AC-12**.

## Build plan

Tracer Bullet: one real term goes through every layer on web first, then mobile, then Learn, then the real content.

1. **Thin thread on web.** Migration with the three tables, RLS, `fetch_glossary`, and `fetch_recipe_detail` returning `instructions_locale` (drop and recreate, as spec 0083 did); a tracer seed of one term (`dry-shake`, English only, its definition written by hand and replaced by the reviewed seed in task 4); shared `glossary.ts` (`fetchGlossary`, matcher, types) with unit tests; regenerated database types; web recipe page server read and `GlossaryText` with the Radix popover; print styles; Sentry on failure. Satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-5**, **AC-8**, **AC-10**, **AC-11**, **AC-12**.
2. **Mobile recipe screen.** `useGlossary` query with the 24 hour freshness and the persisted prefix, `RecipeInstructions` term spans, `GlossarySheet`; versions keep plain text. Satisfies **AC-1**, **AC-2**, **AC-4**, **AC-9**, **AC-10**, **AC-11**.
3. **Learn articles and Read more.** Web remark plugin and mobile markdown-it rule with the shared matcher and threaded `linked` set; self link rule; admin preview without a glossary; Read more with the mocktails only rule on both apps. Satisfies **AC-6**, **AC-7**.
4. **Content (stops for your review twice).** Candidate scan script → you approve 20 to 30 terms → Haiku draft script for all 9 locales → you review the proposals file → seed migration generated from it (replacing the tracer row) plus the match report. Satisfies **AC-5**, **AC-13**.
5. **Finish.** Analytics builders and events, strings in all 9 locales on both apps, accessibility pass, and `supabase/tests/glossary_check.sql` (RLS refusals, unique forms, composite FK, `fetch_glossary` filtering and published rule, `instructions_locale`). Satisfies **AC-12**, **AC-14**, **AC-15**.

## Consequences

**Positive**:
- One matcher, one read, one rule for language, shared by both apps, so web and mobile can't drift.
- Every word a reader sees was reviewed; the database itself prevents two terms fighting over the same words.
- Works today in all 9 locales without waiting for Learn translations (feature 64).

**Negative / tradeoffs**:
- Surface forms must be listed by hand per locale; an inflection nobody listed won't link until the seed is updated. The match report makes the gaps visible but doesn't fix them.
- Every recipe page view does one more small read (the glossary, about 30 terms per locale), since recipe pages render per request; a glossary change on Learn pages shows only after their 60 second cache window.
- Korean substring matching can, in rare cases, match inside a longer word; the review report is where those get caught.
- Content changes need a migration run in the SQL editor; there is no admin screen.
- On mobile, the persisted glossary saves a request per recipe and survives restarts, but it can't make recipes readable offline; that waits on offline recipe reading (Follow-up).

- Bumping the persisted cache buster to `bartender-mode-v3` wiped the saved Quick Build data (`bar-service-data`, `quick-build-recipe`) once on each device after the update; it refills on the next online visit.

**Neutral**:
- `fetch_recipe_detail` gains a column, so every caller's types regenerate.
- When Learn is translated (feature 64), Learn bodies switch from constant `en` to the article's locale; nothing else changes.

## Follow-up

- [ ] When feature 64 (Translate Learn) ships, match Learn bodies in the article's locale instead of `en`.
- [x] If terms need frequent edits later, consider an admin tab (like spec 0069) instead of seed migrations. Designed in [0088](../0088-glossary-admin-tab/index.md), which replaces AC-12's "seed migrations only" write rule with admin RPCs.
- [ ] Mobile offline recipe reading (its own feature, the mobile side of feature 110): persist the recipe detail query (`["recipes", "detail", id, locale]`) across restarts. Once a recipe renders offline, the persisted glossary links it with no change here, but only within the persister's 24 hour `maxAge`; offline use longer than that needs a longer `maxAge` or a lifetime per prefix, which that feature decides.
- [x] Code comments still state the old AC-9 promise ("still link offline once loaded") in `apps/mobile/src/glossary/use-glossary.ts` and `apps/mobile/src/app/_layout.tsx`; reword them to the narrowed AC-9. While there, make the custom `shouldDehydrateQuery` save only a query holding data, so a failed or pending first read is never persisted (AC-9). Done 2026-12-23 in 202d72a; the first draft of this line said `status === "success"`, changed for the reason in [rationale](rationale.md#persist-rule-2026-12-23).
- [ ] Quick Build screen shows the error state over loaded data: `apps/mobile/src/app/bartender-build/[kind]/[id].tsx` checks `recipe.error` before `recipe.data`, so offline a refetch failure shows "Something went wrong" over a saved recipe (spec 0023 AC-6). Same pattern as the recipe screen line below. A `/debug` candidate, separate from this feature.
- [ ] Saved Quick Build entries are cleared after 5 minutes unused: the `quick-build-recipe` and `bar-service-data` queries use TanStack's default `gcTime` (5 minutes), so once no screen uses one it is garbage collected and the persister rewrites storage without it. That weakens spec 0023 AC-6 regardless of the save rule. Set `gcTime` to at least the persister `maxAge` (24 hours) on those two queries, as the glossary already does. Found by the 2026-12-23 cross check; a `/debug` candidate on spec 0023, separate from this feature.
- [ ] Recipe screen shows the error state over loaded data: `apps/mobile/src/app/recipe/[id]/index.tsx` checks `error` before `recipe`, so a failed background refetch (for example going offline) replaces a recipe already on screen. A `/debug` candidate, separate from this feature.
