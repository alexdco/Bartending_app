-- Hand run database checks for spec 0024 AC-8 (a soft deleted recipe's
-- ratings never count, and it can never be rated). Paste into the Supabase
-- SQL editor after applying
-- 20261231120000_recommend_recipes_skip_deleted_rated.sql and
-- 20270101120000_ratings_live_recipe_gate.sql.
--
-- Runs inside begin ... rollback. The DO block always ends by raising an
-- exception, so the seeded user, rating, and soft delete are rolled back.
-- The exception message IS the report: a PASS/FAIL line per check.
-- Errors come back as ERR:<sqlstate>:<message>.
-- The seeded user has no pantry, favorites, recently viewed, or taste
-- profile, so the one 5 star rating is their only recommendation signal:
-- with it live they get scored rows, and once its recipe is soft deleted
-- they must get only the A to Z fallback.
-- Spec: docs/specs/0024-recipe-rating/index.md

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

-- The first recommendations page as "scored=<n> fallback=<n>".
create function pg_temp.recs_shape(p_user uuid)
returns text
language sql
as $$
  select pg_temp.run_as('authenticated', pg_temp.claims(p_user),
    $q$select format('scored=%s fallback=%s',
         count(*) filter (where not is_fallback), count(*) filter (where is_fallback))
       from public.recommend_recipes(page_limit => 20)$q$);
$$;

do $check$
declare
  v_report text := '';
  v_user uuid := gen_random_uuid();
  v_rated uuid;
  v_other uuid;
  v_fav_user uuid := gen_random_uuid();
  v_fav uuid;
  v_res text;
begin
  insert into auth.users (id, aud, role, is_anonymous, created_at, updated_at)
  values (v_user, 'authenticated', 'authenticated', false, now(), now());

  -- The rated recipe and a second live one, both with ingredients.
  select r.id into v_rated from public.recipes r
  where r.deleted_at is null
    and exists (select 1 from public.recipe_ingredients ri where ri.recipe_id = r.id)
  order by r.id limit 1;
  select r.id into v_other from public.recipes r
  where r.deleted_at is null and r.id <> v_rated
    and exists (select 1 from public.recipe_ingredients ri where ri.recipe_id = r.id)
  order by r.id limit 1;

  -- Baseline: no signals at all means only the fallback page.
  v_res := pg_temp.recs_shape(v_user);
  v_report := v_report || pg_temp.line(v_res like 'scored=0 %', 'baseline: a user with no signals gets only fallback rows', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_user),
    format($q$insert into public.ratings (user_id, recipe_id, score) values (%L, %L, 5) returning 'ok'$q$, v_user, v_rated));
  v_report := v_report || pg_temp.line(v_res = 'ok', 'setup: the user rates a live recipe 5 stars', v_res);

  v_res := pg_temp.recs_shape(v_user);
  v_report := v_report || pg_temp.line(v_res not like 'scored=0 %', 'AC-6 a live 5 star rating produces scored rows', v_res);

  update public.recipes set deleted_at = now() where id = v_rated;

  v_res := pg_temp.recs_shape(v_user);
  v_report := v_report || pg_temp.line(v_res like 'scored=0 %', 'AC-8 a soft deleted recipe''s 5 star rating no longer weights recommendations', v_res);

  v_res := (select format('average=%s count=%s', s.average, s.count) from public.recipe_rating_summary(v_rated) s);
  v_report := v_report || pg_temp.line(v_res = 'average=<NULL> count=0' or v_res like 'average= count=0', 'AC-8 a soft deleted recipe''s ratings leave its average and count', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_user),
    format($q$select count(*)::text from public.recommend_recipes(page_limit => 50) where id = %L$q$, v_rated));
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-8 a soft deleted recipe is never recommended', v_res);

  -- AC-8 "can never be rated": the insert and update policies require a
  -- live recipe (20270101120000_ratings_live_recipe_gate.sql).
  update public.recipes set deleted_at = now() where id = v_other;
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_user),
    format($q$insert into public.ratings (user_id, recipe_id, score) values (%L, %L, 4) returning 'ok'$q$, v_user, v_other));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-8 a new rating on a soft deleted recipe is refused by RLS', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_user),
    format($q$update public.ratings set score = 2 where user_id = %L and recipe_id = %L returning 'ok'$q$, v_user, v_rated));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-8 changing an existing rating on a soft deleted recipe is refused by RLS', v_res);

  v_res := (select format('rows=%s score=%s', count(*), max(ra.score)) from public.ratings ra where ra.user_id = v_user and ra.recipe_id = v_rated);
  v_report := v_report || pg_temp.line(v_res = 'rows=1 score=5', 'AC-8 the existing rating is kept untouched', v_res);

  v_res := (select format('rows=%s', count(*)) from public.ratings ra where ra.user_id = v_user and ra.recipe_id = v_other);
  v_report := v_report || pg_temp.line(v_res = 'rows=0', 'AC-8 no rating row was stored for the soft deleted recipe', v_res);

  -- Favorites branch: a second user whose only signal is one favorite.
  insert into auth.users (id, aud, role, is_anonymous, created_at, updated_at)
  values (v_fav_user, 'authenticated', 'authenticated', false, now(), now());
  select r.id into v_fav from public.recipes r
  where r.deleted_at is null
    and exists (select 1 from public.recipe_ingredients ri where ri.recipe_id = r.id)
  order by r.id limit 1;
  insert into public.favorites (user_id, recipe_id) values (v_fav_user, v_fav);

  v_res := pg_temp.recs_shape(v_fav_user);
  v_report := v_report || pg_temp.line(v_res not like 'scored=0 %', 'setup: a live favorite produces scored rows', v_res);

  update public.recipes set deleted_at = now() where id = v_fav;
  v_res := pg_temp.recs_shape(v_fav_user);
  v_report := v_report || pg_temp.line(v_res like 'scored=0 %', 'a soft deleted favorite no longer weights recommendations', v_res);

  raise exception 'recipe rating soft delete check (rolled back):%', v_report;
end;
$check$;

rollback;
