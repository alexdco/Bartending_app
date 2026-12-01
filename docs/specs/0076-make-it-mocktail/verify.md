# Verify: Make it a mocktail · spec 0076 · updated 2026-12-01
_Steps derived from spec 0076 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## Commands

- [ ] Paste `supabase/tests/make_it_mocktail_check.sql` into the Supabase SQL editor and run it → the error message lists 9 lines, every one `PASS` (twelve non alcoholic ingredients, no null category in recipes, no stale review, rank 9 rejected, rank 8 accepted, authenticated insert rejected, no alcoholic substitute in `na_swaps`, `na_swaps` capped and empty on non alcoholic lines, Negroni 3 of 3) → AC-13, AC-14
- [ ] `select line from public.recipes r cross join lateral public.fetch_recipe_detail(r.id, 'es') d cross join lateral jsonb_array_elements(d.ingredients) line where r.name = 'Negroni' and r.deleted_at is null;` → line names are Spanish ("Ginebra", "Vermut dulce"), each line has `swaps_reviewed` false and one `na_swaps` entry with `category` `other` and `allergens` null; a swap name falls back to English until `translate-catalog` runs → AC-14 (value sourcing: swap name localized by `p_locale`, English fallback)
- [ ] Same query with a recipe that has a citrus or staple line → those lines carry `na_swaps` `[]` and `swaps_reviewed` false → AC-14
- [ ] `npx vitest run packages/shared/src/mocktailVersion.test.ts` → all pass: eligibility, every line kind, picks with fallback, ranges, "top up" ratio phrases, allergen tags, overlap, two lines to one swap, fail closed mapping → AC-1, AC-3 to AC-9, AC-14, AC-15 (counts)

## Acceptance-criteria coverage

- AC-1: eligibility unit tests (UI step owed by the web and mobile milestones)
- AC-3 to AC-9: `buildMocktailVersion` unit tests (UI steps owed)
- AC-13: SQL check lines 1 to 3 (seed and translations owed by the finish milestone)
- AC-14: SQL check lines 4 to 9, the localized detail call
- AC-2, AC-10 to AC-12, AC-15 to AC-17: owed by later milestones
