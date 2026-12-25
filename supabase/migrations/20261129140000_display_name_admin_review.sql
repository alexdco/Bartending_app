-- Spec 0068 (display name screening), migration 2: admin review
-- (build plan task 5; AC-3, AC-4, AC-10, AC-12).
--
-- Flagged display name candidates, and candidates still unscreened 6 hours
-- after they were submitted, join the Needs review tab on /admin/comments as
-- a Names group, and the admin nav badge counts them. Approve publishes the
-- candidate and counts as the person's rename for the day; Reset clears both
-- names (the person shows as "Community member") and clears their rename
-- limits. Either action on a candidate the person has since replaced or
-- cancelled returns 'stale' and changes nothing (invariant 4).
--
-- The queue and the badge read one shared candidates function, so they match
-- (the same pattern as admin_review_candidates for comments).
--
-- Applied by hand in the dashboard SQL editor, after migration 1. Rollback:
-- supabase/rollbacks/20261129140000_display_name_admin_review_down.sql.
-- Checks: supabase/tests/display_name_admin_review_check.sql.
-- Spec: docs/specs/0068-display-name-screening/index.md

-- 1. The shared candidates function ------------------------------------------
--
-- label 'flagged' sorts before 'not_screened', so ordering by the label text
-- puts flagged names first. A pending row older than 6 hours stays pending, so
-- screening can still clear it, and Approve or Reset still apply (AC-10).

create function public.admin_display_name_review_candidates()
returns table (user_id uuid, label text, submitted_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select
    m.user_id,
    case when m.status = 'flagged' then 'flagged' else 'not_screened' end,
    m.submitted_at
  from public.user_display_name_moderation m
  where m.status = 'flagged'
    or (m.status = 'pending' and m.submitted_at < now() - interval '6 hours');
$$;

revoke execute on function public.admin_display_name_review_candidates() from public, anon, authenticated;

-- 2. The Names queue -----------------------------------------------------------
--
-- Returns jsonb { rows, next_cursor }. Each row carries the approved name, the
-- candidate, whether it is a backfill row, the status, the label, the model's
-- note, and the attempts count.
--
-- is_existing_name follows the spec's rule, derived now: the candidate equals
-- the approved name. KNOWN GAP (deferred, owed to /architect before the
-- backfill, task 9): a flagged backfill row has display_name nulled at record
-- time, so this reads false for it. Pending ("Not screened") backfill rows
-- are labelled correctly.

create function public.admin_display_name_review_queue(
  p_cursor_label text default null,
  p_cursor_submitted_at timestamptz default null,
  p_cursor_user_id uuid default null,
  p_limit integer default 50
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rows jsonb;
  v_count integer;
begin
  if not public.is_current_user_admin() then
    raise exception using errcode = 'P0001', message = 'forbidden';
  end if;

  if p_limit is null or p_limit not between 1 and 50
    or (p_cursor_label is not null and p_cursor_label not in ('flagged', 'not_screened'))
    or not (
      (p_cursor_label is null and p_cursor_submitted_at is null and p_cursor_user_id is null)
      or (p_cursor_label is not null and p_cursor_submitted_at is not null and p_cursor_user_id is not null)
    )
  then
    raise exception using errcode = 'P0001', message = 'invalid_input';
  end if;

  with page as (
    select q.user_id, q.label, q.submitted_at
    from public.admin_display_name_review_candidates() q
    where p_cursor_label is null
      or (q.label, q.submitted_at, q.user_id) > (p_cursor_label, p_cursor_submitted_at, p_cursor_user_id)
    order by q.label, q.submitted_at, q.user_id
    limit p_limit + 1
  )
  select
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'user_id', page.user_id,
          'approved_name', up.display_name,
          'candidate', m.pending_display_name,
          'is_existing_name', coalesce(up.display_name = m.pending_display_name, false),
          'status', m.status,
          'label', page.label,
          'flag_note', m.flag_note,
          'screening_attempts', m.screening_attempts,
          'submitted_at', page.submitted_at
        )
        order by page.label, page.submitted_at, page.user_id
      ),
      '[]'::jsonb
    ),
    count(*)
  into v_rows, v_count
  from page
  join public.user_display_name_moderation m on m.user_id = page.user_id
  left join public.user_preferences up on up.user_id = page.user_id;

  if v_count > p_limit then
    v_rows := v_rows - p_limit;
    return jsonb_build_object(
      'rows', v_rows,
      'next_cursor', jsonb_build_object(
        'label', v_rows -> (p_limit - 1) -> 'label',
        'submitted_at', v_rows -> (p_limit - 1) -> 'submitted_at',
        'user_id', v_rows -> (p_limit - 1) -> 'user_id'
      )
    );
  end if;

  return jsonb_build_object('rows', v_rows, 'next_cursor', null);
end;
$$;

revoke execute on function public.admin_display_name_review_queue(text, timestamptz, uuid, integer) from public, anon;
grant execute on function public.admin_display_name_review_queue(text, timestamptz, uuid, integer) to authenticated;

-- 3. Approve ------------------------------------------------------------------
--
-- Publishes the candidate (pending or flagged) and counts it as the person's
-- rename for the day (changed_at = now()). A submitted_at that no longer
-- matches means the person replaced or cancelled it: 'stale', nothing changes.

create function public.admin_approve_display_name(p_user_id uuid, p_submitted_at timestamptz)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mod public.user_display_name_moderation%rowtype;
begin
  if not public.is_current_user_admin() then
    raise exception using errcode = 'P0001', message = 'forbidden';
  end if;

  select * into v_mod
  from public.user_display_name_moderation m
  where m.user_id = p_user_id
  for update;

  if not found
    or v_mod.status is null
    or v_mod.status not in ('pending', 'flagged')
    or v_mod.submitted_at is distinct from p_submitted_at
  then
    return 'stale';
  end if;

  insert into public.user_preferences as up (user_id, display_name)
  values (p_user_id, v_mod.pending_display_name)
  on conflict (user_id) do update set display_name = excluded.display_name;

  update public.user_display_name_moderation m
  set pending_display_name = null, status = null, flag_note = null,
      submitted_at = null, claimed_at = null, screening_attempts = 0,
      changed_at = now()
  where m.user_id = p_user_id;

  return 'approved';
end;
$$;

-- 4. Reset --------------------------------------------------------------------
--
-- Clears the candidate and the approved name, so the person shows as
-- "Community member", and clears every rename limit so they can set a new
-- name straight away (AC-4). Same stale guard as Approve.

create function public.admin_reset_display_name(p_user_id uuid, p_submitted_at timestamptz)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mod public.user_display_name_moderation%rowtype;
begin
  if not public.is_current_user_admin() then
    raise exception using errcode = 'P0001', message = 'forbidden';
  end if;

  select * into v_mod
  from public.user_display_name_moderation m
  where m.user_id = p_user_id
  for update;

  if not found
    or v_mod.status is null
    or v_mod.status not in ('pending', 'flagged')
    or v_mod.submitted_at is distinct from p_submitted_at
  then
    return 'stale';
  end if;

  update public.user_preferences up
  set display_name = null
  where up.user_id = p_user_id;

  update public.user_display_name_moderation m
  set pending_display_name = null, status = null, flag_note = null,
      submitted_at = null, claimed_at = null, screening_attempts = 0,
      changed_at = null, first_rename_used = false,
      flagged_count = 0, flag_window_started_at = null,
      candidate_count = 0, candidate_window_started_at = null
  where m.user_id = p_user_id;

  return 'reset';
end;
$$;

revoke execute on function public.admin_approve_display_name(uuid, timestamptz) from public, anon;
revoke execute on function public.admin_reset_display_name(uuid, timestamptz) from public, anon;
grant execute on function public.admin_approve_display_name(uuid, timestamptz) to authenticated;
grant execute on function public.admin_reset_display_name(uuid, timestamptz) to authenticated;

-- 5. The badge counts names too (AC-3) ----------------------------------------
--
-- Unchanged from the live definition (read 2026-11-29) except the added names
-- count. It keeps raising 'not_admin', as the comment review functions do.

create or replace function public.admin_review_count()
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_current_user_admin() then
    raise exception 'not_admin';
  end if;

  return (select count(*)::integer from public.admin_review_candidates())
    + (select count(*)::integer from public.admin_display_name_review_candidates());
end;
$$;
