# Verify: strainer and muddler as gear · spec 0094 · updated 2026-12-25
_Steps derived from spec 0094 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual
- [ ] Open Pantry, My gear (web and mobile) → five tools (shaker, mixing glass, blender, strainer, muddler) inside the labelled tools group, with the strainer hint; ticking strainer and muddler saves and survives a reload → AC-5, AC-10
- [ ] Own only a shaker, search "mojito" and "daiquiri" → the Mojito shows "Needs a muddler", the Daiquiri shows "Needs a strainer"; turn on only my gear → both disappear and the page still fills to 20 → AC-5, AC-6, AC-7
- [ ] Own no tools, find a shaken, strained, and muddled drink on search and on pantry drink ideas (web and mobile) → chips "Needs a shaker", "Needs a strainer", "Needs a muddler", in that order, as text → AC-6, AC-7
- [ ] Own only a shaker, a stirred drink with a strainer → only "Needs a strainer" (the shaker covers the mixing glass, nothing covers a strainer) → AC-5, AC-6
- [ ] Admin recipe form, edit a recipe whose tools came from the classifier and change only its name → `extra_tools_source` stays `classifier`; tick "Needs a muddler" and save → `{strainer,muddler}` or `{muddler}` with source `admin` → AC-4
- [ ] Admin recipe form, create a recipe with both boxes unticked → `extra_tools = {}`, source `admin` → AC-4
- [ ] Approve a community submission with "Needs a strainer" ticked → the new recipe has `{strainer}` with source `admin` → AC-4
- [ ] AI drink ideas with only a shaker owned, ask for a muddled drink → the idea either needs no muddler or the retry hint names the muddler; with no gear row, the prompt and results are as before → AC-8
- [ ] Sign out, or use a guest with no gear row → no chips anywhere, nothing hidden; mocktails only mode with gear on hides strainer and muddler drinks the same way as shaker drinks → AC-9
- [ ] Recipe page, Bartender Mode, hero search, and admin list → unchanged, no tool chips → AC-9
- [ ] Switch the web app to each of the nine locales on Pantry and the admin form → every new label and hint is translated, no raw keys → AC-10

## Commands
- [x] Paste `supabase/tests/strainer_muddler_gear_check.sql` into the SQL editor → the raised report shows only PASS lines → AC-1, AC-4, AC-5, AC-6, AC-9
- [ ] `select count(*) from recipes where deleted_at is null and extra_tools is null` → 0 → AC-3
- [x] `pnpm vitest run packages/shared/src/gear.test.ts packages/shared/src/adminRecipes.test.ts packages/shared/src/submissions` → all pass → AC-4, AC-7
- [x] `pnpm vitest run supabase/functions/generate-drink-idea` → all pass → AC-8
- [ ] `pnpm --filter web test:a11y` on Pantry, search, and the admin recipe form → no serious or critical violation (owed: the spec 0058 axe suite is not built yet, feature 61) → AC-10
- [ ] Search the code for `missingTool\b` and `missing_tool\b` outside migrations and docs → no hits; `["recipes","detail"]` rows carry no tool field → AC-7, AC-11

## Acceptance-criteria coverage
- AC-1 · SQL check (pairing, subset, source)
- AC-2 · classifier vitest suite (admin values never overwritten)
- AC-3 · null count command
- AC-4 · admin form steps, approval step, SQL check, shared vitest
- AC-5 · My gear step, shaker only search steps, SQL check
- AC-6 · search and drink ideas steps, SQL check
- AC-7 · chip order step, shared vitest, code search
- AC-8 · AI drink ideas step, generate-drink-idea vitest
- AC-9 · unset and mocktails step, unchanged surfaces step, SQL check
- AC-10 · My gear step, locale step, a11y command (owed)
- AC-11 · code search command
