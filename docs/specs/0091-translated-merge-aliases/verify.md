# Verify: translated merge aliases · spec 0091 · updated 2026-12-11
_Steps derived from spec 0091 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## Before apply: en snapshot (AC-6)

Taken on `BartendingAppWeb` on 2026-12-11, before the migration, with the default call (Popular, no filters). The query below reproduces it.

```sql
select q, count(*) as n, md5(string_agg(x.id::text, ',' order by x.ord)) as ids_md5,
       string_agg(x.name, ' | ' order by x.ord) filter (where x.ord <= 3) as top3
from unnest(array['long island tea','margarita','vodka','cuba libra','punch']) q
cross join lateral (select s.*, row_number() over () as ord from public.search_recipes(q) s) x
group by q order by q;
```

| query | rows | ids_md5 | top 3 |
|---|---|---|---|
| cuba libra | 1 | `9edc0e418da366c3080d60c5b0ce2229` | Cuba Libre |
| long island tea | 3 | `f3080aa31c5df91a7915d089c933dfff` | Long Island Iced Tea, Radioactive Long Island Iced Tea, Long Island Express |
| margarita | 3 | `ec1f4d5c5933a98a4ae0109a23574c2a` | Margarita, House Margarita, Whitecap Margarita |
| punch | 15 | `90e3b6f010c73063b18ea3bab4cc2df7` | Planter's Punch, Rum Punch, Cranberry Punch |
| vodka | 20 | `1eec72aee5425dd0f9702f952d3f9a33` | Vodka Tonic, Vodka Martini, Vodka Sunrise |

Note: live `recipe_aliases` holds no `merge` rows and its source check does not accept `merge` (spec 0056 slice 5, `20261114180000_merge_aliases.sql`, is not applied live). The English half of the alias tier is empty today, so these English results come only from the name and ingredient tiers.

## Commands
- [ ] Apply `supabase/migrations/20261211120000_translated_merge_aliases.sql` in the SQL editor → `commit` with no error → AC-1, AC-3 to AC-7
- [ ] `select to_regprocedure('public.merge_alias_names(text)') is not null` → true → AC-7
- [ ] Run the snapshot query above again → the same 5 rows, the same `ids_md5` → AC-6
- [ ] Paste `supabase/tests/translated_merge_aliases_check.sql` into the SQL editor → the raised report shows only PASS lines (the English alias line reports SKIP while spec 0056 slice 5 is unapplied) → AC-1 to AC-7
- [ ] Run the Supabase security advisor → no new finding about `merge_alias_names` beyond the expected definer note → AC-7
- [ ] As anon, the helper's own source: `begin; set local role anon; select locale, count(*) from (select 'es' locale, * from public.merge_alias_names('es') union all select 'pt', * from public.merge_alias_names('pt') union all select 'fr', * from public.merge_alias_names('fr')) m group by 1; rollback;` → es 5, pt 5, fr 0 (10 stored old names live; the spec counted 9, pt also has `Cuba Libra`) → value sourcing: `merged_into_recipe_id` and the hidden recipe's own locale row
- [ ] As anon, each of the 9 stored old names in its own locale, default call, kept recipe in the first 3 rows: `begin; set local role anon; select name from public.search_recipes('<old name>', locale => '<es|pt>') limit 3; rollback;` → es `Long Island Tea`, pt `Chá Long Island`, es `Vodka con Tónica`, pt `Vodca e Tônica`, es `Ponche Halloween`, pt `Ponche de Hallowen`, es `Cuba Libra`, es `Ponche de Plantador`, pt `Ponche de Plantador` → AC-2, AC-8
- [ ] Locale edge: pt `Vodca e Tônica` searched with `locale => 'es'` and with the default `en` → the kept recipe is not found through the old name (it may still appear by ordinary name match) → AC-3, value sourcing: locale from `resolve_locale`

## UI / manual
- [ ] Web, signed out, switch to Português, search `Vodca e Tônica` → Vodka Tônica in the first 3 results → AC-1, AC-2, AC-8
- [ ] Web, signed in, Português, search `Ponche de Hallowen` → Ponche de Dia das Bruxas in the first 3 results → AC-1, AC-2
- [ ] Web, English, search `margarita` → the same list as before the migration → AC-6

## Acceptance-criteria coverage
- AC-1: check script (es, pt, zh CJK), 9 old names, web pt searches
- AC-2: check script precondition and every search as anon, web signed out and signed in
- AC-3: check script (pt vs es isolation, English alias line), locale edge step
- AC-4: check script (two old names, own name plus old name)
- AC-5: check script (cleared pointer)
- AC-6: en snapshot before and after, check script (en gets nothing from the helper), web English search
- AC-7: check script (shape, definer, grants, unmerged soft deleted, deleted kept, null locale), `to_regprocedure`, security advisor
- AC-8: the 9 stored old names as anon
