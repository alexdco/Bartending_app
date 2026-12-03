# Verify: Drink strength estimate · spec 0078 · updated 2026-12-02
_Steps derived from spec 0078 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## Thread (build plan task 1)

### UI / manual
- [ ] Open `/en/recipes/negroni-b7e87815-6316-4b9e-988c-6b3d4dfb44fe` → the header meta row, after the status and glass chips, reads "≈ 22% ABV · 1.3 standard drinks (19 g alcohol)" → AC-1, AC-3, AC-4
- [ ] Same page in `/fr/...` → "≈ 22 % vol. · 1,9 verre standard (19 g d’alcool)": 10 g per drink and a decimal comma → AC-4, AC-7
- [ ] Same page in `/ru/...` → "Крепость: ≈ 22 % · Стандартных порций: 1,9 · Алкоголь: 19 г" → AC-7, AC-13
- [ ] With a screen reader, the line is announced with "Estimated strength" before it → AC-4
- [ ] Turn on "Make it a mocktail" on the Negroni → the strength line disappears; turn it off → it returns → AC-1
- [ ] Open a community recipe (one with "Submitted by") → no strength line → AC-1
- [ ] Open any recipe whose ingredients have no reviewed ABV yet → no line (the `insufficient` text arrives in task 2) → AC-1, AC-2
- [ ] Open an alcohol free recipe → no line → AC-1, AC-2

### Commands
- [ ] `pnpm --filter @bartendingapp/shared exec vitest run src/strength.test.ts` → 16 pass (Negroni, top up, garnish, insufficient, none, 0% guard, blend, dilution, ranges, under wording, part note, units) → AC-2, AC-3, AC-4, AC-5, AC-7
- [ ] SQL editor: `select column_name, data_type from information_schema.columns where table_schema = 'public' and table_name = 'ingredients' and column_name in ('abv', 'volume_role', 'strength_reviewed_at');` → three rows (numeric, text, timestamptz) → AC-9
- [ ] SQL editor: `select e->>'name', e->'abv', e->'volume_role', jsonb_array_length(e->'na_swaps') from public.fetch_recipe_detail('b7e87815-6316-4b9e-988c-6b3d4dfb44fe', 'en') d, jsonb_array_elements(d.ingredients) e;` → Gin 40, Campari 24, Sweet Vermouth 16, and each still has its mocktail swap (spec 0076 fields kept) → AC-9
- [ ] SQL editor, as a signed in non admin: `admin_set_ingredient_strength` → `42501`, nothing changes → AC-11
- [ ] SQL editor, as an admin: `admin_set_ingredient_strength(<a citrus id>, 5.0, null)` → `22023`; unknown id → `P0002` → AC-9, AC-11
- [ ] SQL editor, as `anon` or `authenticated`: `apply_ingredient_strength('[]')` → permission denied (`42501`) → AC-10
- [ ] SQL editor, as service role: `apply_ingredient_strength` with one good row and one `abv` on a citrus row → `22023`, and the good row is not written → AC-10

### Value sourcing
- [ ] Per line ml: change a Negroni line's unit in a test fixture to `part`, `dash`, `drop`, and `each` → 30 ml per part, `COUNTED_UNIT_ML` for dash, 0.05 ml per drop, `each` gives `insufficient` (covered by `usableVolume` tests) → AC-3
- [ ] Alcoholic or not: a line with a null category never reads as alcoholic and makes the recipe `insufficient`, never `none` → AC-2
- [ ] ABV per line: set Gin's `abv` to null in a fixture → `insufficient`; set every alcoholic `abv` to 0 → `none` → AC-2
- [ ] Garnish or liquid: a measured "1 cup" of ice with role `garnish` doesn't change the ABV; a soda line with no amount and role `liquid` or null gives `drinksOnly` → AC-2, AC-3
- [ ] Dilution: the same lines read 20% water stirred, 25% shaken, 0% built or with a null method, matching `defaultDilutionFor` → AC-3
- [ ] Grams per drink: switch locale `en` (14 g) to `fr` (10 g) → 1.3 becomes 1.9 standard drinks, grams unchanged → AC-7
- [ ] Ethanol density: grams = alcohol ml × 0.789 (Negroni: 23.66 ml → 19 g) → AC-3
- [ ] Number formatting: decimal comma in `fr` and `ru`, a no break space before `%` where the locale uses one → AC-4

## Acceptance-criteria coverage (so far)
- AC-1: the header placement, mocktail and community hiding, and hiding outside `full` are checked above; the `drinksOnly` and `insufficient` rendering come in task 2, mobile in task 3
- AC-2, AC-3, AC-5, AC-7: the estimator tests and value sourcing steps
- AC-4: `full` wording checked; `drinksOnly` and `insufficient` wording come in task 2
- AC-9: the column, RPC, and type steps
- AC-10, AC-11: the RPC permission and rule steps (the scripts and admin field come in tasks 4 and 5)
- AC-6, AC-8, AC-12, AC-13, AC-14: later tasks
