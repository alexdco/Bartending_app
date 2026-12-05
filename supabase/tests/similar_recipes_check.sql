-- Hand run database checks for spec 0081 (taste based discovery), build
-- task 5: similar_recipes (AC-17, AC-18).
-- Paste into the Supabase SQL editor after applying
-- 20261204150000_similar_recipes.sql.
--
-- The formula is computed again here, independently, in pg_temp.ref (set
-- operations over arrays, not the function's counting joins), and the
-- function's order is compared against it for several recipes, with and
-- without a profile, in both modes.
--
-- Runs inside begin ... rollback. The DO block always ends by raising an
-- exception, so every seeded user and profile is rolled back. The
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

-- Jaccard over two arrays: shared / combined, 0 for two empty sets.
create function pg_temp.jaccard(a anyarray, b anyarray)
returns float8
language sql
immutable
as $$
  select coalesce(
    (select count(*) from (select unnest(a) intersect select unnest(b)) i)::float8
      / nullif((select count(*) from (select unnest(a) union select unnest(b)) u), 0),
    0)::float8;
$$;

-- The reference: the AC-18 formula and order, as a comma separated id list.
-- Runs as the caller (taste_scores reads their profile).
create function pg_temp.ref(p_recipe uuid, p_limit int, p_mode boolean)
returns text
language sql
stable
as $$
  with ax as (
    select a.recipe_id, array_agg(a.axis) as axes
    from public.recipe_taste_axes a
    where not (p_mode and a.axis = 'boozy')
    group by a.recipe_id
  ),
  ing as (
    select ri.recipe_id, array_agg(distinct ri.ingredient_id) as ids
    from public.recipe_ingredients ri
    join public.ingredients i on i.id = ri.ingredient_id
    where not i.is_staple
    group by ri.recipe_id
  ),
  v as (
    select r.id, r.alcoholic_status,
           coalesce(ax.axes, '{}') as axes, coalesce(ing.ids, '{}') as ids
    from public.recipes r
    left join ax on ax.recipe_id = r.id
    left join ing on ing.recipe_id = r.id
    where r.id = p_recipe and r.deleted_at is null
  ),
  s as (
    select r.id, r.name, r.fame_score,
           pg_temp.jaccard(coalesce(ax.axes, '{}'), v.axes) as tj,
           pg_temp.jaccard(coalesce(ing.ids, '{}'), v.ids) as ij,
           (r.alcoholic_status = v.alcoholic_status) as same,
           coalesce(ts.score, 0) as taste
    from public.recipes r
    cross join v
    left join ax on ax.recipe_id = r.id
    left join ing on ing.recipe_id = r.id
    left join public.taste_scores(p_mode) ts on ts.recipe_id = r.id
    where r.id <> v.id and r.deleted_at is null
      and (not p_mode or r.id in (select ms.id from public.mocktail_safe_recipes ms))
  )
  select coalesce(string_agg(x.id::text, ',' order by x.ord), '')
  from (
    select s.id, row_number() over (
      order by (0.5 * s.tj + 0.4 * s.ij + 0.1 * (case when s.same then 1 else 0 end) + 0.1 * s.taste)::real desc,
               s.fame_score desc nulls last, s.name asc, s.id asc) as ord
    from s
    where s.tj > 0 or s.ij > 0
  ) x
  where x.ord <= p_limit;
$$;

do $check$
declare
  v_report text := '';
  v_u uuid := gen_random_uuid();  -- no profile
  v_p uuid := gen_random_uuid();  -- sour +2, sweet -2, boozy +2
  v_recipe uuid;
  v_safe uuid;
  v_deleted uuid;
  v_res text;
  v_res2 text;
  v_ok boolean;
  v_mode boolean;
  v_user uuid;
  v_checked int := 0;
begin
  insert into auth.users (id, aud, role, is_anonymous, created_at, updated_at)
  values
    (v_u, 'authenticated', 'authenticated', true, now(), now()),
    (v_p, 'authenticated', 'authenticated', false, now(), now());
  insert into public.user_taste_profile (user_id, sweet, sour, boozy) values (v_p, -2, 2, 2);

  -- AC-18: the order equals the reference for the 8 most famous recipes,
  -- 2 mocktail safe ones, every user and mode.
  v_ok := true;
  for v_recipe in
    (select id from public.recipes where deleted_at is null order by fame_score desc nulls last, id limit 8)
    union all
    (select ms.id from public.mocktail_safe_recipes ms join public.recipes r on r.id = ms.id
     where r.deleted_at is null order by r.fame_score desc nulls last, ms.id limit 2)
  loop
    foreach v_user in array array[v_u, v_p] loop
      foreach v_mode in array array[false, true] loop
        v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_user),
          format('select coalesce(string_agg(x.id::text, '','' order by x.ord), '''') from (select s.id, row_number() over () as ord from public.similar_recipes(%L::uuid, 6, ''en'', %s) s) x', v_recipe, v_mode));
        v_res2 := pg_temp.run_as('authenticated', pg_temp.claims(v_user),
          format('select pg_temp.ref(%L::uuid, 6, %s)', v_recipe, v_mode));
        v_checked := v_checked + 1;
        if v_res is distinct from v_res2 or v_res like 'ERR:%' then
          v_ok := false;
          v_report := v_report || format(E'\n  differs: %s mode %s: %s vs %s', v_recipe, v_mode, left(v_res, 80), left(v_res2, 80));
        end if;
      end loop;
    end loop;
  end loop;
  v_report := v_report || pg_temp.line(v_ok, 'AC-18 order equals the reference formula', v_checked || ' calls');

  select id into v_recipe from public.recipes where deleted_at is null order by fame_score desc nulls last, id limit 1;

  -- AC-17: at most 6 by default, never the viewed recipe, never soft deleted.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_p),
    format('select count(*)::text || ''/'' || count(*) filter (where s.id = %1$L::uuid or r.deleted_at is not null)::text from public.similar_recipes(%1$L::uuid) s join public.recipes r on r.id = s.id', v_recipe));
  v_report := v_report || pg_temp.line(v_res = '6/0', 'AC-17 up to 6, never itself or a deleted recipe', v_res);

  -- The limit is clamped to 1..12.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_p),
    format('select (select count(*) from public.similar_recipes(%1$L::uuid, 100))::text || ''/'' || (select count(*) from public.similar_recipes(%1$L::uuid, 0))::text', v_recipe));
  v_report := v_report || pg_temp.line(v_res = '12/1', 'page_limit clamped to 1..12', v_res);

  -- No session: callable, nudge 0, same order as a user without a profile.
  v_res := pg_temp.run_as('anon', null, format('select string_agg(s.id::text, '','') from public.similar_recipes(%L::uuid) s', v_recipe));
  v_res2 := pg_temp.run_as('authenticated', pg_temp.claims(v_u), format('select string_agg(s.id::text, '','') from public.similar_recipes(%L::uuid) s', v_recipe));
  v_report := v_report || pg_temp.line(v_res = v_res2 and v_res not like 'ERR:%', 'no session: callable, same as no profile', left(v_res, 20));

  -- Unknown id: no rows, no error.
  v_res := pg_temp.run_as('anon', null, 'select count(*)::text from public.similar_recipes(gen_random_uuid())');
  v_report := v_report || pg_temp.line(v_res = '0', 'unknown recipe id returns no rows', v_res);

  -- Soft deleted viewed recipe: no rows.
  select id into v_deleted from public.recipes where deleted_at is not null limit 1;
  if v_deleted is not null then
    v_res := pg_temp.run_as('anon', null, format('select count(*)::text from public.similar_recipes(%L::uuid)', v_deleted));
    v_report := v_report || pg_temp.line(v_res = '0', 'soft deleted recipe id returns no rows', v_res);
  else
    v_report := v_report || E'\nSKIP soft deleted recipe id (no soft deleted recipe in the catalog)';
  end if;

  -- AC-18: mocktails mode returns only mocktail safe recipes.
  select ms.id into v_safe from public.mocktail_safe_recipes ms join public.recipes r on r.id = ms.id
  where r.deleted_at is null order by r.fame_score desc nulls last, ms.id limit 1;
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_p),
    format('select count(*)::text || ''/'' || count(*) filter (where s.id not in (select ms.id from public.mocktail_safe_recipes ms))::text from public.similar_recipes(%L::uuid, 12, ''en'', true) s', v_recipe));
  v_report := v_report || pg_temp.line(split_part(v_res, '/', 2) = '0', 'AC-18 mocktails mode: only mocktail safe recipes', v_res);

  -- Locale: names come from recipe_translations, base_name stays English.
  v_res := pg_temp.run_as('anon', null,
    format('select count(*) filter (where s.base_name = r.name and s.name = coalesce(t.name, r.name))::text || ''/'' || count(*)::text from public.similar_recipes(%L::uuid, 6, ''es'') s join public.recipes r on r.id = s.id left join public.recipe_translations t on t.recipe_id = s.id and t.locale = ''es''', v_recipe));
  v_report := v_report || pg_temp.line(split_part(v_res, '/', 1) = split_part(v_res, '/', 2), 'localized name, English base_name', v_res);

  raise exception 'similar_recipes_check report:%', v_report;
end;
$check$;

rollback;
