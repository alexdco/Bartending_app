-- Hand run database checks for spec 0075 (filter by glassware and tools),
-- build plan task 3: match_recipes_to_pantry with use_gear (AC-3, AC-5 to
-- AC-7, AC-11, AC-14, AC-15). Paste into the Supabase SQL editor after
-- applying 20261201130000_gear_drink_ideas.sql.
--
-- Runs inside begin ... rollback. The DO block always ends by raising an
-- exception, so every seeded user, pantry row, and gear row is rolled back.
-- The exception message IS the report: a PASS/FAIL line per check. Errors
-- come back as ERR:<sqlstate>:<message>.
-- pg_temp.match_recipes_to_pantry_old is the function exactly as it was
-- before the migration (from 20261119150000_mocktails_only_lists.sql), so
-- default calls are compared with it (AC-5).
-- Spec: docs/specs/0075-filter-glassware-tools/index.md

begin;

create function pg_temp.match_recipes_to_pantry_old(
  max_ratio real default 0.25,
  page_limit integer default 20,
  page_offset integer default 0,
  locale text default 'en'::text,
  mocktails_only boolean default false
)
returns table (id uuid, name text, image_url text, alcoholic_status text, missing_ratio real, missing_ingredients jsonb, base_name text)
language plpgsql
stable
set search_path = ''
as $function$
declare
  resolved_locale text;
begin
  if auth.uid() is null then
    raise exception 'no active session' using errcode = '28000';
  end if;

  resolved_locale := public.resolve_locale(locale);

  return query
  with recipe_totals as (
    -- total_count still counts every line, so "x of y" describes the whole
    -- recipe; a recipe made only of staples is excluded below.
    select
      ri.recipe_id,
      count(*) as total_count,
      count(*) filter (where not i.is_staple) as non_staple_count
    from public.recipe_ingredients ri
    join public.ingredients i on i.id = ri.ingredient_id
    group by ri.recipe_id
  ),
  recipe_missing as (
    select
      ri.recipe_id,
      count(*) filter (where pi.ingredient_id is null and not i.is_staple) as missing_count,
      jsonb_agg(
        jsonb_build_object('id', i.id, 'name', coalesce(it.name, i.name))
        order by coalesce(it.name, i.name) asc
      ) filter (where pi.ingredient_id is null and not i.is_staple) as missing_ingredients
    from public.recipe_ingredients ri
    join public.ingredients i on i.id = ri.ingredient_id
    left join public.ingredient_translations it
      on it.ingredient_id = i.id and it.locale = resolved_locale
    left join public.pantry_items pi
      on pi.ingredient_id = ri.ingredient_id
      and pi.user_id = auth.uid()
      -- Spec 0063 AC-7: in the mode, pantry rows outside the visible
      -- ingredients are ignored by matching.
      and (not match_recipes_to_pantry_old.mocktails_only
           or pi.ingredient_id in (select v.id from public.mocktail_visible_ingredients v))
    group by ri.recipe_id
  ),
  scored as (
    select
      r.id,
      coalesce(rt.name, r.name) as name,
      r.image_url,
      r.alcoholic_status,
      (rm.missing_count::real / rt2.total_count::real) as missing_ratio,
      coalesce(rm.missing_ingredients, '[]'::jsonb) as missing_ingredients,
      r.name as base_name
    from public.recipes r
    left join public.recipe_translations rt
      on rt.recipe_id = r.id and rt.locale = resolved_locale
    join recipe_totals rt2 on rt2.recipe_id = r.id
    join recipe_missing rm on rm.recipe_id = r.id
    where r.deleted_at is null
      and rt2.non_staple_count > 0
      and (
        (rm.missing_count::real / rt2.total_count::real) <= max_ratio
        or rm.missing_count = 1
      )
      -- Spec 0063 AC-5: filtered before limit and offset.
      and (not match_recipes_to_pantry_old.mocktails_only
           or r.id in (select ms.id from public.mocktail_safe_recipes ms))
  )
  select s.id, s.name, s.image_url, s.alcoholic_status, s.missing_ratio, s.missing_ingredients, s.base_name
  from scored s
  order by s.missing_ratio asc, s.name asc, s.id asc
  limit least(greatest(page_limit, 1), 50)
  offset greatest(page_offset, 0);
end;
$function$;

-- Sets the caller for auth.uid() without changing role (the SQL editor role
-- bypasses RLS, but both functions filter pantry and gear by auth.uid()).
create function pg_temp.as_user(p_user uuid)
returns void
language sql
as $$
  select set_config('request.jwt.claims',
    jsonb_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;

create function pg_temp.run_as(p_role text, p_claims jsonb, p_sql text)
returns text
language plpgsql
as $$
declare
  v_out text;
begin
  perform set_config('request.jwt.claims', coalesce(p_claims::text, ''), true);
  execute format('set local role %I', p_role);
  -- EXECUTE ... INTO fails on a write with no RETURNING, and the exception
  -- block then rolls the write back. So give such writes a RETURNING.
  if p_sql ~* '^\s*(insert|update|delete)\M' and p_sql !~* '\mreturning\M' then
    p_sql := p_sql || ' returning 1';
  end if;
  begin
    execute p_sql into v_out;
  exception when others then
    execute 'reset role';
    return 'ERR:' || sqlstate || ':' || sqlerrm;
  end;
  execute 'reset role';
  return coalesce(v_out, 'ok');
end;
$$;

create function pg_temp.claims(p_user uuid)
returns jsonb
language sql
as $$
  select jsonb_build_object('sub', p_user, 'role', 'authenticated', 'is_anonymous', false);
$$;

create function pg_temp.line(p_ok boolean, p_label text, p_detail text)
returns text
language sql
as $$
  select format(E'\n%s %s (%s)', case when p_ok then 'PASS' else 'FAIL' end, p_label, p_detail);
$$;

-- Sets user A's gear (the SQL editor role, so the write always lands).
create function pg_temp.set_gear(p_user uuid, p_tools text[], p_families text[], p_only boolean)
returns void
language sql
as $$
  insert into public.user_gear (user_id, tools, glass_families, only_my_gear)
  values (p_user, p_tools, p_families, p_only)
  on conflict (user_id) do update
    set tools = excluded.tools,
        glass_families = excluded.glass_families,
        only_my_gear = excluded.only_my_gear;
$$;

do $check$
declare
  v_report text := '';
  v_a uuid := gen_random_uuid();
  v_b uuid := gen_random_uuid();
  v_user uuid;
  v_ok boolean;
  v_case record;
  v_res text;
  v_expected int;
begin
  insert into auth.users (id, aud, role, is_anonymous, created_at, updated_at)
  values
    (v_a, 'authenticated', 'authenticated', false, now(), now()),
    (v_b, 'authenticated', 'authenticated', true, now(), now());

  -- A owns every ingredient (every recipe is makeable, so pages are full).
  -- B owns the ingredients of 15 recipes (a realistic partial pantry).
  insert into public.pantry_items (user_id, ingredient_id)
  select v_a, i.id from public.ingredients i;
  insert into public.pantry_items (user_id, ingredient_id)
  select distinct v_b, ri.ingredient_id
  from public.recipe_ingredients ri
  where ri.recipe_id in (
    select r.id from public.recipes r where r.deleted_at is null order by r.name limit 15
  );

  -- AC-5: default calls equal the pre migration function, with the new
  -- columns null and hidden_by_gear 0. A has a gear row with everything set
  -- and only_my_gear on, so use_gear false must ignore it.
  perform pg_temp.set_gear(v_a, '{}', '{}', true);
  v_ok := true;
  for v_case in
    select u, ratio, off, mo, loc
    from unnest(array[v_a, v_b]) u
    cross join unnest(array[0.25::real, 1.0::real]) ratio
    cross join unnest(array[0, 20]) off
    cross join unnest(array[false, true]) mo
    cross join unnest(array['en', 'es']) loc
  loop
    perform pg_temp.as_user(v_case.u);
    if exists (
      (select o.id, o.name, o.image_url, o.alcoholic_status, o.missing_ratio, o.missing_ingredients, o.base_name, o.ord
       from pg_temp.match_recipes_to_pantry_old(v_case.ratio, 20, v_case.off, v_case.loc, v_case.mo)
         with ordinality o(id, name, image_url, alcoholic_status, missing_ratio, missing_ingredients, base_name, ord))
      except
      (select n.id, n.name, n.image_url, n.alcoholic_status, n.missing_ratio, n.missing_ingredients, n.base_name, n.ord
       from public.match_recipes_to_pantry(v_case.ratio, 20, v_case.off, v_case.loc, v_case.mo)
         with ordinality n(id, name, image_url, alcoholic_status, missing_ratio, missing_ingredients, base_name, missing_tools, missing_glass_family, hidden_by_gear, ord))
    ) or (
      select count(*) from pg_temp.match_recipes_to_pantry_old(v_case.ratio, 20, v_case.off, v_case.loc, v_case.mo)
    ) <> (
      select count(*) from public.match_recipes_to_pantry(v_case.ratio, 20, v_case.off, v_case.loc, v_case.mo)
    ) or exists (
      select 1 from public.match_recipes_to_pantry(v_case.ratio, 20, v_case.off, v_case.loc, v_case.mo) n
      where n.missing_tools is not null or n.missing_glass_family is not null or n.hidden_by_gear <> 0
    ) then
      v_ok := false;
      v_report := v_report || format(E'\n  differs: %s', v_case);
    end if;
  end loop;
  v_report := v_report || pg_temp.line(v_ok, 'AC-5 default calls equal the pre migration function', '32 calls');

  -- AC-5: use_gear on with no row (B), or a row with both groups null, is
  -- the same as the default call.
  perform pg_temp.as_user(v_b);
  v_report := v_report || pg_temp.line(
    not exists (
      (select n.id, n.missing_tools, n.missing_glass_family, n.hidden_by_gear from public.match_recipes_to_pantry(1.0, 50, 0, 'en', false, true) n)
      except
      (select o.id, null::text[], null::text, 0 from pg_temp.match_recipes_to_pantry_old(1.0, 50, 0, 'en', false) o)
    ),
    'AC-5 use_gear with no row changes nothing', 'B');
  perform pg_temp.set_gear(v_a, null, null, true);
  perform pg_temp.as_user(v_a);
  v_report := v_report || pg_temp.line(
    not exists (
      (select n.id, n.missing_tools, n.missing_glass_family, n.hidden_by_gear from public.match_recipes_to_pantry(1.0, 50, 0, 'en', false, true) n)
      except
      (select o.id, null::text[], null::text, 0 from pg_temp.match_recipes_to_pantry_old(1.0, 50, 0, 'en', false) o)
    ),
    'AC-5 both groups null changes nothing, even with only_my_gear', 'A');

  -- AC-3, AC-6: tools = {shaker}: no shaker or mixing glass chip, blend
  -- recipes need a blender. Spec 0094: the method tool is one entry of
  -- missing_tools; strainer and muddler entries are checked separately.
  perform pg_temp.set_gear(v_a, '{shaker}', null, false);
  select count(*) filter (where n.missing_tools && array['shaker', 'mixing_glass'])::text
         || ',' || count(*) filter (where 'blender' = any (n.missing_tools))::text
         || ',' || count(*) filter (where r.method = 'blend')::text
    into v_res
  from public.match_recipes_to_pantry(1.0, 50, 0, 'en', false, true) n
  join public.recipes r on r.id = n.id;
  v_report := v_report || pg_temp.line(split_part(v_res, ',', 1) = '0' and split_part(v_res, ',', 2) = split_part(v_res, ',', 3),
    'AC-3 AC-6 shaker covers shake and stir; blend needs a blender', v_res);

  -- AC-3: tools = {mixing_glass}: stirred fine, shaken still needs a shaker.
  perform pg_temp.set_gear(v_a, '{mixing_glass}', null, false);
  select (count(*) filter (where r.method = 'stir' and n.missing_tools && array['shaker', 'mixing_glass', 'blender']))::text
         || ',' || (count(*) filter (where r.method = 'shake' and not ('shaker' = any (coalesce(n.missing_tools, '{}'::text[])))))::text
    into v_res
  from public.match_recipes_to_pantry(1.0, 50, 0, 'en', false, true) n
  join public.recipes r on r.id = n.id;
  v_report := v_report || pg_temp.line(v_res = '0,0', 'AC-3 mixing glass does not cover shake', v_res);

  -- AC-7, AC-11: tools = {shaker}, only_my_gear on: no blend rows, a full
  -- page, hidden_by_gear = every blend recipe A can make, plus (spec 0094)
  -- every recipe that needs a strainer or muddler, each counted once.
  perform pg_temp.set_gear(v_a, '{shaker}', null, true);
  select count(*) into v_expected
  from public.recipes r
  where r.deleted_at is null
    and (r.method = 'blend' or coalesce(r.extra_tools, '{}'::text[]) && array['strainer', 'muddler'])
    and exists (
      select 1 from public.recipe_ingredients ri join public.ingredients i on i.id = ri.ingredient_id
      where ri.recipe_id = r.id and not i.is_staple
    );
  select count(*) filter (where n.missing_tools is not null)::text || ',' || count(*)::text
         || ',' || min(n.hidden_by_gear)::text || ',' || max(n.hidden_by_gear)::text
    into v_res
  from public.match_recipes_to_pantry(1.0, 20, 0, 'en', false, true) n;
  v_report := v_report || pg_temp.line(v_res = format('0,20,%s,%s', v_expected, v_expected),
    'AC-7 AC-11 only_my_gear hides before paging, full page, hidden count', v_res || ' expected 0,20,' || v_expected);

  -- AC-7: page 2 also has no blend rows and stays in order with page 1.
  select count(*)::text into v_res
  from public.match_recipes_to_pantry(1.0, 20, 20, 'en', false, true) n
  join public.recipes r on r.id = n.id
  where r.method = 'blend';
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-7 later pages hide blend too', v_res);

  -- AC-6, AC-7: glass never hides. glass_families = {} gives every row with
  -- a family a note, and the row count is unchanged.
  perform pg_temp.set_gear(v_a, null, '{}', true);
  select count(*) filter (where n.missing_glass_family is distinct from public.glass_family_of(r.glass))::text
         || ',' || count(*)::text
    into v_res
  from public.match_recipes_to_pantry(1.0, 50, 0, 'en', false, true) n
  join public.recipes r on r.id = n.id;
  v_report := v_report || pg_temp.line(v_res = '0,50', 'AC-6 AC-7 glass notes every family and never hides', v_res);

  -- AC-7: tools = {} hides every shake, stir, and blend recipe.
  perform pg_temp.set_gear(v_a, '{}', null, true);
  select count(*)::text into v_res
  from public.match_recipes_to_pantry(1.0, 50, 0, 'en', false, true) n
  join public.recipes r on r.id = n.id
  where r.method in ('shake', 'stir', 'blend');
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-7 no tools hides every tool drink', v_res);

  -- AC-15: mocktails only and only_my_gear together.
  select count(*) filter (where n.id not in (select ms.id from public.mocktail_safe_recipes ms)
                          or r.method in ('shake', 'stir', 'blend'))::text
         || ',' || count(*)::text
    into v_res
  from public.match_recipes_to_pantry(1.0, 50, 0, 'en', true, true) n
  join public.recipes r on r.id = n.id;
  v_report := v_report || pg_temp.line(split_part(v_res, ',', 1) = '0' and split_part(v_res, ',', 2) <> '0',
    'AC-15 mocktails and gear filters apply together', v_res);

  -- AC-14: as the real authenticated role, A's call works under RLS, and B
  -- never sees A's gear.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    'select count(*)::text from public.match_recipes_to_pantry(1.0, 50, 0, ''en'', false, true) n join public.recipes r on r.id = n.id where r.method in (''shake'', ''stir'', ''blend'')');
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-14 the authenticated role reads its own gear', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b),
    'select count(*) filter (where n.missing_tools is not null or n.hidden_by_gear <> 0)::text from public.match_recipes_to_pantry(1.0, 50, 0, ''en'', false, true) n');
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-14 B''s drink ideas ignore A''s gear', v_res);

  -- No session: still the existing error, with or without use_gear.
  v_res := pg_temp.run_as('anon', null, 'select count(*)::text from public.match_recipes_to_pantry(0.25, 20, 0, ''en'', false, true)');
  v_report := v_report || pg_temp.line(v_res like 'ERR:28000:%', 'no session still raises 28000', v_res);

  raise exception 'gear_drink_ideas_check report:%', v_report;
end;
$check$;

rollback;
