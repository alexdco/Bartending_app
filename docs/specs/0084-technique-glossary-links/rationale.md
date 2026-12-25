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

An independent cross check (a different model) found gaps in the first draft: text folding before matching, the tie rule between terms, short false matches in ja, ko, and zh, the real caching of the recipe page (rendered per request, not cached), and the Learn markdown mechanics. All were resolved in the acceptance criteria. It also suggested shipping the glossary as a static JSON file per locale instead of a database read. That was declined: the read is small, the mobile app persists it for 24 hours anyway (AC-9), and a static file would need a redeploy for every content change.

### AC-9 narrowed (2026-12-22)

The first AC-9 promised that terms "still link offline once loaded". The mobile verify run on 2026-12-22 showed no linked surface can render offline. The recipe detail query (`["recipes", "detail", id, locale]`) is not persisted, and the recipe screen checks `error` before data, so going offline replaces even a recipe already loaded this session with the error state. Quick Build does work offline, but AC-11 keeps it plain by design. The persisted glossary cache was built and works; there was simply nothing offline for it to decorate.

Whether a recipe can be read offline belongs to the recipe screen, not to this feature, so AC-9 now covers only the glossary. A cross check also pointed out that "survives a restart" has a limit: the persister's `maxAge` (24 hours) applies to the whole saved cache from its last write, and a restored glossary older than its 24 hour `staleTime` is read again on mount. AC-9 states both limits.

Chosen: narrow AC-9 to what the glossary itself controls. The glossary is read at most once per locale per 24 hours and survives restarts, so later recipes and relaunches link with no glossary request. Offline recipe reading becomes its own feature (the mobile side of feature 110).

Runner up: grow this feature to persist the recipe detail and show cached data when a refetch fails. That gives real offline reading, but it changes the recipe screen for every user, adds storage per visited recipe and locale, needs its own eviction rule, and reopens a finished build for a concern that isn't the glossary's. Also rejected: removing the persisted glossary cache. It is already built, cheap, and becomes useful the moment recipes render offline.

### Outside click focus (2026-12-22)

The first AC-2 said that every way of closing the web popover (Escape, a click outside, the close button) returns focus to the term. The web verify run on 2026-12-22 found that Escape and the close button do, but a click outside leaves focus wherever the click landed (the page body when the click hits plain content). That is Radix Popover's built in behavior: it returns focus to the trigger only when the close did not come from a pointer outside the popover.

Chosen: relax AC-2 to match. Escape and the close button are keyboard and explicit closes, so the reader expects to continue from the term and focus goes back there. A click outside is the reader choosing a new place on the page, and pulling focus back to the term would fight that choice (a click on a link or field next to the paragraph would lose its focus). The WAI-ARIA dialog guidance asks for focus return on an explicit close, not on a pointer dismissal, so this keeps the popover accessible. No code changes.

Runner up: keep the first AC-2 and force focus back to the term on every close (an `onCloseAutoFocus` handler that always focuses the trigger). It is a small change, but it would steal focus from whatever the reader clicked next, which is worse for keyboard and screen reader users mixing pointer and keys, and it fights the library's default for no user benefit.

### Persist rule (2026-12-23)

The custom `shouldDehydrateQuery` in `apps/mobile/src/app/_layout.tsx` replaced TanStack's default, which saves only queries whose status is `success`, so it would also save a pending or failed first read. The first draft of the Follow-up asked to restore that default check. The build found a problem with it: the app has no `onlineManager`, so on React Native an offline refetch really runs and fails. The query keeps its data, but its status becomes `error`. Quick Build queries refetch on every open (`staleTime` 0), so with the strict check one offline Quick Build open would drop that recipe from storage on the next write, and after a restart it would be gone. That works against spec 0023 AC-6.

Chosen: save a query only when it holds data (`query.state.data !== undefined`). A pending or failed first read has no data, so it is never saved, which was the point of the Follow-up. The last good data survives a failed refetch. A query restored this way may come back in the `error` status with its data; each screen decides whether to show the data or the error (the recipe and Quick Build screens both show the error today, tracked in Follow-up). `data: null` (Quick Build "not found") is saved too; that is fine, since the query refetches on every open and the screen already handles it. The stored shape is unchanged, so the buster needs no bump.

A cross check on 2026-12-23 (a different model) confirmed the facts above against TanStack 5.102 and found two limits this rule does not fix. First, the persister's `maxAge` counts from the last cache write, which happens on any cache event, so the 24 hour window slides; the glossary still re-reads on schedule because its `staleTime` uses `dataUpdatedAt`, which a restore keeps. Second, saved Quick Build and service queries use the default 5 minute `gcTime`, so an unused one is garbage collected and storage is rewritten without it. That weakens spec 0023 AC-6 on its own and is tracked in Follow-up.

Runner up: the strict `status === "success"` check. It matches TanStack's default and never restores a query in the `error` status, but it deletes saved offline data exactly when the app is offline, the one time that data matters. Also considered: set up `onlineManager` with NetInfo so offline queries pause instead of failing. That would keep the status `success` offline, but it adds a native dependency and changes refetch behavior across the whole app; it belongs with offline recipe reading (Follow-up), not here.
