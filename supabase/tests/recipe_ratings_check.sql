-- Hand run database checks for spec 0024 (recipe rating): AC-2, AC-3, AC-6,
-- AC-7, AC-9. AC-8 lives in recipe_rating_soft_delete_check.sql, and the
-- summary's "everyone sees the same count" rule in
-- recipe_rating_summary_check.sql.
-- Paste into the Supabase SQL editor.
--
-- Runs inside begin ... rollback. The DO block always ends by raising an
-- exception, so the seeded users and ratings are rolled back.
-- The exception message IS the report: a PASS/FAIL line per check.
-- Errors come back as ERR:<sqlstate>:<message>.
-- Each seeded user has no pantry, favorites, recently viewed, or taste
-- profile, so their ratings are their only recommendation signal.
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

create function pg_temp.claims(p_user uuid, p_anonymous boolean)
returns jsonb
language sql
as $$
  select jsonb_build_object('sub', p_user, 'role', 'authenticated', 'is_anonymous', p_anonymous);
$$;

create function pg_temp.line(p_ok boolean, p_label text, p_detail text)
returns text
language sql
as $$
  select format(E'\n%s %s (%s)', case when p_ok then 'PASS' else 'FAIL' end, p_label, p_detail);
$$;

create function pg_temp.rate(p_user uuid, p_recipe uuid, p_score text)
returns text
language sql
as $$
  select pg_temp.run_as('authenticated', pg_temp.claims(p_user, false),
    format($q$insert into public.ratings (user_id, recipe_id, score) values (%L, %L, %s)
              on conflict (user_id, recipe_id) do update set score = excluded.score
              returning score::text$q$, p_user, p_recipe, p_score));
$$;

-- The scored (not fallback) recommendations, as "<count>:<sum of scores>".
create function pg_temp.scored(p_user uuid)
returns text
language sql
as $$
  select pg_temp.run_as('authenticated', pg_temp.claims(p_user, false),
    $q$select format('%s:%s', count(*), round(coalesce(sum(score), 0)::numeric, 4))
       from public.recommend_recipes(page_limit => 50) where not is_fallback$q$);
$$;

do $check$
declare
  v_report text := '';
  v_user uuid := gen_random_uuid();   -- signed in
  v_guest uuid := gen_random_uuid();  -- anonymous
  v_recipe uuid;
  v_res text;
  v_five text;
  v_four text;
begin
  insert into auth.users (id, aud, role, is_anonymous, created_at, updated_at)
  values
    (v_user, 'authenticated', 'authenticated', false, now(), now()),
    (v_guest, 'authenticated', 'authenticated', true, now(), now());

  -- The first recipe in the A to Z fallback order, so AC-7's fallback check
  -- would see it if the exclusion ever broke.
  select r.id into v_recipe from public.recipes r
  where r.deleted_at is null
    and exists (select 1 from public.recipe_ingredients ri where ri.recipe_id = r.id)
  order by r.name asc, r.id asc limit 1;

  -- AC-9: out of range and non integer scores never land.
  v_res := pg_temp.rate(v_user, v_recipe, '0');
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-9 a score of 0 is refused by the check constraint', v_res);
  v_res := pg_temp.rate(v_user, v_recipe, '6');
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-9 a score of 6 is refused by the check constraint', v_res);
  v_res := pg_temp.rate(v_user, v_recipe, '''2.5''');
  v_report := v_report || pg_temp.line(v_res like 'ERR:22P02:%', 'AC-9 a score of 2.5 is refused, never rounded', v_res);

  -- AC-3: a guest cannot write, even straight to the table.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_guest, true),
    format($q$insert into public.ratings (user_id, recipe_id, score) values (%L, %L, 5) returning 'ok'$q$, v_guest, v_recipe));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-3 a guest''s direct insert is refused by RLS', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_user, false),
    format($q$insert into public.ratings (user_id, recipe_id, score) values (%L, %L, 5) returning 'ok'$q$, v_guest, v_recipe));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-3 a signed in user cannot write a rating for someone else', v_res);

  -- AC-6: no ratings means no scored rows; 1 to 3 stars add nothing;
  -- 5 stars weigh more than 4.
  v_res := pg_temp.scored(v_user);
  v_report := v_report || pg_temp.line(v_res like '0:%', 'baseline: no signals, no scored rows', v_res);

  v_res := pg_temp.rate(v_user, v_recipe, '3');
  v_res := pg_temp.scored(v_user);
  v_report := v_report || pg_temp.line(v_res like '0:%', 'AC-6 a 3 star rating adds no weight', v_res);

  v_res := pg_temp.rate(v_user, v_recipe, '1');
  v_res := pg_temp.scored(v_user);
  v_report := v_report || pg_temp.line(v_res like '0:%', 'AC-6 a 1 star rating adds no weight and suppresses nothing', v_res);

  v_res := pg_temp.rate(v_user, v_recipe, '4');
  v_four := pg_temp.scored(v_user);
  v_res := pg_temp.rate(v_user, v_recipe, '5');
  v_five := pg_temp.scored(v_user);
  v_report := v_report || pg_temp.line(
    v_four not like '0:%' and split_part(v_five, ':', 1) = split_part(v_four, ':', 1)
      and split_part(v_five, ':', 2)::numeric > split_part(v_four, ':', 2)::numeric,
    'AC-6 a 4 star rating adds weight, and 5 stars add more', format('4 stars %s, 5 stars %s', v_four, v_five));

  -- AC-2: changing the score kept one row.
  v_res := (select format('rows=%s score=%s', count(*), max(score)) from public.ratings
            where user_id = v_user and recipe_id = v_recipe);
  v_report := v_report || pg_temp.line(v_res = 'rows=1 score=5', 'AC-2 five changes to one recipe leave exactly one row, with the last score', v_res);

  -- AC-7: the rated recipe is never in the user's own list, scored or fallback.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_user, false),
    format($q$select count(*)::text from public.recommend_recipes(page_limit => 50) where id = %L$q$, v_recipe));
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-7 a rated recipe is left out of the scored list', v_res);

  v_res := pg_temp.rate(v_user, v_recipe, '2');
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_user, false),
    format($q$select format('fallback=%%s rated_in_list=%%s', bool_and(is_fallback), count(*) filter (where id = %L))
              from public.recommend_recipes(page_limit => 50)$q$, v_recipe));
  v_report := v_report || pg_temp.line(v_res = 'fallback=t rated_in_list=0', 'AC-7 a rated recipe is left out of the fallback list too', v_res);

  raise exception 'recipe ratings check (rolled back):%', v_report;
end;
$check$;

rollback;
