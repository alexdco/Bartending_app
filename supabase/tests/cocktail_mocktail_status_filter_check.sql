-- Hand run database checks for the Cocktail and Mocktail search filters.
-- Paste into the Supabase SQL editor after applying
-- 20261227120000_cocktail_mocktail_status_filter.sql.
--
-- Read only. The DO block always ends by raising an exception, so nothing
-- persists either way. The exception message IS the report: a PASS/FAIL line
-- per check.

begin;

do $check$
declare
  report text := '';
  n integer;
  expected integer;
begin
  -- 1. 'cocktail' returns exactly the alcoholic and optional recipes.
  select count(*) into n from public.search_recipes(status_filter => 'cocktail', page_limit => 50);
  select least(count(*), 50) into expected from public.recipes
    where deleted_at is null and alcoholic_status in ('alcoholic', 'optional');
  report := report || format(E'\n%s 1 cocktail page size %s (expected %s)',
    case when n = expected then 'PASS' else 'FAIL' end, n, expected);

  select count(*) into n
  from generate_series(0, 4000, 50) o
  cross join lateral public.search_recipes(status_filter => 'cocktail', page_limit => 50, page_offset => o) s
  where s.alcoholic_status not in ('alcoholic', 'optional');
  report := report || format(E'\n%s 1b cocktail rows with another status: %s',
    case when n = 0 then 'PASS' else 'FAIL' end, n);

  -- 2. 'mocktail' returns non alcoholic recipes plus full mocktail versions, nothing else.
  select count(*) into n
  from generate_series(0, 4000, 50) o
  cross join lateral public.search_recipes(status_filter => 'mocktail', page_limit => 50, page_offset => o) s
  where s.alcoholic_status <> 'non_alcoholic'
    and s.id not in (select mv.id from public.mocktail_version_recipes mv);
  report := report || format(E'\n%s 2 mocktail rows outside the union: %s',
    case when n = 0 then 'PASS' else 'FAIL' end, n);

  select count(distinct s.id) into n
  from generate_series(0, 4000, 50) o
  cross join lateral public.search_recipes(status_filter => 'mocktail', page_limit => 50, page_offset => o) s;
  select count(*) into expected from public.recipes r
    where r.deleted_at is null
      and (r.alcoholic_status = 'non_alcoholic'
           or r.id in (select mv.id from public.mocktail_version_recipes mv));
  report := report || format(E'\n%s 2b mocktail total %s (expected %s)',
    case when n = expected then 'PASS' else 'FAIL' end, n, expected);

  -- 3. The old values are unchanged (shipped mobile builds).
  select count(*) into n
  from generate_series(0, 4000, 50) o
  cross join lateral public.search_recipes(status_filter => 'non_alcoholic', page_limit => 50, page_offset => o) s
  where s.alcoholic_status <> 'non_alcoholic';
  report := report || format(E'\n%s 3 non_alcoholic still exact: %s stray rows',
    case when n = 0 then 'PASS' else 'FAIL' end, n);

  select count(*) into n
  from generate_series(0, 4000, 50) o
  cross join lateral public.search_recipes(mocktail_version_only => true, page_limit => 50, page_offset => o) s
  where s.id not in (select mv.id from public.mocktail_version_recipes mv);
  report := report || format(E'\n%s 3b mocktail_version_only still exact: %s stray rows',
    case when n = 0 then 'PASS' else 'FAIL' end, n);

  -- 4. A text query still narrows the mocktail filter.
  select count(*) into n from public.search_recipes(query => 'lime', status_filter => 'mocktail', page_limit => 50) s
    where s.alcoholic_status <> 'non_alcoholic'
      and s.id not in (select mv.id from public.mocktail_version_recipes mv);
  report := report || format(E'\n%s 4 query plus mocktail stays inside the union: %s stray rows',
    case when n = 0 then 'PASS' else 'FAIL' end, n);

  raise exception 'REPORT:%', report;
end
$check$;

rollback;
