-- Hand run database checks for spec 0079 (personal recipe notes and made it
-- log), build plan tasks 1, 3, and 5 (AC-2 to AC-11).
-- Paste into the Supabase SQL editor after applying
-- 20261202160000_recipe_notes_made_it_log.sql and
-- 20261202170000_made_it_history.sql.
--
-- Runs inside begin ... rollback. The DO block always ends by raising an
-- exception, so every seeded user, note, and entry is rolled back (and the
-- temporary soft delete of a recipe is undone with it).
-- The exception message IS the report: a PASS/FAIL line per check.
-- Errors come back as ERR:<sqlstate>:<message>. Every statement has a
-- returning clause: run_as reads a row with execute ... into, and a
-- statement with none fails with 42601 before it is tested.
-- Not covered here: two truly concurrent logs (one SQL editor session cannot
-- race itself); the advisory lock in made_it_entries_enforce_rules is what
-- serializes them, the same pattern as the collections limit.
-- Spec: docs/specs/0079-recipe-notes-made-it-log/index.md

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
  select jsonb_strip_nulls(jsonb_build_object(
    'sub', p_user, 'role', 'authenticated', 'is_anonymous', p_anonymous));
$$;

create function pg_temp.line(p_ok boolean, p_label text, p_detail text)
returns text
language sql
as $$
  select format(E'\n%s %s (%s)', case when p_ok then 'PASS' else 'FAIL' end, p_label, p_detail);
$$;

do $check$
declare
  v_report text := '';
  v_a uuid := gen_random_uuid();   -- signed in owner
  v_b uuid := gen_random_uuid();   -- another user (guest)
  v_admin uuid;
  v_safe uuid;
  v_unsafe uuid;
  v_entry uuid := gen_random_uuid();
  v_other_day uuid;
  v_res text;
  v_today date := (now() at time zone 'utc')::date;
  i int;
begin
  insert into auth.users (id, aud, role, is_anonymous, created_at, updated_at)
  values
    (v_a, 'authenticated', 'authenticated', false, now(), now()),
    (v_b, 'authenticated', 'authenticated', true, now(), now());

  select up.user_id into v_admin from public.user_preferences up where up.is_admin limit 1;
  select ms.id into v_safe from public.mocktail_safe_recipes ms order by ms.id limit 1;
  select r.id into v_unsafe from public.recipes r
  where r.deleted_at is null and r.id not in (select ms.id from public.mocktail_safe_recipes ms)
  order by r.id limit 1;

  -- AC-2: save a note; user_id comes from the session.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format($q$insert into public.recipe_notes (recipe_id, body) values (%L, 'less syrup')
              returning user_id::text$q$, v_unsafe));
  v_report := v_report || pg_temp.line(v_res = v_a::text, 'AC-2 note user_id from session', v_res);

  -- AC-11: note body rules.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format($q$insert into public.recipe_notes (recipe_id, body) values (%L, ' padded ') returning 'ok'$q$, v_safe));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-11 untrimmed note', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('insert into public.recipe_notes (recipe_id, body) values (%L, %L) returning %L', v_safe, repeat('x', 1001), 'ok'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-11 1001 character note', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('insert into public.recipe_notes (recipe_id, body) values (%L, %L) returning %L',
      v_safe, repeat('x', 1000), 'ok'));
  v_report := v_report || pg_temp.line(v_res = 'ok', 'AC-11 1000 character note', v_res);

  -- AC-10: column grants.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('insert into public.recipe_notes (recipe_id, body, user_id) values (%L, %L, %L) returning %L',
      v_safe, 'spoof', v_b, 'ok'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-10 insert user_id denied', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('update public.recipe_notes set recipe_id = %L where recipe_id = %L returning %L', v_safe, v_unsafe, 'ok'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-10 update recipe_id denied', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format($q$update public.recipe_notes set body = 'more lime' where recipe_id = %L returning body$q$, v_unsafe));
  v_report := v_report || pg_temp.line(v_res = 'more lime', 'AC-2 update body (last save wins)', v_res);
  v_res := pg_temp.run_as('anon', null,
    format($q$insert into public.made_it_entries (recipe_id, made_on) values (%L, current_date) returning 'ok'$q$, v_safe));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-10 anon role cannot write', v_res);

  -- AC-3, AC-11: log, with the date bounds.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('insert into public.made_it_entries (id, recipe_id, made_on) values (%L, %L, %L) returning %L',
      v_entry, v_unsafe, v_today, 'ok'));
  v_report := v_report || pg_temp.line(v_res = 'ok', 'AC-3 log today', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('insert into public.made_it_entries (recipe_id, made_on) values (%L, %L) returning %L',
      v_unsafe, v_today + 1, 'ok'));
  v_report := v_report || pg_temp.line(v_res = 'ok', 'AC-11 UTC today plus 1 allowed (UTC+14)', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('insert into public.made_it_entries (recipe_id, made_on) values (%L, %L) returning %L', v_unsafe, v_today + 2, 'ok'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:P0001:made_on_in_future%', 'AC-11 two days ahead rejected', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('insert into public.made_it_entries (recipe_id, made_on) values (%L, %L) returning %L', v_unsafe, '1999-12-31', 'ok'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-11 before 2000 rejected', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format($q$update public.made_it_entries set comment = ' x' where id = %L returning 'ok'$q$, v_entry));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-11 untrimmed comment', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('update public.made_it_entries set comment = %L where id = %L returning %L', repeat('x', 141), v_entry, 'ok'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-11 141 character comment', v_res);

  -- AC-3, AC-5, AC-11: 20 makes per user, recipe, and day.
  for i in 1..18 loop
    perform pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
      format('insert into public.made_it_entries (recipe_id, made_on) values (%L, %L) returning %L', v_unsafe, v_today, 'ok'));
  end loop;
  v_report := v_report || pg_temp.line(
    (select count(*) from public.made_it_entries where user_id = v_a and made_on = v_today) = 19,
    'setup 19 makes today', (select count(*)::text from public.made_it_entries where user_id = v_a and made_on = v_today));
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('insert into public.made_it_entries (recipe_id, made_on) values (%L, %L) returning %L',
      v_unsafe, v_today, 'ok'));
  v_report := v_report || pg_temp.line(v_res = 'ok', 'AC-11 20th make of the day allowed', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('insert into public.made_it_entries (recipe_id, made_on) values (%L, %L) returning %L', v_unsafe, v_today, 'ok'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:P0001:made_it_limit%', 'AC-3 21st make rejected', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format($q$update public.made_it_entries set comment = 'great' where id = %L returning 'ok'$q$, v_entry));
  v_report := v_report || pg_temp.line(v_res = 'ok', 'AC-5 comment edit on a full day', v_res);
  select id into v_other_day from public.made_it_entries
  where user_id = v_a and made_on = v_today + 1;
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('update public.made_it_entries set made_on = %L where id = %L returning %L', v_today, v_other_day, 'ok'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:P0001:made_it_limit%', 'AC-5 move onto a full day rejected', v_res);

  -- AC-4: the panel read.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format($q$select coalesce(note_body, 'null') || '|' || make_count || '|' || last_made_on
              || '|' || jsonb_array_length(latest) from public.fetch_recipe_journal(%L)$q$, v_unsafe));
  v_report := v_report || pg_temp.line(v_res = 'more lime|21|' || (v_today + 1) || '|3',
    'AC-4 panel note, count, last date, latest 3', v_res);

  -- AC-10: another user, and the admin, see nothing and change nothing.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b, true),
    format($q$select (select count(*) from public.recipe_notes)::text || '|'
              || (select count(*) from public.made_it_entries)::text || '|'
              || (select make_count || coalesce(note_body, 'null') from public.fetch_recipe_journal(%L)) || '|'
              || (select make_count from public.fetch_made_it_summary(false)) || '|'
              || (select count(*) from public.fetch_made_it_entries('en', 50, 0, false))$q$, v_unsafe));
  v_report := v_report || pg_temp.line(v_res = '0|0|0null|0|0', 'AC-10 other user reads nothing', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b, true),
    format($q$with u as (update public.made_it_entries set comment = 'x' where id = %L returning 1),
              d as (delete from public.recipe_notes where recipe_id = %L returning 1)
              select (select count(*) from u) || '|' || (select count(*) from d)$q$, v_entry, v_unsafe));
  v_report := v_report || pg_temp.line(v_res = '0|0', 'AC-10 other user changes nothing', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b, true),
    format($q$insert into public.made_it_entries (recipe_id, made_on, created_at) values (%L, %L, now())
              returning user_id::text$q$, v_safe, v_today));
  v_report := v_report || pg_temp.line(v_res = v_b::text, 'AC-10 a write always lands on the caller', v_res);
  if v_admin is not null then
    v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin, false),
      $q$select (select count(*) from public.recipe_notes)::text || '|'
         || (select count(*) from public.made_it_entries where user_id <> auth.uid())::text$q$);
    v_report := v_report || pg_temp.line(v_res = '0|0', 'AC-10 admin reads no one else''s rows', v_res);
  else
    v_report := v_report || pg_temp.line(false, 'AC-10 admin check', 'no admin user found');
  end if;

  -- AC-7, AC-8: history totals and the mocktail filter.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('insert into public.made_it_entries (recipe_id, made_on) values (%L, %L) returning %L', v_safe, v_today - 40, 'ok'));
  v_report := v_report || pg_temp.line(v_res = 'ok', 'setup mocktail safe make', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    $q$select (select make_count || '/' || drink_count from public.fetch_made_it_summary(false)) || '|'
       || (select make_count || '/' || drink_count from public.fetch_made_it_summary(true)) || '|'
       || (select count(*) from public.fetch_made_it_entries('en', 50, 0, true))$q$);
  v_report := v_report || pg_temp.line(v_res = '22/2|1/1|1', 'AC-8 mocktails only hides alcoholic makes', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    $q$select string_agg(made_on::text, ',' order by n) from (
         select made_on, row_number() over () as n from public.fetch_made_it_entries('en', 2, 20, false)) p$q$);
  v_report := v_report || pg_temp.line(v_res = v_today::text || ',' || (v_today - 40)::text,
    'AC-7 last page, newest first', v_res);

  -- AC-9: a soft deleted recipe drops out and comes back.
  update public.recipes set deleted_at = now() where id = v_unsafe;
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format($q$select (select make_count from public.fetch_made_it_summary(false)) || '|'
              || (select make_count || coalesce(note_body, 'null') from public.fetch_recipe_journal(%L))$q$, v_unsafe));
  update public.recipes set deleted_at = null where id = v_unsafe;
  v_report := v_report || pg_temp.line(
    v_res = '1|0null' and (select count(*) from public.made_it_entries where user_id = v_a) = 22,
    'AC-9 soft deleted recipe hidden, rows kept', v_res);

  -- AC-6: Undo restores the same id and created_at; a second restore is 23505.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format($q$with d as (delete from public.made_it_entries where id = %L returning *)
              select id || '|' || recipe_id || '|' || made_on || '|' || comment || '|' || created_at from d$q$,
      v_entry));
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format($q$insert into public.made_it_entries (id, recipe_id, made_on, comment, created_at)
              values (%L, %L, %L, %L, %L) returning created_at::text$q$,
      split_part(v_res, '|', 1), split_part(v_res, '|', 2), split_part(v_res, '|', 3),
      split_part(v_res, '|', 4), split_part(v_res, '|', 5)));
  v_report := v_report || pg_temp.line(v_res not like 'ERR:%', 'AC-6 undo restores the same row', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('insert into public.made_it_entries (id, recipe_id, made_on) values (%L, %L, %L) returning %L',
      v_entry, v_unsafe, v_today - 1, 'ok'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23505:%', 'AC-6 double restore is a duplicate', v_res);

  -- AC-9: account delete cascades.
  delete from auth.users where id = v_a;
  v_report := v_report || pg_temp.line(
    (select count(*) from public.recipe_notes where user_id = v_a) = 0
      and (select count(*) from public.made_it_entries where user_id = v_a) = 0,
    'AC-9 account delete removes notes and log', 'cascade');
  v_report := v_report || pg_temp.line(
    (select count(*) from pg_constraint
      where confrelid = 'public.recipes'::regclass and confdeltype = 'c'
        and conrelid in ('public.recipe_notes'::regclass, 'public.made_it_entries'::regclass)) = 2,
    'AC-9 hard deleted recipe cascades', 'fk');

  raise exception 'recipe_journal_check report:%', v_report;
end;
$check$;

rollback;
