-- Hand run database checks for spec 0081 (taste based discovery), build
-- task 4: recommend_recipes and match_recipes_to_pantry with taste terms.
-- Paste into the Supabase SQL editor after applying
-- 20261204140000_taste_recommendations_pantry.sql.
--
-- AC-15 parity: the previous bodies of both functions (the ones in
-- supabase/rollbacks/20261204140000_taste_recommendations_pantry_down.sql)
-- are loaded below as pg_temp.old_recommend_recipes and
-- pg_temp.old_match_recipes_to_pantry. For a user with no profile, the new
-- functions must return the same rows, values, and order, page by page.
--
-- Runs inside begin ... rollback. The DO block always ends by raising an
-- exception, so every seeded user, pantry, and profile is rolled back. The
-- exception message IS the report: a PASS/FAIL line per check.
-- Spec: docs/specs/0081-taste-based-discovery/index.md

begin;

create function pg_temp.run_as(p_role text, p_claims jsonb, p_sql text)
returns text
language plpgsql
as $$
declare
  v_out text;
begin
  perform set_config('request.jwt.claims', coalesce(p_claims::text, ''), true);
  execute format('set local role %I', p_role);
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

-- One page of recommendations as text: id:score in order, then '#' and the count.
create function pg_temp.rec_sql(p_fn text, p_args text)
returns text
language sql
as $$
  select format(
    'select coalesce(string_agg(x.id::text || '':'' || x.score::text, '','' order by x.ord), '''') || ''#'' || count(*)::text from (select r.*, row_number() over () as ord from %s(%s) r) x',
    p_fn, p_args);
$$;

-- One page of drink ideas as text: every column that reaches the client.
-- Spec 0094 replaced missing_tool text with missing_tools text[] in the live
-- function, while the old body keeps missing_tool. The tools are read through
-- to_jsonb so either shape works: '+' joined names, or null when none.
create function pg_temp.match_sql(p_fn text, p_args text)
returns text
language sql
as $$
  select format(
    'select coalesce(string_agg(concat_ws('':'', x.id, x.name, x.missing_ratio, x.missing_ingredients, coalesce(nullif(array_to_string(array(select jsonb_array_elements_text(case when jsonb_typeof(to_jsonb(x) -> ''missing_tools'') = ''array'' then to_jsonb(x) -> ''missing_tools'' end)), ''+''), ''''), to_jsonb(x) ->> ''missing_tool''), x.missing_glass_family, x.hidden_by_gear), '','' order by x.ord), '''') || ''#'' || count(*)::text from (select r.*, row_number() over () as ord from %s(%s) r) x',
    p_fn, p_args);
$$;

-- The previous bodies, renamed into pg_temp (generated from the rollback).
create function pg_temp.old_recommend_recipes(
  recent_recipe_ids uuid[] default '{}'::uuid[],
  current_recipe_id uuid default null::uuid,
  page_limit integer default 20,
  page_offset integer default 0,
  locale text default 'en'::text,
  mocktails_only boolean default false
)
returns table (id uuid, name text, image_url text, alcoholic_status text, score real, base_name text)
language plpgsql
stable
set search_path = ''
as $function$
declare
  capped_recent_ids uuid[];
  resolved_locale text;
begin
  if auth.uid() is null then
    raise exception 'no active session' using errcode = '28000';
  end if;

  resolved_locale := public.resolve_locale(locale);

  select coalesce(array_agg(distinct rid), '{}'::uuid[])
  into capped_recent_ids
  from (
    select r.id as rid
    from unnest(coalesce(recent_recipe_ids, '{}'::uuid[])) with ordinality as t(id, ord)
    join public.recipes r on r.id = t.id and r.deleted_at is null
    order by t.ord
    limit 20
  ) capped;

  return query
  with weighted_ingredients as (
    select pi.ingredient_id, 1.0::real as weight
    from public.pantry_items pi
    where pi.user_id = auth.uid()
    union all
    select ri.ingredient_id, 0.75::real as weight
    from public.favorites f
    join public.recipe_ingredients ri on ri.recipe_id = f.recipe_id
    where f.user_id = auth.uid()
    union all
    select ri.ingredient_id, 0.5::real as weight
    from public.recipe_ingredients ri
    where ri.recipe_id = any (capped_recent_ids)
    union all
    select ri.ingredient_id,
      case ra.score
        when 5 then 1.0::real
        when 4 then 0.6::real
      end as weight
    from public.ratings ra
    join public.recipe_ingredients ri on ri.recipe_id = ra.recipe_id
    where ra.user_id = auth.uid()
      and ra.score >= 4
  ),
  ingredient_weights as (
    select ingredient_id, max(weight) as weight
    from weighted_ingredients
    group by ingredient_id
  ),
  recipe_totals as (
    select ri.recipe_id, count(*) as total_count
    from public.recipe_ingredients ri
    group by ri.recipe_id
  ),
  scored as (
    select
      r.id,
      coalesce(rt.name, r.name) as name,
      r.image_url,
      r.alcoholic_status,
      (sum(coalesce(iw.weight, 0)) / rt2.total_count::real) as score,
      r.name as base_name
    from public.recipes r
    left join public.recipe_translations rt
      on rt.recipe_id = r.id and rt.locale = resolved_locale
    join recipe_totals rt2 on rt2.recipe_id = r.id
    join public.recipe_ingredients ri on ri.recipe_id = r.id
    left join ingredient_weights iw on iw.ingredient_id = ri.ingredient_id
    where r.deleted_at is null
      and (current_recipe_id is null or r.id <> current_recipe_id)
      and not exists (
        select 1 from public.favorites f
        where f.user_id = auth.uid() and f.recipe_id = r.id
      )
      and not exists (
        select 1 from public.ratings ra
        where ra.user_id = auth.uid() and ra.recipe_id = r.id
      )
      -- Spec 0063 AC-5: filtered before limit and offset.
      and (not old_recommend_recipes.mocktails_only
           or r.id in (select ms.id from public.mocktail_safe_recipes ms))
    group by r.id, rt.name, r.name, r.image_url, r.alcoholic_status, rt2.total_count
    having sum(coalesce(iw.weight, 0)) > 0
  ),
  scored_page as (
    select s.id, s.name, s.image_url, s.alcoholic_status, s.score, s.base_name
    from scored s
    order by s.score desc, s.name asc, s.id asc
    limit least(greatest(page_limit, 1), 50)
    offset greatest(page_offset, 0)
  ),
  fallback_page as (
    select r.id,
           coalesce(rt.name, r.name) as name,
           r.image_url, r.alcoholic_status, 0::real as score,
           r.name as base_name
    from public.recipes r
    left join public.recipe_translations rt
      on rt.recipe_id = r.id and rt.locale = resolved_locale
    where r.deleted_at is null
      and (current_recipe_id is null or r.id <> current_recipe_id)
      and not exists (
        select 1 from public.favorites f
        where f.user_id = auth.uid() and f.recipe_id = r.id
      )
      and not exists (
        select 1 from public.ratings ra
        where ra.user_id = auth.uid() and ra.recipe_id = r.id
      )
      and (not old_recommend_recipes.mocktails_only
           or r.id in (select ms.id from public.mocktail_safe_recipes ms))
    order by r.name asc, r.id asc
    limit least(greatest(page_limit, 1), 50)
    offset greatest(page_offset, 0)
  )
  select * from scored_page
  where greatest(page_offset, 0) > 0
     or exists (select 1 from scored s)
  union all
  select * from fallback_page
  where greatest(page_offset, 0) = 0
    and not exists (select 1 from scored s);
end;
$function$;

create function pg_temp.old_match_recipes_to_pantry(
  max_ratio real default 0.25,
  page_limit integer default 20,
  page_offset integer default 0,
  locale text default 'en'::text,
  
  mocktails_only boolean default false,
  use_gear boolean default false
)
returns table (
  id uuid,
  name text,
  image_url text,
  alcoholic_status text,
  missing_ratio real,
  missing_ingredients jsonb,
  base_name text,
  missing_tool text,
  missing_glass_family text,
  hidden_by_gear integer
)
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
      and (not old_match_recipes_to_pantry.mocktails_only
           or pi.ingredient_id in (select v.id from public.mocktail_visible_ingredients v))
    group by ri.recipe_id
  ),
  -- Spec 0075: the caller's gear, one row. No user_gear row, use_gear
  -- false, or a null group: that group is unset and labels nothing (AC-5).
  gear as (
    select g.tools, g.glass_families, coalesce(g.only_my_gear, false) as only_my_gear
    from (select 1) as one
    left join public.user_gear g
      on old_match_recipes_to_pantry.use_gear
      and g.user_id = (select auth.uid())
  ),
  scored as (
    select
      r.id,
      coalesce(rt.name, r.name) as name,
      r.image_url,
      r.alcoholic_status,
      (rm.missing_count::real / rt2.total_count::real) as missing_ratio,
      coalesce(rm.missing_ingredients, '[]'::jsonb) as missing_ingredients,
      r.name as base_name,
      -- AC-3: a tool is missing when one is needed, tools is set, and the
      -- user lacks it; a shaker also covers the mixing glass.
      case
        when gr.tools is null then null
        when public.required_tool_of(r.method) is null then null
        when public.required_tool_of(r.method) = any (gr.tools) then null
        when public.required_tool_of(r.method) = 'mixing_glass'
             and 'shaker' = any (gr.tools) then null
        else public.required_tool_of(r.method)
      end as gear_missing_tool,
      -- AC-6: a glass family is missing when glass_families is set and
      -- lacks the recipe's family.
      case
        when gr.glass_families is null then null
        when public.glass_family_of(r.glass) = any (gr.glass_families) then null
        else public.glass_family_of(r.glass)
      end as gear_missing_glass_family,
      gr.only_my_gear as gear_only_my_gear
    from public.recipes r
    left join public.recipe_translations rt
      on rt.recipe_id = r.id and rt.locale = resolved_locale
    join recipe_totals rt2 on rt2.recipe_id = r.id
    join recipe_missing rm on rm.recipe_id = r.id
    cross join gear gr
    where r.deleted_at is null
      and rt2.non_staple_count > 0
      and (
        (rm.missing_count::real / rt2.total_count::real) <= max_ratio
        or rm.missing_count = 1
      )
      -- Spec 0063 AC-5: filtered before limit and offset.
      and (not old_match_recipes_to_pantry.mocktails_only
           or r.id in (select ms.id from public.mocktail_safe_recipes ms))
  ),
  -- AC-7: with only_my_gear on and tools set, a recipe needing a missing
  -- tool is hidden, before limit and offset. Glass never hides.
  flagged as (
    select s.*, (s.gear_only_my_gear and s.gear_missing_tool is not null) as gear_hidden
    from scored s
  )
  select f.id, f.name, f.image_url, f.alcoholic_status, f.missing_ratio, f.missing_ingredients, f.base_name,
         f.gear_missing_tool, f.gear_missing_glass_family,
         -- AC-11: rows the gear filter removed from the whole unpaged result.
         (select count(*) from flagged h where h.gear_hidden)::integer
  from flagged f
  where not f.gear_hidden
  order by f.missing_ratio asc, f.name asc, f.id asc
  limit least(greatest(page_limit, 1), 50)
  offset greatest(page_offset, 0);
end;
$function$;


do $check$
declare
  v_report text := '';
  v_a uuid := gen_random_uuid();  -- pantry and a favorite, no profile
  v_c uuid := gen_random_uuid();  -- empty, no history: cold start
  v_p uuid := gen_random_uuid();  -- same pantry as A, extreme profile
  v_top uuid;
  v_res text;
  v_res2 text;
  v_args text;
  v_ok boolean;
  v_off int;
  v_mode boolean;
  v_gear boolean;
  v_bad int;
begin
  select id into v_top from public.recipes where deleted_at is null order by fame_score desc nulls last, id limit 1;

  insert into auth.users (id, aud, role, is_anonymous, created_at, updated_at)
  values
    (v_a, 'authenticated', 'authenticated', false, now(), now()),
    (v_c, 'authenticated', 'authenticated', true, now(), now()),
    (v_p, 'authenticated', 'authenticated', false, now(), now());

  -- The six most used non staple ingredients, so drink ideas and overlap
  -- both have plenty of rows.
  insert into public.pantry_items (user_id, ingredient_id)
  select u.id, top.id
  from (values (v_a), (v_p)) u(id)
  cross join (
    select i.id from public.ingredients i
    join public.recipe_ingredients ri on ri.ingredient_id = i.id
    where not i.is_staple
    group by i.id order by count(*) desc, i.id limit 6
  ) top;
  insert into public.favorites (user_id, recipe_id) values (v_a, v_top), (v_p, v_top);

  -- AC-15: no profile, recommend_recipes is unchanged: rows, scores, order.
  v_ok := true;
  foreach v_mode in array array[false, true] loop
    foreach v_off in array array[0, 20, 40] loop
      foreach v_args in array array[
        format('''{}''::uuid[], null, 20, %s, ''en'', %L', v_off, v_mode),
        format('''{}''::uuid[], %L::uuid, 20, %s, ''en'', %L', v_top, v_off, v_mode),
        format('array[%L]::uuid[], null, 20, %s, ''es'', %L', v_top, v_off, v_mode)
      ] loop
        v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a), pg_temp.rec_sql('public.recommend_recipes', v_args));
        v_res2 := pg_temp.run_as('authenticated', pg_temp.claims(v_a), pg_temp.rec_sql('pg_temp.old_recommend_recipes', v_args));
        if v_res is distinct from v_res2 or v_res like 'ERR:%' then
          v_ok := false;
          v_report := v_report || format(E'\n  recommend differs: %s %s', v_args, left(v_res, 60));
        end if;
      end loop;
    end loop;
  end loop;
  v_report := v_report || pg_temp.line(v_ok, 'AC-15 no profile: recommend_recipes equals the previous body', '18 calls');

  -- AC-15: the fallback (no signal at all) is unchanged too.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_c), pg_temp.rec_sql('public.recommend_recipes', '''{}''::uuid[], null, 20, 0, ''en'', false'));
  v_res2 := pg_temp.run_as('authenticated', pg_temp.claims(v_c), pg_temp.rec_sql('pg_temp.old_recommend_recipes', '''{}''::uuid[], null, 20, 0, ''en'', false'));
  v_report := v_report || pg_temp.line(v_res = v_res2 and v_res not like 'ERR:%', 'AC-15 no profile, no signal: same A to Z fallback', right(v_res, 4));

  -- AC-15: no profile, match_recipes_to_pantry is unchanged.
  v_ok := true;
  foreach v_mode in array array[false, true] loop
    foreach v_gear in array array[false, true] loop
      foreach v_off in array array[0, 20, 40] loop
        v_args := format('0.25, 20, %s, ''en'', %L, %L', v_off, v_mode, v_gear);
        v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a), pg_temp.match_sql('public.match_recipes_to_pantry', v_args));
        v_res2 := pg_temp.run_as('authenticated', pg_temp.claims(v_a), pg_temp.match_sql('pg_temp.old_match_recipes_to_pantry', v_args));
        if v_res is distinct from v_res2 or v_res like 'ERR:%' then
          v_ok := false;
          v_report := v_report || format(E'\n  pantry differs: %s %s', v_args, left(v_res, 60));
        end if;
      end loop;
    end loop;
  end loop;
  v_report := v_report || pg_temp.line(v_ok, 'AC-15 no profile: match_recipes_to_pantry equals the previous body', '12 calls');

  -- Both functions still need a session.
  v_res := pg_temp.run_as('anon', null, 'select count(*)::text from public.recommend_recipes()');
  v_res2 := pg_temp.run_as('anon', null, 'select count(*)::text from public.match_recipes_to_pantry()');
  v_report := v_report || pg_temp.line(v_res like 'ERR:%' and v_res2 like 'ERR:%', 'no session is still rejected', left(v_res, 20));

  -- P: bitter -2, sweet -2, sour +2, fruity +2. Same pantry and favorite as A.
  insert into public.user_taste_profile (user_id, sweet, sour, bitter, boozy, refreshing, fruity, spicy, creamy)
  values (v_p, -2, 2, -2, 0, 0, 2, 0, 0);

  -- AC-16: drink ideas, same rows with and without the profile (whole result).
  v_ok := true;
  foreach v_mode in array array[false, true] loop
    v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_p),
      format('select count(*)::text || ''/'' || count(distinct id)::text from (select id from public.match_recipes_to_pantry(1, 50, 0, ''en'', %1$L) union all select id from public.match_recipes_to_pantry(1, 50, 50, ''en'', %1$L) union all select id from public.match_recipes_to_pantry(1, 50, 100, ''en'', %1$L) union all select id from public.match_recipes_to_pantry(1, 50, 150, ''en'', %1$L)) x', v_mode));
    v_res2 := pg_temp.run_as('authenticated', pg_temp.claims(v_p),
      format('select count(*)::text || ''/'' || count(distinct id)::text from (select id from pg_temp.old_match_recipes_to_pantry(1, 50, 0, ''en'', %1$L) union all select id from pg_temp.old_match_recipes_to_pantry(1, 50, 50, ''en'', %1$L) union all select id from pg_temp.old_match_recipes_to_pantry(1, 50, 100, ''en'', %1$L) union all select id from pg_temp.old_match_recipes_to_pantry(1, 50, 150, ''en'', %1$L)) x', v_mode));
    if v_res is distinct from v_res2 or split_part(v_res, '/', 1) <> split_part(v_res, '/', 2) then
      v_ok := false;
      v_report := v_report || format(E'\n  pantry count (mode %s): %s vs %s', v_mode, v_res, v_res2);
    end if;
  end loop;
  v_report := v_report || pg_temp.line(v_ok, 'AC-16 profile: drink ideas keep every row, pages never overlap', v_res);

  -- AC-13: with a profile, missing count never goes down along the order.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_p),
    'select count(*)::text from (select jsonb_array_length(x.missing_ingredients) as m, lag(jsonb_array_length(x.missing_ingredients)) over (order by x.ord) as prev from (select r.*, row_number() over () as ord from public.match_recipes_to_pantry(1, 50, 0, ''en'', false) r) x) y where y.m < y.prev');
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-13 profile: grouped by missing count, can make now first', v_res || ' inversions');

  -- AC-13: inside one missing count, taste decides before missing ratio.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_p),
    'select count(*)::text from (select jsonb_array_length(x.missing_ingredients) as m, coalesce(ts.score, 0) as s, lag(jsonb_array_length(x.missing_ingredients)) over (order by x.ord) as prev_m, lag(coalesce(ts.score, 0)) over (order by x.ord) as prev_s from (select r.*, row_number() over () as ord from public.match_recipes_to_pantry(1, 50, 0, ''en'', false) r) x left join public.taste_scores(false) ts on ts.recipe_id = x.id) y where y.m = y.prev_m and y.s > y.prev_s');
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-13 profile: taste descending inside each missing count', v_res || ' inversions');

  -- AC-12: taste is counted once per recipe. Every scored row equals the
  -- previous body's overlap score plus 0.5 x taste. old_rec holds every
  -- overlap candidate the previous body returns for P (30 pages of 50 cover
  -- the whole catalog).
  create temporary table old_rec (id uuid primary key, score real) on commit drop;
  grant insert, select on old_rec to authenticated;
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_p),
    'with i as (insert into old_rec select o.id, o.score from generate_series(0, 1450, 50) g(page_off), lateral pg_temp.old_recommend_recipes(''{}''::uuid[], null, 50, g.page_off) o returning 1) select count(*)::text from i');
  v_report := v_report || pg_temp.line(v_res not like 'ERR:%' and v_res <> '0', 'setup: previous body candidates for P', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_p),
    'select count(*)::text || ''/'' || count(*) filter (where abs(n.score - (coalesce(o.score, 0) + 0.5 * coalesce(ts.score, 0))) > 0.0001)::text from generate_series(0, 1450, 50) g(page_off), lateral public.recommend_recipes(''{}''::uuid[], null, 50, g.page_off) n left join old_rec o on o.id = n.id left join public.taste_scores(false) ts on ts.recipe_id = n.id');
  v_report := v_report || pg_temp.line(split_part(v_res, '/', 2) = '0' and split_part(v_res, '/', 1) <> '0',
    'AC-12 score = overlap + 0.5 x taste, taste counted once', v_res || ' rows/mismatches');

  -- AC-16 for recommendations: the profile only adds candidates, never drops one.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_p),
    'select count(*)::text from old_rec o where o.id not in (select n.id from generate_series(0, 1450, 50) g(page_off), lateral public.recommend_recipes(''{}''::uuid[], null, 50, g.page_off) n)');
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-16 profile: no overlap candidate is dropped from recommendations', v_res || ' dropped');

  -- AC-12: with a profile the order really changes (sour and fruity rise).
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_p), pg_temp.rec_sql('public.recommend_recipes', '''{}''::uuid[], null, 20, 0'));
  v_res2 := pg_temp.run_as('authenticated', pg_temp.claims(v_p), pg_temp.rec_sql('pg_temp.old_recommend_recipes', '''{}''::uuid[], null, 20, 0'));
  v_report := v_report || pg_temp.line(v_res is distinct from v_res2, 'AC-12 profile reorders recommendations', 'first page differs');

  -- AC-12 cold start: only fruity +2, no pantry or history. Scored results
  -- (not the A to Z fallback, whose scores are all 0), led by fruity drinks.
  insert into public.user_taste_profile (user_id, fruity) values (v_c, 2);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_c),
    'select (min(r.score) > 0)::text || ''/'' || count(*) filter (where exists (select 1 from public.recipe_taste_axes a where a.recipe_id = r.id and a.axis = ''fruity''))::text || ''/'' || count(*)::text from public.recommend_recipes(''{}''::uuid[], null, 10, 0) r');
  v_report := v_report || pg_temp.line(v_res like 'true/10/10', 'AC-12 cold start: fruity +2 gets scored, fruity led results', v_res);

  -- AC-9: mocktails mode ignores boozy. A boozy +2 only profile has no taste
  -- signal in the mode, so it falls back like a user with no signal.
  update public.user_taste_profile set fruity = 0, boozy = 2 where user_id = v_c;
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_c), pg_temp.rec_sql('public.recommend_recipes', '''{}''::uuid[], null, 20, 0, ''en'', true'));
  v_res2 := pg_temp.run_as('authenticated', pg_temp.claims(v_c), pg_temp.rec_sql('pg_temp.old_recommend_recipes', '''{}''::uuid[], null, 20, 0, ''en'', true'));
  v_report := v_report || pg_temp.line(v_res = v_res2 and v_res not like 'ERR:%', 'AC-9 boozy only profile changes nothing in mocktails mode', right(v_res, 4));

  raise exception 'taste_discovery_check report:%', v_report;
end;
$check$;

rollback;
