# 0084. Technique glossary links: rationale

## Context

Recipe instructions use bar techniques a home bartender may not know: dry shake, double strain, muddle, express a peel, float. Today the reader has to leave the app to look them up. The Learn section (spec 0025) explains tools and spirits, but nothing connects a word in a recipe to an explanation.

Three facts about the product shape the problem. Recipe instructions are translated into all 9 locales (spec 0045 and the locale specs that followed), but about 140 of the 625 live recipes have no translated instructions in each locale, so many readers see English text. Learn articles are English only until feature 64. And Japanese and Chinese have no spaces between words, and Korean attaches particles directly to words, so "find the word" cannot mean the same thing in every language.

Recipe and Learn pages are server rendered and cached for search engines, and the mobile app must keep working with bad signal behind a bar. Content in this app is never written live by AI: every AI drafted text so far (translations, recipe notes, substitutes, Learn drafts) goes through an offline script and a human review before it reaches readers. The team is one person, so whatever is built has to be cheap to keep correct.

The workspace is repo wide: a migration, shared logic in `packages/shared`, and UI in both `apps/web` and `apps/mobile`.

## Options considered

### Option 1: Reviewed glossary tables plus a shared runtime matcher (chosen)

Three seed only tables (terms, per locale name and definition, per locale surface forms), one read function, and one pure matcher in `packages/shared` that finds forms in the text at render time, in the text's own language.

**Pros**:
- Recipes and translations stay untouched; a new term or form reaches every recipe at once.
- The database prevents two terms from claiming the same words in a locale.
- Predictable: only reviewed spellings ever match, which a reviewer can read and test.

**Cons**:
- Every inflection must be listed per locale; anything unlisted doesn't link.
- One more read per page.

### Option 2: Precomputed term spans stored per recipe translation

At import and translation time, a job finds terms and stores their character positions next to each recipe's instructions.

**Pros**:
- No matching at render time; positions are exact.
- Could be reviewed per recipe.

**Cons**:
- Every glossary change means rerunning the job over 625 recipes in 9 locales, and every translation or admin edit must remember to recompute.
- Positions go stale silently when text changes; Learn articles would need the same machinery.

### Option 3: Markers written into the text (`[[dry shake]]`)

Instructions and translations carry explicit markers that renderers turn into terms.

**Pros**:
- Precise, author controlled placement.

**Cons**:
- Means editing every recipe and every translation, and changing the import job, the translation pipeline, the admin editor, search, share cards, and print to understand or strip markers.
- TheCocktailDB imports would overwrite or lose them.

### Option 4: Stemming or fuzzy matching per language

Match word stems automatically instead of listing forms.

**Pros**:
- Far fewer forms to write.

**Cons**:
- Needs a stemmer per language on both web and mobile, with ja, ko, zh poorly served.
- Less predictable: false links are harder to explain and to fix than a missing form.

## Rationale

The forces that decide this are reviewability, the 9 languages, and a one person team. Option 1 keeps every visible word under review (the same flow you already trust for notes and substitutes) and keeps the recipe text itself untouched, so the import job, translations, search, and print stay as they are. Option 2 would be faster at render time, but there is no measured performance problem: the glossary is about 30 terms per locale and a page has a few hundred characters of instructions. In exchange it would create a recompute job that goes stale whenever a translation or admin edit lands. Option 3 touches nearly every subsystem that handles instruction text. Option 4 trades a reviewable list for behavior nobody can predict in Korean.

Matching in the text's own language, rather than the reader's, is what makes the English fallback recipes and English Learn articles useful to everyone today. It costs one field on the recipe read (`instructions_locale`) and removes a whole class of mismatches, like a Spanish definition attached to an English word. Server rendering on web keeps links visible with the text and costs only the page cache delay on content changes, which happen by migration anyway.

Smaller calls made here: `fetch_glossary` filters linkable terms in SQL so both apps share the AC-5 rule (runner up: filtering in TypeScript, which repeats the published article rule per app). The mobile Learn renderer uses a markdown-it core rule because `react-native-markdown-display` renders markdown-it tokens and a token pass keeps the first occurrence rule pure (runner up: stateful render rules). The web Learn renderer uses a remark plugin for the same reason (runner up: overriding `p` and `li` components, which can't see document order cleanly). The bottom sheet is built on React Native's `Modal`, already used for sheets in the app, so no new dependency is needed (runner up: a bottom sheet library). The flag was renamed `link_in_text`, since it governs Learn too.

### Web term element

The first draft of AC-15 asked for a `<button type="button">` reset to `display: inline`, so that a multi word term wraps like plain text. Those two asks conflict. Browsers render a `<button>` as an inline block whatever its `display` value (the HTML rendering rules treat `inline` on a button as `inline-block`), so "dry shake" at a line end jumps whole to the next line instead of splitting. The build found this and used a `span` with `role="button"`, `tabIndex={0}`, and an Enter or Space key handler. That gives a button's semantics and keyboard behavior while keeping true inline layout. AC-15 was updated on 2026-12-05 to match.

Runner up: keep the native `<button>` and accept that terms never split across lines. It is less code and gets keyboard handling for free, but in a narrow recipe column at 360 px a two word term jumping lines leaves visible ragged gaps. `display: contents` on the button was ruled out, because browsers have been uneven about focus and the accessibility tree for such elements. The cost of the span is owning the key handling (Enter and Space, with `preventDefault` on Space so the page does not scroll), which the verify steps cover.

An independent cross check (a different model) found gaps in the first draft: text folding before matching, the tie rule between terms, short false matches in ja, ko, and zh, the real caching of the recipe page (rendered per request, not cached), and the Learn markdown mechanics. All were resolved in the acceptance criteria. It also suggested shipping the glossary as a static JSON file per locale instead of a database read. That was declined: the read is small, the mobile app caches it offline anyway, and a static file would need a redeploy for every content change.
