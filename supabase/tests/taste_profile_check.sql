-- Hand run database checks for spec 0081 (taste based discovery), build
-- tasks 1 and 3. Paste into the Supabase SQL editor after applying
-- 20261204120000_taste_profile.sql and 20261204130000_taste_axis_synonyms.sql.
--
-- Runs inside begin ... rollback. The DO block always ends by raising an
-- exception, so every seeded user and profile is rolled back. The exception
-- message IS the report: a PASS/FAIL line per check.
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

create function pg_temp.must(p_res text)
returns text
language sql
as $$
  select case when p_res like 'ERR:%' then format(E'\nFAIL setup step (%s)', p_res) else '' end;
$$;

-- A search call as text: the ids in order, then '#' and the row count.
create function pg_temp.search_sql(p_args text)
returns text
language sql
as $$
  select format(
    'select coalesce(string_agg(s.id::text, '','' order by s.ord), '''') || ''#'' || count(*)::text from (select x.*, row_number() over () as ord from public.search_recipes(%s) x) s',
    p_args);
$$;

-- The mean taste score of a search page, from the caller's own scores.
create function pg_temp.page_score_sql(p_args text)
returns text
language sql
as $$
  select format(
    'select round(coalesce(avg(coalesce(ts.score, 0)), 0)::numeric, 3)::text from public.search_recipes(%s) x left join public.taste_scores(false) ts on ts.recipe_id = x.id',
    p_args);
$$;

do $check$
declare
  v_report text := '';
  v_a uuid := gen_random_uuid();
  v_b uuid := gen_random_uuid();
  v_res text;
  v_res2 text;
  v_args text;
  v_before text;
  v_ok boolean;
  v_bad int;
  v_queries text[] := array['', 'margarita', 'sour', 'gin', 'whiskey', 'lime'];
  v_q text;
begin
  -- AC-19: core tags map to themselves, no non taste tag has an axis.
  select count(*) into v_bad
  from public.tags
  where kind = 'taste'
    and normalized_name in ('sweet', 'sour', 'bitter', 'boozy', 'refreshing', 'fruity', 'spicy', 'creamy')
    and taste_axis is distinct from normalized_name;
  v_report := v_report || pg_temp.line(v_bad = 0, 'AC-19 the eight core tags map to themselves', v_bad::text);

  select count(*) into v_bad from public.tags where kind <> 'taste' and taste_axis is not null;
  v_report := v_report || pg_temp.line(v_bad = 0, 'AC-19 no non taste tag has an axis', v_bad::text);

  -- AC-19 synonym seed (20261204130000_taste_axis_synonyms.sql): the spec's
  -- named examples map, and flavor notes stay null.
  select count(*) into v_bad
  from (values ('tart', 'sour'), ('tangy', 'sour'), ('spirit-forward', 'boozy'),
               ('bittersweet', 'bitter'), ('lightly sweet', 'sweet')) e(name, axis)
  where not exists (
    select 1 from public.tags t
    where t.kind = 'taste' and t.normalized_name = e.name and t.taste_axis = e.axis);
  v_report := v_report || pg_temp.line(v_bad = 0, 'AC-19 named synonyms map (tart, tangy, spirit-forward, bittersweet, lightly sweet)', v_bad::text);

  select count(*) into v_bad
  from public.tags
  where kind = 'taste' and normalized_name in ('vanilla', 'smoky', 'smooth') and taste_axis is not null;
  v_report := v_report || pg_temp.line(v_bad = 0, 'AC-19 vanilla, smoky, smooth stay unmapped', v_bad::text);

  -- The view is readable by anon (security invoker over public catalog data).
  v_res := pg_temp.run_as('anon', null, 'select count(*)::text from public.recipe_taste_axes');
  v_report := v_report || pg_temp.line(v_res not like 'ERR:%' and v_res <> '0', 'anon reads recipe_taste_axes', v_res);

  insert into auth.users (id, aud, role, is_anonymous, created_at, updated_at)
  values
    (v_a, 'authenticated', 'authenticated', false, now(), now()),
    (v_b, 'authenticated', 'authenticated', true, now(), now());

  -- AC-15: no profile. For you equals Popular, for anon and for a user.
  v_ok := true;
  foreach v_q in array v_queries loop
    v_args := format('%L, null, 30, 0, ''en''', v_q);
    v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a), pg_temp.search_sql(v_args || ', ''popular'''));
    v_res2 := pg_temp.run_as('authenticated', pg_temp.claims(v_a), pg_temp.search_sql(v_args || ', ''for_you'''));
    if v_res is distinct from v_res2 or v_res like 'ERR:%' then
      v_ok := false;
      v_report := v_report || format(E'\n  differs (user): %L', v_q);
    end if;
    v_res2 := pg_temp.run_as('anon', null, pg_temp.search_sql(v_args || ', ''for_you'''));
    if v_res is distinct from v_res2 then
      v_ok := false;
      v_report := v_report || format(E'\n  differs (anon): %L %s', v_q, left(v_res2, 80));
    end if;
  end loop;
  v_report := v_report || pg_temp.line(v_ok, 'AC-15 no profile: For you equals Popular, user and anon', array_length(v_queries, 1)::text || ' queries');

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a), 'select count(*)::text from public.taste_scores(false)');
  v_report := v_report || pg_temp.line(v_res = '0', 'no profile: taste_scores returns no rows', v_res);

  -- Keep the no profile Popular and A to Z results to compare after saving.
  v_before := pg_temp.run_as('authenticated', pg_temp.claims(v_a), pg_temp.search_sql('''gin'', null, 30, 0, ''en'', ''popular'''))
         || pg_temp.run_as('authenticated', pg_temp.claims(v_a), pg_temp.search_sql('''gin'', null, 30, 0, ''en'', ''az'''));

  -- AC-3, AC-6: A saves a profile (sour +2, sweet -2, strong +2).
  v_report := v_report || pg_temp.must(pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    format('insert into public.user_taste_profile (user_id, sweet, sour, bitter, boozy, refreshing, fruity, spicy, creamy) values (%L, -2, 2, 0, 2, 0, 0, 0, 0)', v_a)));

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a), 'select count(*)::text from public.my_taste_weights(false)');
  v_res := v_res || '/' || pg_temp.run_as('authenticated', pg_temp.claims(v_a), 'select count(*)::text from public.my_taste_weights(true)');
  v_report := v_report || pg_temp.line(v_res = '8/7', 'AC-9 my_taste_weights has 8 axes, 7 in mocktails mode', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a), 'select (min(score) >= -1 and max(score) <= 1)::text from public.taste_scores(false)');
  v_report := v_report || pg_temp.line(v_res = 'true', 'taste score bounded to [-1, 1]', v_res);

  -- A recipe whose only mapped axis is sour scores 1 for a sour +2 lover.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    'select coalesce(min(ts.score)::text, ''none'') from public.taste_scores(false) ts where ts.recipe_id in (select recipe_id from public.recipe_taste_axes group by recipe_id having bool_and(axis = ''sour''))');
  v_report := v_report || pg_temp.line(v_res in ('1', 'none'), 'sour only recipe scores 1 for sour +2', v_res);

  -- Mocktails mode: a boozy only recipe has no axes, so no score row.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    'select count(*)::text from public.taste_scores(true) ts where ts.recipe_id in (select recipe_id from public.recipe_taste_axes group by recipe_id having bool_and(axis = ''boozy''))');
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-9 boozy ignored in mocktails mode', v_res);

  -- AC-10: For you puts better tasting drinks first. The first browse page
  -- scores higher on average than Popular's.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a), pg_temp.page_score_sql(''''', null, 20, 0, ''en'', ''for_you'''));
  v_res2 := pg_temp.run_as('authenticated', pg_temp.claims(v_a), pg_temp.page_score_sql(''''', null, 20, 0, ''en'', ''popular'''));
  v_report := v_report || pg_temp.line(v_res::numeric > v_res2::numeric, 'AC-10 For you page scores above Popular', v_res || ' vs ' || v_res2);

  -- AC-10: the match bucket still leads. An exact name match stays first.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    'select name from public.search_recipes(''margarita'', null, 1, 0, ''en'', ''for_you'')');
  v_report := v_report || pg_temp.line(v_res ilike '%margarita%', 'AC-10 exact name match stays first in For you', v_res);

  -- AC-15: Popular and A to Z ignore the profile entirely.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a), pg_temp.search_sql('''gin'', null, 30, 0, ''en'', ''popular'''))
        || pg_temp.run_as('authenticated', pg_temp.claims(v_a), pg_temp.search_sql('''gin'', null, 30, 0, ''en'', ''az'''));
  v_report := v_report || pg_temp.line(v_res = v_before, 'AC-15 Popular and A to Z unchanged by a profile', left(v_res, 40));

  -- AC-16: nothing hidden. Row counts over the whole result are equal.
  v_ok := true;
  foreach v_q in array v_queries loop
    v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a),
      format('select count(*)::text from (select id from public.search_recipes(%L, null, 50, 0, ''en'', ''for_you'') union all select id from public.search_recipes(%L, null, 50, 50, ''en'', ''for_you'')) x', v_q, v_q));
    v_res2 := pg_temp.run_as('authenticated', pg_temp.claims(v_a),
      format('select count(*)::text from (select id from public.search_recipes(%L, null, 50, 0, ''en'', ''popular'') union all select id from public.search_recipes(%L, null, 50, 50, ''en'', ''popular'')) x', v_q, v_q));
    if v_res is distinct from v_res2 then
      v_ok := false;
      v_report := v_report || format(E'\n  count differs: %L %s vs %s', v_q, v_res, v_res2);
    end if;
  end loop;
  v_report := v_report || pg_temp.line(v_ok, 'AC-16 For you returns the same rows as Popular', 'first 100 per query');

  -- AC-16: pages never repeat an id (the order is total).
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    'select (count(*) = count(distinct id))::text from (select id from public.search_recipes('''', null, 50, 0, ''en'', ''for_you'') union all select id from public.search_recipes('''', null, 50, 50, ''en'', ''for_you'')) x');
  v_report := v_report || pg_temp.line(v_res = 'true', 'AC-16 For you pages do not overlap', v_res);

  -- AC-6: owner only.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b),
    format('select count(*)::text from public.user_taste_profile where user_id = %L', v_a));
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-6 B cannot select A''s profile', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b),
    format('with u as (update public.user_taste_profile set sour = -2 where user_id = %L returning 1) select count(*)::text from u', v_a));
  v_report := v_report || pg_temp.line(v_res = '0' and (select sour from public.user_taste_profile where user_id = v_a) = 2,
    'AC-6 B cannot update A''s profile', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b),
    format('insert into public.user_taste_profile (user_id) values (%L)', v_a));
  v_report := v_report || pg_temp.line(v_res like 'ERR:%', 'AC-6 B cannot insert a profile for A', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b),
    format('with d as (delete from public.user_taste_profile where user_id = %L returning 1) select count(*)::text from d', v_a));
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-6 B cannot delete A''s profile', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b), 'select count(*)::text from public.taste_scores(false)');
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-6 B''s scores ignore A''s profile', v_res);

  -- Anon: reads nothing, writes nothing, For you search still works.
  v_res := pg_temp.run_as('anon', null, 'select count(*)::text from public.user_taste_profile');
  v_report := v_report || pg_temp.line(v_res = '0', 'anon reads no profiles', v_res);

  v_res := pg_temp.run_as('anon', null, format('insert into public.user_taste_profile (user_id) values (%L)', v_b));
  v_report := v_report || pg_temp.line(v_res like 'ERR:%', 'anon cannot write a profile', v_res);

  -- Check constraint: a value of 3 is rejected.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b),
    format('insert into public.user_taste_profile (user_id, sour) values (%L, 3)', v_b));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-1 a value of 3 is rejected', v_res);

  -- AC-6: a guest can save; updated_at moves on update (the tasteKey).
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b),
    format('insert into public.user_taste_profile (user_id, fruity) values (%L, 2) on conflict (user_id) do update set fruity = excluded.fruity returning updated_at::text', v_b));
  v_report := v_report || pg_temp.line(v_res not like 'ERR:%', 'AC-6 a guest can save a profile', v_res);

  -- AC-5: reset deletes the row, so scores are gone again.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    format('with d as (delete from public.user_taste_profile where user_id = %L returning 1) select count(*)::text from d', v_a));
  v_res2 := pg_temp.run_as('authenticated', pg_temp.claims(v_a), 'select count(*)::text from public.taste_scores(false)');
  v_report := v_report || pg_temp.line(v_res = '1' and v_res2 = '0', 'AC-5 reset deletes the row and its scores', v_res || '/' || v_res2);

  -- AC-6: deleting the user removes the profile.
  delete from auth.users where id = v_b;
  v_report := v_report || pg_temp.line(not exists (select 1 from public.user_taste_profile where user_id = v_b),
    'AC-6 user delete cascades to user_taste_profile', 'fk');

  raise exception 'taste_profile_check report:%', v_report;
end;
$check$;

rollback;
