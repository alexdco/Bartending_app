# Verify: Technique glossary links · spec 0084 · updated 2026-12-05
_Steps derived from spec 0084 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

Milestone 1 (thin thread on web). Tracer data: one term, `dry-shake`, English only. White Lady (`ad56493f-0bce-481b-95e3-c13e32e6d7f2`) has its own instructions in every locale; The Clover Club Cocktail (`771fd259-d4d5-488d-9ba7-a5a5f10bb7b8`) has no translations, so it falls back to English.

## UI / manual
- [ ] Open `/en/recipes/white-lady-ad56493f-0bce-481b-95e3-c13e32e6d7f2` → "Dry shake" in the instructions has a dotted underline, keeps its original case, and every other character and line break matches the stored text → AC-1
- [ ] View the page source (no JavaScript) → the term markup is already in the HTML → AC-8
- [ ] Click the term → a popover opens anchored to it, with "Dry shake" as the heading, the definition, and a Close button; DevTools shows no network request on open → AC-2, AC-8
- [ ] Press Escape, then click outside, then use Close → each closes it and focus returns to the term → AC-2
- [ ] Tab to the term, press Enter, then Space → each opens it; `aria-expanded` flips to `true` and the popover is a dialog labelled by the term name → AC-2, AC-15
- [ ] Narrow the window until "Dry shake" sits at a line end → it splits across the line like plain text → AC-15
- [ ] Open `/es/recipes/white-lady-…` → Spanish instructions, no links (no Spanish terms yet), page otherwise unchanged → AC-4, AC-5
- [ ] Open `/es/recipes/the-clover-club-cocktail-771fd259-d4d5-488d-9ba7-a5a5f10bb7b8` → English instructions with "Dry shake" linked and the English definition; the Close label is "Cerrar" → AC-4
- [ ] On a recipe with a saved version (spec 0083), switch to the version → its instructions are plain, no links → AC-11
- [ ] Print preview the recipe → the term prints as plain text, no underline, no popover → AC-11
- [ ] Make the glossary read fail (for example, point `fetch_glossary` at a bad name locally) → instructions render exactly as before, no message, one `[glossary]` server log line → AC-10 (Sentry pending feature 20)

## Commands
- [ ] `select * from public.fetch_glossary('en')` → one row, `dry-shake`, four forms, `learn_article` null → AC-5
- [ ] `select count(*) from public.fetch_glossary('es')` and `('xx')` → 0, no error → AC-5
- [ ] `select instructions_locale from public.fetch_recipe_detail('ad56493f-0bce-481b-95e3-c13e32e6d7f2', l)` for `en`, `es`, `ja`, `zh` → the same locale; for the Clover Club with `es` → `en` → AC-4
- [ ] As `anon`, insert into each glossary table → refused → AC-12
- [ ] Insert a second form `DRY SHAKE` for `en` (as the service role, inside `begin … rollback`) → rejected by `glossary_term_forms_locale_form_key` → AC-12
- [ ] `npx vitest run packages/shared/src/glossary.test.ts` → all pass (longest form wins, first occurrence only, boundaries, folding, substring locales, exact rejoin) → AC-3

## Value sourcing
- [ ] Text locale: vary the page locale between one with its own instructions and one without; the links follow `instructions_locale`, not the UI locale → Value sourcing row 1
- [ ] Linkable terms: set `link_in_text = false` on `dry-shake` (in a rolled back transaction) → `fetch_glossary('en')` returns nothing → Value sourcing row 3
- [ ] Popover labels: the Close label follows the UI locale while the heading and definition follow the text locale → Value sourcing rows 6, 7

## Acceptance-criteria coverage
- AC-1: UI step 1 · AC-2: UI steps 3 to 5 · AC-3: vitest · AC-4: UI steps 7, 8 and the `instructions_locale` command · AC-5: `fetch_glossary` commands · AC-8: UI steps 2, 3 · AC-10: failure step · AC-11: version and print steps · AC-12: the two refusal commands · AC-15: keyboard and wrap steps (strings and the full accessibility pass come in milestone 5)
- Not yet in scope: AC-6, AC-7 (milestone 3), AC-9 (milestone 2), AC-13 (milestone 4), AC-14 (milestone 5)
