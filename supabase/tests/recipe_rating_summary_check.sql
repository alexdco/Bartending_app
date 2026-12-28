-- Hand run database check for spec 0038 AC-7: recipe_rating_summary counts
-- every rating, whoever reads it.
-- Paste into the Supabase SQL editor after applying
-- 20261228120000_recipe_rating_summary_definer.sql.
--
-- For the most rated live recipe, the summary read as anon and as a signed in
-- user who never rated it must equal the true count and average computed
-- here as the table owner.
--
-- Runs inside begin ... rollback. The DO block always ends by raising an
-- exception, so nothing persists. The exception message IS the report: a
-- PASS/FAIL line per check.
-- Spec: docs/specs/0038-empty-states-ux-accessibility/index.md

begin;

create function pg_temp.summary_as(p_role text, p_claims jsonb, p_recipe uuid)
returns text
language plpgsql
as $$
declare
  v_out text;
begin
  perform set_config('request.jwt.claims', coalesce(p_claims::text, ''), true);
  execute format('set local role %I', p_role);
  select format('%s/%s', s.count, round(s.average::numeric, 2))
    into v_out
    from public.recipe_rating_summary(p_recipe) s;
  execute 'reset role';
  return v_out;
exception when others then
  execute 'reset role';
  return 'error: ' || sqlerrm;
end;
$$;

do $$
declare
  v_recipe uuid;
  v_expected text;
  v_anon text;
  v_other text;
  v_report text := '';
  v_stranger jsonb := jsonb_build_object(
    'sub', '00000000-0000-0000-0000-0000000000aa',
    'role', 'authenticated',
    'is_anonymous', false
  );
begin
  select ra.recipe_id
    into v_recipe
    from public.ratings ra
    join public.recipes r on r.id = ra.recipe_id and r.deleted_at is null
    group by ra.recipe_id
    order by count(*) desc
    limit 1;

  if v_recipe is null then
    raise exception 'SKIP: no live recipe has a rating yet';
  end if;

  select format('%s/%s', count(*), round(avg(score)::real::numeric, 2))
    into v_expected
    from public.ratings
    where recipe_id = v_recipe;

  v_anon := pg_temp.summary_as('anon', jsonb_build_object('role', 'anon'), v_recipe);
  v_other := pg_temp.summary_as('authenticated', v_stranger, v_recipe);

  v_report := v_report
    || case when v_anon = v_expected then 'PASS' else 'FAIL' end
    || format(' anon sees every rating (got %s, expected %s)', v_anon, v_expected) || E'\n'
    || case when v_other = v_expected then 'PASS' else 'FAIL' end
    || format(' a user who never rated sees every rating (got %s, expected %s)', v_other, v_expected) || E'\n';

  raise exception E'recipe_rating_summary check for %:\n%', v_recipe, v_report;
end;
$$;

rollback;
