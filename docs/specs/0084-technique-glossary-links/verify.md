# Verify: Technique glossary links · spec 0084 · updated 2026-12-05
_Steps derived from spec 0084 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._
_Verify run 2026-12-22 (web dev server, Playwright, live database): ticked steps passed. The milestone 1 tracer expectations (one `dry-shake` row, no Spanish links, `es` count 0) predate the reviewed seed and were left unticked; see the run report._

Milestone 1 (thin thread on web). Tracer data: one term, `dry-shake`, English only. White Lady (`ad56493f-0bce-481b-95e3-c13e32e6d7f2`) has its own instructions in every locale; Southern Charm (`6cf93a46-cd07-4f98-8564-177036ac1e5d`) has no Spanish instructions, so `es` falls back to English. (Updated 2026-12-22: The Clover Club Cocktail, the first fallback recipe, has since been translated into every locale.)

## UI / manual
- [x] Open `/en/recipes/white-lady-ad56493f-0bce-481b-95e3-c13e32e6d7f2` → "Dry shake" in the instructions has a dotted underline, keeps its original case, and every other character and line break matches the stored text → AC-1
- [x] View the page source (no JavaScript) → the term markup is already in the HTML → AC-8
- [x] Click the term → a popover opens anchored to it, with "Dry shake" as the heading, the definition, and a Close button; DevTools shows no network request on open → AC-2, AC-8
- [x] Press Escape, then click outside, then use Close → each closes it; after Escape and Close focus returns to the term, after the outside click focus stays where the click put it (AC-2 relaxed 2026-12-22) → AC-2
- [x] Tab to the term, press Enter, then Space → each opens it; `aria-expanded` flips to `true` and the popover is a dialog labelled by the term name → AC-2, AC-15
- [x] Scroll so the term sits mid page, focus it, press Space → the popover toggles and the page does not scroll; the term is one tab stop and DevTools Accessibility shows role button → AC-15
- [x] Narrow the window until "Dry shake" sits at a line end → it splits across the line like plain text → AC-15
- [ ] Open `/es/recipes/white-lady-…` → Spanish instructions, no links (no Spanish terms yet), page otherwise unchanged → AC-4, AC-5
- [x] Open `/es/recipes/southern-charm-6cf93a46-cd07-4f98-8564-177036ac1e5d` → English instructions with "Muddle" linked and the English definition; the Close label is "Cerrar" → AC-4
- [ ] On a recipe with a saved version (spec 0083), switch to the version → its instructions are plain, no links → AC-11
- [x] Print preview the recipe → the term prints as plain text, no underline, no popover → AC-11
- [ ] Make the glossary read fail (for example, point `fetch_glossary` at a bad name locally) → instructions render exactly as before, no message, one `[glossary]` server log line → AC-10 (Sentry pending feature 20)

## Commands
- [ ] `select * from public.fetch_glossary('en')` → one row, `dry-shake`, four forms, `learn_article` null → AC-5
- [ ] `select count(*) from public.fetch_glossary('es')` and `('xx')` → 0, no error → AC-5
- [x] `select instructions_locale from public.fetch_recipe_detail('ad56493f-0bce-481b-95e3-c13e32e6d7f2', l)` for `en`, `es`, `ja`, `zh` → the same locale; for Southern Charm (`6cf93a46-cd07-4f98-8564-177036ac1e5d`) with `es` → `en` → AC-4
- [ ] As `anon`, insert into each glossary table → refused → AC-12
- [ ] Insert a second form `DRY SHAKE` for `en` (as the service role, inside `begin … rollback`) → rejected by `glossary_term_forms_locale_form_key` → AC-12
- [x] `npx vitest run packages/shared/src/glossary.test.ts` → all pass (longest form wins, first occurrence only, boundaries, folding, substring locales, exact rejoin) → AC-3

## Value sourcing
- [x] Text locale: vary the page locale between one with its own instructions and one without; the links follow `instructions_locale`, not the UI locale → Value sourcing row 1
- [ ] Linkable terms: set `link_in_text = false` on `dry-shake` (in a rolled back transaction) → `fetch_glossary('en')` returns nothing → Value sourcing row 3
- [x] Popover labels: the Close label follows the UI locale while the heading and definition follow the text locale → Value sourcing rows 6, 7

## Acceptance-criteria coverage
- AC-1: UI step 1 · AC-2: UI steps 3 to 5 · AC-3: vitest · AC-4: UI steps 7, 8 and the `instructions_locale` command · AC-5: `fetch_glossary` commands · AC-8: UI steps 2, 3 · AC-10: failure step · AC-11: version and print steps · AC-12: the two refusal commands · AC-15: keyboard and wrap steps (strings and the full accessibility pass come in milestone 5)
- Not yet in scope: AC-6, AC-7 (milestone 3), AC-9 (milestone 2), AC-13 (milestone 4), AC-14 (milestone 5)

---

Milestone 2 (mobile recipe screen), added 2026-12-05. Same tracer data and recipes as milestone 1. Run on an iOS and an Android dev client build.

_Verify run 2026-12-22: ticked steps ran on the Android emulator (Expo Go) only; iOS and the screen reader steps were not run._

## UI / manual (mobile)
- [x] Open White Lady with the app in English → "Dry shake" in the instructions is underlined (dotted on iOS, solid on Android), keeps its original case, and every other character and line break matches the stored text → AC-1
- [x] Tap the term → a bottom sheet slides up with "Dry shake" as the heading, the definition, and a Close button → AC-2
- [x] Close it with the Close button, then with a tap on the backdrop, then (Android) with the back action → each closes it → AC-2
- [ ] With VoiceOver and TalkBack on, focus the term → it is announced as a button with the hint "Shows what Dry shake means"; open it → the term name is announced first; close it → focus lands back on the instructions paragraph → AC-2, AC-15
- [ ] Switch the app to Spanish and open White Lady → Spanish instructions, no links → AC-4, AC-5
- [x] In Spanish, open Southern Charm → English instructions with "Muddle" linked, the English definition, and the Close label "Cerrar" → AC-4
- [ ] On a recipe with a saved version, select the version → its instructions are plain, no links; switch back → links return → AC-11
How to see glossary requests: Metro does not show Supabase HTTPS calls. Either add a temporary `console.log` in the `useGlossary` `queryFn` (it prints in the Metro log on every read), or check the Supabase API logs for `rpc/fetch_glossary` from this device. Remove the log after.

- [x] Open one recipe so its terms link, then open a second recipe in the same locale → the second recipe links, and no new glossary read is logged → AC-9 (narrowed 2026-12-22)
- [x] Open a recipe so its terms link, fully close the app, relaunch within 24 hours, and open a recipe in the same locale → it links, and no glossary read is logged, so the glossary came back from the persisted cache → AC-9
- [x] Turn on airplane mode, open a recipe (the recipe error state shows; that is the recipe screen, not the glossary), turn the network back on and reopen the recipe → its terms link and nothing glossary related shows an error → AC-9, AC-10
- [ ] Make the glossary read fail while the recipe still loads (for example, temporarily break the RPC name in a local build) → instructions render exactly as before, no message, one `[glossary]` console line per failure → AC-10 (Sentry pending feature 20)
- Not checked here: the 24 hour expiry (a restored glossary older than 24 hours is read again, and the persister drops its whole cache 24 hours after its last write). It can only be seen by temporarily shortening `DAY_MS` and the persister `maxAge` in a local build. Also not checkable: links on a recipe opened offline, because the recipe screen can't render offline today (spec 0084 Follow-up).
- [ ] Quick Build, Service, and share card screens for the same recipe → no links anywhere → AC-11

## Commands (mobile)
- [x] `pnpm --filter mobile typecheck` and `pnpm --filter mobile lint` → no errors → build gate
- [ ] In React Query devtools (or a log), the glossary query key is `["glossary", <instructions locale>]` with `staleTime` and `gcTime` of 24 hours → AC-9
- [ ] Persist rule, unit test (added 2026-12-23, for `/test`): export `shouldDehydrateQuery` from `_layout.tsx` (or move it to a small module beside it) and test it in vitest with fake queries → pending with no data: not saved; error with data: saved; success: saved; `data: null`: saved; a key outside `bar-service-data`, `quick-build-recipe`, `glossary`: not saved → AC-9
- [ ] Persist rule, device smoke test: open a Quick Build recipe online, turn on airplane mode, open it again and wait about 10 seconds (three retries) for the refetch to fail, then fully close and relaunch the app still offline and open it within 5 minutes → the saved data is still there (the screen shows "Something went wrong" rather than "Not available offline" until the Quick Build Follow-up lands) → AC-9

## Value sourcing (mobile)
- [x] Text locale: switch the app locale between one with its own instructions and one without → the query key and links follow `instructionsLocale`, not the app locale → Value sourcing row 1
- [x] Sheet labels: Close follows the app locale while the heading and definition follow the text locale → Value sourcing rows 6, 7

## Acceptance-criteria coverage (milestone 2)
- AC-1: step 1 · AC-2: steps 2 to 4 · AC-4: steps 5, 6 · AC-9: cache and relaunch steps and the query key command · AC-10: failure step · AC-11: version and Quick Build steps · AC-15: the screen reader step (full pass in milestone 5)

# Verify: Learn articles and Read more (milestone 3) · spec 0084 · updated 2026-12-05
_Most steps need the reviewed seed (build task 4): today no published article mentions a seeded term, and the tracer term has no Read more article. To check sooner, publish a test article that says "dry shake" and point the tracer term at a published article in a local database._

## UI / manual (web)
- [ ] Open a published Learn article whose paragraphs mention a seeded term twice → the first paragraph occurrence is a dotted term, the second is plain → AC-7
- [ ] The same term in a heading, link text, inline code, a code block, or a table → never a term, and the first paragraph occurrence after it still links → AC-7
- [ ] A term inside **bold** or *italic* text and inside a list item → linked → AC-7
- [x] Open two different terms in one article one after the other → only one popover is open at a time → AC-2
- [x] Open the article a term's Read more points at → that term is not linked anywhere in it → AC-7
- [ ] The admin article preview (spec 0069) of the same body → no terms → AC-7
- [ ] View source of a Learn article → the term markup is in the server HTML; response headers show `x-nextjs-cache` and `s-maxage=60` → AC-8
- [x] A term with a published article → popover shows "Read more", which opens `/<locale>/learn/<category>/<article slug>` → AC-6
- [x] In `/es`, the same popover → "Read more (in English)" in Spanish → AC-6
- [ ] A term whose article is in `spirits`, `wine`, or `beer`, with mocktails only mode on → no Read more; turn the mode off → Read more returns → AC-6
- [ ] Archive or unpublish that article → the recipe page drops Read more on the next load; a Learn page drops it within 60 seconds → AC-6
- [x] A term with no article → no Read more, only Close → AC-6

## UI / manual (mobile)
- [ ] Open the same Learn article → first paragraph occurrence is a tappable underlined span; tap it → the sheet shows the English name and definition → AC-7, AC-2
- [ ] Headings, link text, and code in the article → never terms → AC-7
- [x] Read more in the sheet → the sheet closes and the article opens at `learn/<category>/<id>` → AC-6
- [x] Spanish app locale → the sheet shows "Read more (in English)" in Spanish → AC-6
- [ ] Mocktails only mode with a spirits, wine, or beer article → no Read more → AC-6
- [ ] With VoiceOver or TalkBack, open and close a term in an article → focus returns to the term where the platform allows it → AC-2

## Commands
- [x] `pnpm exec vitest run packages/shared/src/glossary.test.ts apps/web/src/glossary apps/mobile/src/glossary` → all pass → AC-6, AC-7
- [ ] `pnpm --filter web build` → passes, the Learn article route stays cached → AC-8

## Value sourcing (milestone 3)
- [ ] Learn text locale: in `/ja` an English Learn body links English terms with English definitions → Value sourcing row 2
- [ ] Read more target: change a term's article title in a local database → the link follows the new slug from `fetch_glossary` → Value sourcing row 9
- [ ] Read more visibility: published plus mocktails mode, both directions (steps above) → Value sourcing row 10
- [x] Self link rule: the current article id decides the excluded term (step above) → Value sourcing row 11

## Acceptance-criteria coverage (milestone 3)
- AC-2: one open popover, mobile sheet and focus steps · AC-6: Read more steps (web and mobile) · AC-7: Learn linking, skip, self link, and preview steps · AC-8: view source and cache step

Milestone 5 (finish: analytics, strings, accessibility, database check). Uses the reviewed seed; `muddle` and `strain` link to published Learn articles in `en`.

## UI / manual (web)
- [ ] With analytics consent given, open a recipe in `/ja/...` whose instructions are Japanese and click a term → PostHog shows one `glossary_term_opened` with `term_slug`, `locale: "ja"`, `surface: "recipe"` and no other properties → AC-14
- [ ] Tab to the same term and press Enter, close it, press Space → two more `glossary_term_opened` events; closing sends nothing → AC-14
- [ ] Open a Spanish recipe with no Spanish instructions (English fallback) and click a term → `locale: "en"` (the text's locale, not the UI locale) → AC-4, AC-14
- [ ] On a Learn article click a term, then Read more → `glossary_term_opened` with `surface: "learn"`, `locale: "en"`, then `glossary_read_more_clicked` with `term_slug` and `surface: "learn"` → AC-14
- [ ] Decline analytics consent and repeat a click → no glossary event is sent → AC-14
- [x] Switch the UI through all 9 locales and open a popover → "Read more", "(in English)" (not in `en`), and "Close" are translated in each → AC-15
- [ ] With a screen reader, focus a term → it is announced as a button with a popup and its expanded state; the opened popover is announced as a dialog named by the term → AC-15
- [x] At 360 px, find a multi word term (for example "dry shake") at a line end → it wraps like plain text → AC-15

## UI / manual (mobile)
- [ ] Tap a term on the recipe screen, then Read more → `glossary_term_opened` (`surface: "recipe"`, the text's locale) then `glossary_read_more_clicked` (`surface: "recipe"`) → AC-14
- [ ] Tap a term in a Learn article → `glossary_term_opened` with `surface: "learn"`, `locale: "en"` → AC-14
- [ ] With VoiceOver or TalkBack, focus a term in each of the 9 UI locales → the hint "Shows what {term} means" is read in that locale with the term name filled in; opening the sheet announces the term name → AC-15

## Commands
- [x] Paste `supabase/tests/glossary_check.sql` into the SQL editor → the report error lists only PASS lines (RLS, guest and member refusals, slug, name, definition, and form rules, composite FK, unique lowercased forms, `fetch_glossary` filtering, published rule, `instructions_locale`) and nothing persists → AC-4, AC-5, AC-6, AC-12 (run 2026-12-05: 39 of 39 PASS)
- [x] `pnpm vitest run packages/shared/src/analytics.test.ts` → the two glossary builder tests pass → AC-14

## Value sourcing (milestone 5)
- [ ] `glossary_term_opened.locale`: vary the text's language (translated instructions, English fallback, Learn) and check it follows `instructions_locale` or `en`, never the UI locale → Value sourcing row `glossary_term_opened`

## Acceptance-criteria coverage (milestone 5)
- AC-4: fallback locale step and the check run · AC-5, AC-6: the check run · AC-12: the check run · AC-14: web, mobile, consent, and builder test steps · AC-15: locale strings, screen reader, and wrapping steps
