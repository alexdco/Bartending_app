-- Hand run two tab check for spec 0086 AC-7: two concurrent counted edits of
-- a submission at edit_count = 4 on the same UTC day give exactly one success
-- and one edit_cap. One SQL editor session can't race itself, so this one
-- needs two tabs and data that is committed (and then cleaned up).
-- Run after applying 20261220120000_submission_edit_cap.sql.
-- Spec: docs/specs/0086-submission-edits-daily-cap.md
--
-- Cost: the winning edit sends the row back to pending, which queues one
-- screening request (one of the 300 a day). The seed row is rejected, so the
-- seed itself screens nothing.
--
-- The two edits use different names on purpose: two identical saves would
-- make the second one a no op (AC-6), which also returns ok.

-- STEP 1, either tab: seed a throwaway author and a rejected submission with
-- 4 counted edits today. Committed, so tab B can see it.
insert into auth.users (id, aud, role, email, is_anonymous, created_at, updated_at)
values ('00000000-0000-4000-8000-000000000086', 'authenticated', 'authenticated',
  'edit-cap-race@example.invalid', false, now(), now());
insert into public.user_preferences (user_id, display_name)
values ('00000000-0000-4000-8000-000000000086', 'Race')
on conflict (user_id) do update set display_name = excluded.display_name;
insert into public.recipe_submissions (
  id, author_id, status, locale, name, instructions, ingredients, alcoholic_status,
  rejection_reason, submitted_at, edit_day, edit_count
)
values (
  '00000000-0000-4000-8000-000000000087', '00000000-0000-4000-8000-000000000086',
  'rejected', 'en', 'Race Sour', 'Shake.', '[{"name":"Gin","measure":"2 oz"}]'::jsonb,
  'alcoholic', 'Seeded for the race check', now(), (now() at time zone 'utc')::date, 4
);

-- STEP 2, tab A: run this whole block. It holds the per user lock for 20 s.
begin;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000000086","role":"authenticated","is_anonymous":false}', true);
set local role authenticated;
select * from public.save_recipe_submission('00000000-0000-4000-8000-000000000087',
  'Race Sour A', '[{"name":"Gin","measure":"2 oz"}]'::jsonb, 'Shake.', null, 'alcoholic',
  null, null, 'en', null, null);
select pg_sleep(20);
commit;

-- STEP 3, tab B, within those 20 s: run this whole block. It waits for tab A,
-- then expect: ERROR P0001 edit_cap.
begin;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000000086","role":"authenticated","is_anonymous":false}', true);
set local role authenticated;
select * from public.save_recipe_submission('00000000-0000-4000-8000-000000000087',
  'Race Sour B', '[{"name":"Gin","measure":"2 oz"}]'::jsonb, 'Shake.', null, 'alcoholic',
  null, null, 'en', null, null);
commit;

-- STEP 4, either tab: expect one row, name 'Race Sour A', status pending,
-- edit_count 5, usage edit_count 1. Then clean up (cascades to the
-- submission and the usage row).
select s.name, s.status, s.edit_count, u.edit_count as usage_edit_count, u.count as usage_count
from public.recipe_submissions s
left join public.recipe_submission_usage u
  on u.user_id = s.author_id and u.day = (now() at time zone 'utc')::date
where s.id = '00000000-0000-4000-8000-000000000087';

delete from auth.users where id = '00000000-0000-4000-8000-000000000086';
