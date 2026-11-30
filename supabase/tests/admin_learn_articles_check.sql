-- Hand run database checks for spec 0069, build plan task 1.
-- Paste into the Supabase SQL editor after applying
-- 20261129150000_admin_learn_articles.sql.
--
-- Runs inside begin ... rollback. The DO block always ends by raising an
-- exception, so everything it seeds is rolled back. The exception message
-- IS the report: a PASS/FAIL line per check.
-- Spec: docs/specs/0069-admin-learn-articles/index.md

begin;

create function pg_temp.run_as(p_role text, p_claims jsonb, p_sql text)
returns text
language plpgsql
as $$
declare
  v_out text;
begin
  perform set_config('request.jwt.claims', p_claims::text, true);
  execute format('set local role %I', p_role);
  begin
    execute p_sql into v_out;
  exception when others then
    execute 'reset role';
    return 'ERR:' || sqlerrm;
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

do $check$
declare
  v_report text := '';
  v_admin uuid := gen_random_uuid();
  v_member uuid := gen_random_uuid();
  v_body text := '## Heading' || E'\n\n' || 'Body text for the check.';
  v_summary text := 'A summary long enough to pass the seventy character minimum length check rule.';
  v_draft uuid;
  v_pub uuid;
  v_res text;
  v_pub_at timestamptz;
  v_pub_at_after timestamptz;
  v_n int;
begin
  insert into auth.users (id, aud, role, email, is_anonymous, created_at, updated_at)
  values
    (v_admin, 'authenticated', 'authenticated', 'la-check-admin@example.invalid', false, now(), now()),
    (v_member, 'authenticated', 'authenticated', 'la-check-member@example.invalid', false, now(), now());
  insert into public.user_preferences (user_id, is_admin) values (v_admin, true)
  on conflict (user_id) do update set is_admin = true;

  -- AC-5: insert as draft, sending a published_at, stores null.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin), format(
    $q$with i as (insert into public.learn_articles (title, category, summary, body_markdown, status, published_at)
      values ('Check Draft', 'tools', %L, %L, 'draft', now() - interval '1 day') returning id, published_at)
      select id::text || '|' || coalesce(published_at::text, 'null') from i$q$, v_summary, v_body));
  v_draft := split_part(v_res, '|', 1)::uuid;
  v_report := v_report || format(E'\n%s AC-5 draft insert ignores a sent published_at (%s)', case when split_part(v_res, '|', 2) = 'null' then 'PASS' else 'FAIL' end, v_res);

  -- AC-5: insert straight as published sets published_at.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin), format(
    $q$with i as (insert into public.learn_articles (title, category, summary, body_markdown, status)
      values ('Check Published', 'spirits', %L, %L, 'published') returning id)
      select id::text from i$q$, v_summary, v_body));
  v_pub := v_res::uuid;
  select published_at into v_pub_at from public.learn_articles where id = v_pub;
  v_report := v_report || format(E'\n%s AC-5 published insert sets published_at (%s)', case when v_pub_at is not null then 'PASS' else 'FAIL' end, v_pub_at);

  -- AC-5: published_at can't be cleared or changed, even when unpublished.
  perform pg_temp.run_as('authenticated', pg_temp.claims(v_admin), format(
    $q$with u as (update public.learn_articles set published_at = null, status = 'draft' where id = %L returning 1) select count(*)::text from u$q$, v_pub));
  perform pg_temp.run_as('authenticated', pg_temp.claims(v_admin), format(
    $q$with u as (update public.learn_articles set published_at = '2000-01-01', status = 'published' where id = %L returning 1) select count(*)::text from u$q$, v_pub));
  select published_at into v_pub_at_after from public.learn_articles where id = v_pub;
  v_report := v_report || format(E'\n%s AC-5 published_at never changes or clears (%s)', case when v_pub_at_after = v_pub_at then 'PASS' else 'FAIL' end, v_pub_at_after);

  -- AC-5: the first publish on update sets published_at.
  perform pg_temp.run_as('authenticated', pg_temp.claims(v_admin), format(
    $q$with u as (update public.learn_articles set status = 'published' where id = %L returning 1) select count(*)::text from u$q$, v_draft));
  select count(*) into v_n from public.learn_articles where id = v_draft and published_at is not null;
  v_report := v_report || format(E'\n%s AC-5 first publish on update sets published_at', case when v_n = 1 then 'PASS' else 'FAIL' end);
  -- Put the draft back to never published for the delete checks (as the owner, trigger off).
  alter table public.learn_articles disable trigger learn_articles_set_published_at;
  update public.learn_articles set status = 'draft', published_at = null where id = v_draft;
  alter table public.learn_articles enable trigger learn_articles_set_published_at;

  -- AC-4: the database rejects rows that break the rules.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin), format(
    $q$with i as (insert into public.learn_articles (title, category, summary, body_markdown) values ('Ab', 'tools', %L, %L) returning 1) select count(*)::text from i$q$, v_summary, v_body));
  v_report := v_report || format(E'\n%s AC-4 2 character title rejected (%s)', case when v_res like '%title_length_check%' then 'PASS' else 'FAIL' end, v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin), format(
    $q$with i as (insert into public.learn_articles (title, category, summary, body_markdown) values (' Padded ', 'tools', %L, %L) returning 1) select count(*)::text from i$q$, v_summary, v_body));
  v_report := v_report || format(E'\n%s AC-4 untrimmed title rejected (%s)', case when v_res like '%title_trimmed_check%' then 'PASS' else 'FAIL' end, v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin), format(
    $q$with i as (insert into public.learn_articles (title, category, summary, body_markdown) values ('Fine Title', 'tools', %L, '') returning 1) select count(*)::text from i$q$, v_summary));
  v_report := v_report || format(E'\n%s AC-4 empty body rejected (%s)', case when v_res like '%body_length_check%' then 'PASS' else 'FAIL' end, v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin), format(
    $q$with i as (insert into public.learn_articles (title, category, summary, body_markdown) values ('Fine Title', 'tools', 'Too short summary', %L) returning 1) select count(*)::text from i$q$, v_body));
  v_report := v_report || format(E'\n%s AC-4 short summary rejected (%s)', case when v_res like '%summary_length_check%' then 'PASS' else 'FAIL' end, v_res);

  -- AC-11: admin sees every row; a member and a guest see published only.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin), format(
    $q$select count(*)::text from public.learn_articles where id in (%L, %L)$q$, v_draft, v_pub));
  v_report := v_report || format(E'\n%s AC-11 admin sees drafts (%s of 2)', case when v_res = '2' then 'PASS' else 'FAIL' end, v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_member), format(
    $q$select count(*)::text from public.learn_articles where id in (%L, %L)$q$, v_draft, v_pub));
  v_report := v_report || format(E'\n%s AC-11 member sees published only (%s of 2)', case when v_res = '1' then 'PASS' else 'FAIL' end, v_res);
  v_res := pg_temp.run_as('anon', '{"role":"anon"}'::jsonb, format(
    $q$select count(*)::text from public.learn_articles where id in (%L, %L)$q$, v_draft, v_pub));
  v_report := v_report || format(E'\n%s AC-11 guest sees published only (%s of 2)', case when v_res = '1' then 'PASS' else 'FAIL' end, v_res);

  -- AC-11: a member can't insert, update, or delete.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_member), format(
    $q$with i as (insert into public.learn_articles (title, category, summary, body_markdown) values ('Member Title', 'tools', %L, %L) returning 1) select count(*)::text from i$q$, v_summary, v_body));
  v_report := v_report || format(E'\n%s AC-11 member insert rejected (%s)', case when v_res like 'ERR:%row-level security%' then 'PASS' else 'FAIL' end, v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_member), format(
    $q$with u as (update public.learn_articles set title = 'Hacked Title' where id = %L returning 1) select count(*)::text from u$q$, v_pub));
  v_report := v_report || format(E'\n%s AC-11 member update affects 0 rows (%s)', case when v_res = '0' then 'PASS' else 'FAIL' end, v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_member), format(
    $q$with d as (delete from public.learn_articles where id = %L returning 1) select count(*)::text from d$q$, v_draft));
  v_report := v_report || format(E'\n%s AC-11 member delete affects 0 rows (%s)', case when v_res = '0' then 'PASS' else 'FAIL' end, v_res);
  v_res := pg_temp.run_as('anon', '{"role":"anon"}'::jsonb, format(
    $q$with d as (delete from public.learn_articles where id = %L returning 1) select count(*)::text from d$q$, v_pub));
  v_report := v_report || format(E'\n%s AC-11 guest delete denied (%s)', case when v_res like '%permission denied%' then 'PASS' else 'FAIL' end, v_res);

  -- AC-9: admin can't delete a published article, even after clearing published_at.
  perform pg_temp.run_as('authenticated', pg_temp.claims(v_admin), format(
    $q$with u as (update public.learn_articles set published_at = null where id = %L returning 1) select count(*)::text from u$q$, v_pub));
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin), format(
    $q$with d as (delete from public.learn_articles where id = %L returning 1) select count(*)::text from d$q$, v_pub));
  v_report := v_report || format(E'\n%s AC-9 published article delete removes 0 rows (%s)', case when v_res = '0' then 'PASS' else 'FAIL' end, v_res);

  -- AC-9: admin can delete a never published draft.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin), format(
    $q$with d as (delete from public.learn_articles where id = %L returning 1) select count(*)::text from d$q$, v_draft));
  v_report := v_report || format(E'\n%s AC-9 never published draft deletes (%s)', case when v_res = '1' then 'PASS' else 'FAIL' end, v_res);

  raise exception 'admin_learn_articles_check report:%', v_report;
end;
$check$;

rollback;
