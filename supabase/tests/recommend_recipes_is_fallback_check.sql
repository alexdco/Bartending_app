-- Hand run database check for spec 0038 AC-4: recommend_recipes flags its
-- A to Z fallback rows.
-- Paste into the Supabase SQL editor after applying
-- 20261228130000_recommend_recipes_is_fallback.sql (in its own paste first).
--
-- A user with no signals gets only fallback rows (is_fallback true). The user
-- with the most pantry items gets only scored rows (false); that check reports
-- SKIP when no one has pantry items yet.
--
-- Runs inside begin ... rollback. The DO block always ends by raising an
-- exception, so nothing persists. The exception message IS the report: a
-- PASS/FAIL line per check.
-- Spec: docs/specs/0038-empty-states-ux-accessibility/index.md

begin;

create function pg_temp.fallback_flags_as(p_sub uuid)
returns text
language plpgsql
as $$
declare
  v_out text;
begin
  perform set_config(
    'request.jwt.claims',
    jsonb_build_object('sub', p_sub, 'role', 'authenticated')::text,
    true
  );
  set local role authenticated;
  select format('%s rows, %s fallback', count(*), count(*) filter (where r.is_fallback))
    into v_out
    from public.recommend_recipes() r;
  reset role;
  return v_out;
exception when others then
  reset role;
  return 'error: ' || sqlerrm;
end;
$$;

do $$
declare
  v_stranger text;
  v_stocked_user uuid;
  v_stocked text;
  v_report text := '';
begin
  v_stranger := pg_temp.fallback_flags_as('00000000-0000-0000-0000-0000000000aa');

  v_report := v_report
    || case when v_stranger = '20 rows, 20 fallback' then 'PASS' else 'FAIL' end
    || format(' a user with no signals gets only fallback rows (got %s)', v_stranger) || E'\n';

  select pi.user_id
    into v_stocked_user
    from public.pantry_items pi
    group by pi.user_id
    order by count(*) desc
    limit 1;

  if v_stocked_user is null then
    v_report := v_report || 'SKIP a user with a stocked pantry gets only scored rows (no pantry items yet)' || E'\n';
  else
    v_stocked := pg_temp.fallback_flags_as(v_stocked_user);
    v_report := v_report
      || case when v_stocked ~ '^[1-9][0-9]* rows, 0 fallback$' then 'PASS' else 'FAIL' end
      || format(' a user with a stocked pantry gets only scored rows (got %s)', v_stocked) || E'\n';
  end if;

  raise exception E'recommend_recipes is_fallback check:\n%', v_report;
end;
$$;

rollback;
