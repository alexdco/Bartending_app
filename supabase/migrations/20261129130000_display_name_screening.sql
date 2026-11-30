-- Spec 0068 (display name screening), migration 1: the screening thread
-- (build plan task 1; AC-1, AC-2, AC-7, AC-8, AC-9, AC-10, AC-14).
--
-- user_preferences.display_name stays the one approved, public name. A new or
-- changed name waits as a candidate in user_display_name_moderation until the
-- screen-display-name Edge Function (Claude Haiku) allows it. Everyone else
-- keeps seeing the previous approved name until then. A failure leaves the
-- candidate pending and unpublished (fails closed); the 5 minute cron retries.
--
-- The only ways a name changes are set_display_name and save_recipe_submission,
-- both through the internal apply_display_name helper. Clients lose their
-- column grants on user_preferences.display_name.
--
-- Public names are read through get_display_names, which replaces the
-- user_display_names view (hidden by user_preferences RLS today, so nobody
-- saw anyone else's name). Its only dependent, admin_review_queue, is
-- rewired to join user_preferences first.
--
-- The rename limits (apply_display_name steps 4 and 5) land in migration 2.
-- The limit columns are created here, and record_display_name_screening
-- already keeps the flag window and the refund, so migration 2 only replaces
-- apply_display_name and get_my_display_name.
--
-- Deploy screen-display-name before applying this, so the first trigger call
-- has a target. The `secret_key` Vault secret must hold the real sb_secret key.
--
-- Applied by hand in the dashboard SQL editor. Rollback:
-- supabase/rollbacks/20261129130000_display_name_screening_down.sql.
-- Checks: supabase/tests/display_name_screening_check.sql.
-- Spec: docs/specs/0068-display-name-screening/index.md

-- 1. Tables -------------------------------------------------------------------

create table public.user_display_name_moderation (
  user_id uuid primary key references auth.users (id) on delete cascade,
  pending_display_name text
    check (
      pending_display_name is null
      or (
        pending_display_name = btrim(pending_display_name)
        and char_length(pending_display_name) between 1 and 50
      )
    ),
  status public.moderation_status,
  flag_note text check (flag_note is null or char_length(flag_note) <= 300),
  submitted_at timestamptz,
  screening_attempts smallint not null default 0 check (screening_attempts >= 0),
  claimed_at timestamptz,
  changed_at timestamptz,
  first_rename_used boolean not null default false,
  flagged_count smallint not null default 0 check (flagged_count >= 0),
  flag_window_started_at timestamptz,
  candidate_count smallint not null default 0 check (candidate_count >= 0),
  candidate_window_started_at timestamptz,
  updated_at timestamptz not null default now(),
  -- Invariant 1: candidate, status, and version token are all set or all null.
  constraint user_display_name_moderation_candidate_status
    check ((pending_display_name is null) = (status is null)),
  constraint user_display_name_moderation_status_submitted
    check ((status is null) = (submitted_at is null)),
  constraint user_display_name_moderation_never_approved
    check (status is distinct from 'approved')
);

comment on table public.user_display_name_moderation is
  'Spec 0068: a display name candidate and its screening state, 1:1 with users. Security definer functions and service_role only.';

create index user_display_name_moderation_candidates_idx
  on public.user_display_name_moderation (submitted_at)
  where status is not null;

create trigger user_display_name_moderation_set_updated_at
  before update on public.user_display_name_moderation
  for each row execute function public.set_updated_at();

alter table public.user_display_name_moderation enable row level security;
revoke all on public.user_display_name_moderation from anon, authenticated;

create table public.display_name_screening_daily_total (
  day date primary key,
  count integer not null default 0 check (count >= 0)
);

alter table public.display_name_screening_daily_total enable row level security;
revoke all on public.display_name_screening_daily_total from anon, authenticated;

-- 2. The shared write helper (internal, granted to no one) --------------------
--
-- Returns jsonb { status, display_name, pending_display_name } where status is
-- 'pending' | 'cleared' | 'cancelled' | 'unchanged'. Errors are P0001 with the
-- code in message.
--
-- A null or '' input is the clear path. Anything else is normalized
-- (btrim, then NFC) and must be 1 to 50 characters with no control, zero
-- width, or bidi override characters (AC-8); whitespace only is rejected.

create function public.apply_display_name(p_user_id uuid, p_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_approved text;
  v_mod public.user_display_name_moderation%rowtype;
begin
  if p_user_id is null then
    raise exception using errcode = 'P0001', message = 'anonymous_not_allowed';
  end if;

  -- 1. Normalize and validate (AC-8). Only null or '' means clear.
  if p_name is not null and p_name <> '' then
    v_name := normalize(btrim(p_name), nfc);
    if v_name = ''
      or char_length(v_name) > 50
      or v_name ~ '[\x01-\x1F\x7F-\x9F​-‏‪-‮⁠-⁤⁦-⁩﻿]'
    then
      raise exception using errcode = 'P0001', message = 'invalid_display_name';
    end if;
  end if;

  -- One row per user, locked for the whole transaction.
  insert into public.user_display_name_moderation (user_id)
  values (p_user_id)
  on conflict (user_id) do nothing;

  select * into v_mod
  from public.user_display_name_moderation m
  where m.user_id = p_user_id
  for update;

  select up.display_name into v_approved
  from public.user_preferences up
  where up.user_id = p_user_id;

  -- 2. Clear (AC-7): instant, unscreened, limits untouched.
  if v_name is null then
    if v_approved is null and v_mod.status is null then
      return jsonb_build_object(
        'status', 'unchanged', 'display_name', null, 'pending_display_name', null
      );
    end if;

    update public.user_preferences up
    set display_name = null
    where up.user_id = p_user_id;

    update public.user_display_name_moderation m
    set pending_display_name = null, status = null, flag_note = null,
        submitted_at = null, claimed_at = null, screening_attempts = 0
    where m.user_id = p_user_id;

    return jsonb_build_object(
      'status', 'cleared', 'display_name', null, 'pending_display_name', null
    );
  end if;

  -- 3. No ops. None of these touch the limits.
  if v_mod.status is not null and v_name = v_mod.pending_display_name then
    return jsonb_build_object(
      'status', 'unchanged', 'display_name', v_approved,
      'pending_display_name', v_mod.pending_display_name
    );
  end if;

  if v_name = v_approved then
    if v_mod.status is not null then
      update public.user_display_name_moderation m
      set pending_display_name = null, status = null, flag_note = null,
          submitted_at = null, claimed_at = null, screening_attempts = 0
      where m.user_id = p_user_id;

      return jsonb_build_object(
        'status', 'cancelled', 'display_name', v_approved, 'pending_display_name', null
      );
    end if;

    return jsonb_build_object(
      'status', 'unchanged', 'display_name', v_approved, 'pending_display_name', null
    );
  end if;

  -- 4 and 5 (window caps, counted rename) land in migration 2 (task 6).

  -- 6. Accept: a new candidate with a new version token.
  update public.user_display_name_moderation m
  set pending_display_name = v_name,
      status = 'pending',
      submitted_at = clock_timestamp(),
      screening_attempts = 0,
      claimed_at = null,
      flag_note = null,
      candidate_count = case
        when m.candidate_window_started_at is null
          or m.candidate_window_started_at <= now() - interval '24 hours'
        then 1
        else m.candidate_count + 1
      end,
      candidate_window_started_at = case
        when m.candidate_window_started_at is null
          or m.candidate_window_started_at <= now() - interval '24 hours'
        then now()
        else m.candidate_window_started_at
      end
  where m.user_id = p_user_id;

  return jsonb_build_object(
    'status', 'pending', 'display_name', v_approved, 'pending_display_name', v_name
  );
end;
$$;

revoke execute on function public.apply_display_name(uuid, text)
  from public, anon, authenticated, service_role;

-- 3. Client RPCs ---------------------------------------------------------------

create function public.set_display_name(p_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception using errcode = 'P0001', message = 'anonymous_not_allowed';
  end if;

  return public.apply_display_name(auth.uid(), p_name);
end;
$$;

revoke execute on function public.set_display_name(text) from public, anon;
grant execute on function public.set_display_name(text) to authenticated;

-- The owner's own state. Never the model's note. next_rename_at is computed
-- once the limits land (migration 2); until then a rename is always allowed.
create function public.get_my_display_name()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_approved text;
  v_mod public.user_display_name_moderation%rowtype;
begin
  select up.display_name into v_approved
  from public.user_preferences up
  where up.user_id = auth.uid();

  select * into v_mod
  from public.user_display_name_moderation m
  where m.user_id = auth.uid();

  return jsonb_build_object(
    'display_name', v_approved,
    'pending_display_name', v_mod.pending_display_name,
    'status', v_mod.status,
    'next_rename_at', null
  );
end;
$$;

revoke execute on function public.get_my_display_name() from public, anon;
grant execute on function public.get_my_display_name() to authenticated;

-- Approved names only, for anyone (AC-14). At most 200 ids per call.
create function public.get_display_names(p_user_ids uuid[])
returns table (user_id uuid, display_name text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if coalesce(cardinality(p_user_ids), 0) > 200 then
    raise exception using errcode = 'P0001', message = 'invalid_input';
  end if;

  return query
  select up.user_id, up.display_name
  from public.user_preferences up
  where up.user_id = any (coalesce(p_user_ids, '{}'))
    and up.display_name is not null;
end;
$$;

revoke execute on function public.get_display_names(uuid[]) from public;
grant execute on function public.get_display_names(uuid[]) to anon, authenticated;

-- 4. save_recipe_submission and fetch_my_recipe_submission ---------------------
--
-- A name is required only when the user has neither an approved name nor a
-- candidate. Otherwise p_display_name is ignored and a submission never
-- renames. A required name goes through apply_display_name, so it becomes a
-- pending candidate like any other. Everything else is unchanged from the
-- live definitions (read 2026-11-29).

create or replace function public.save_recipe_submission(
  p_id uuid,
  p_name text,
  p_ingredients jsonb,
  p_instructions text,
  p_glass text,
  p_alcoholic_status text,
  p_note text default null,
  p_photo_path text default null,
  p_locale text default 'en',
  p_display_name text default null
)
returns table (id uuid, status text, updated_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  uid uuid := auth.uid();
  v_name text;
  v_instructions text;
  v_glass text;
  v_note text;
  v_display_name text;
  v_ingredients jsonb;
  existing public.recipe_submissions%rowtype;
  is_edit boolean;
  current_display_name text;
  has_candidate boolean;
  blocked_at timestamptz;
  pending_count int;
  used_today int;
  today date := (now() at time zone 'utc')::date;
begin
  if uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception using errcode = 'P0001', message = 'anonymous';
  end if;

  if p_id is null then
    raise exception using errcode = 'P0001', message = 'not_editable';
  end if;

  -- Invariant 4: caps hold under concurrent saves by the same user.
  perform pg_advisory_xact_lock(hashtext('recipe_submission:' || uid::text));

  select up.display_name, up.submissions_blocked_at
  into current_display_name, blocked_at
  from public.user_preferences up
  where up.user_id = uid;

  select exists (
    select 1 from public.user_display_name_moderation m
    where m.user_id = uid and m.status is not null
  ) into has_candidate;

  if blocked_at is not null then
    raise exception using errcode = 'P0001', message = 'blocked';
  end if;

  select * into existing
  from public.recipe_submissions s
  where s.id = p_id
  for update;

  is_edit := found;

  -- Invariant 10: another user's id and an approved row look the same.
  if is_edit and (existing.author_id <> uid or existing.status = 'approved') then
    raise exception using errcode = 'P0001', message = 'not_editable';
  end if;

  v_name := nullif(btrim(coalesce(p_name, ''), E' \t\r\n'), '');
  if v_name is null or char_length(v_name) > 100 then
    raise exception using errcode = 'P0001', message = 'invalid_name';
  end if;

  v_ingredients := public.normalize_recipe_submission_ingredients(p_ingredients);
  if not public.recipe_submission_ingredients_valid(v_ingredients) then
    raise exception using errcode = 'P0001', message = 'invalid_ingredients';
  end if;

  v_instructions := nullif(btrim(coalesce(p_instructions, ''), E' \t\r\n'), '');
  if v_instructions is null or char_length(v_instructions) > 2000 then
    raise exception using errcode = 'P0001', message = 'invalid_instructions';
  end if;

  v_glass := nullif(btrim(coalesce(p_glass, ''), E' \t\r\n'), '');
  if v_glass is not null and char_length(v_glass) > 100 then
    raise exception using errcode = 'P0001', message = 'invalid_glass';
  end if;

  if p_alcoholic_status is null
    or p_alcoholic_status not in ('alcoholic', 'non_alcoholic', 'optional', 'unknown')
  then
    raise exception using errcode = 'P0001', message = 'invalid_alcoholic_status';
  end if;

  v_note := nullif(btrim(coalesce(p_note, ''), E' \t\r\n'), '');
  if v_note is not null and char_length(v_note) > 300 then
    raise exception using errcode = 'P0001', message = 'invalid_note';
  end if;

  if p_photo_path is not null
    and p_photo_path !~ ('^' || uid::text || '/' || p_id::text || '-[0-9a-f]{16}$')
  then
    raise exception using errcode = 'P0001', message = 'invalid_photo';
  end if;

  if not is_edit and not exists (
    select 1 from public.supported_locales sl where sl.code = p_locale
  ) then
    raise exception using errcode = 'P0001', message = 'invalid_locale';
  end if;

  -- Spec 0064 AC-3, narrowed by spec 0068: a name is required only when
  -- there is neither an approved name nor a candidate.
  if current_display_name is null and not has_candidate then
    v_display_name := nullif(btrim(coalesce(p_display_name, '')), '');
    if v_display_name is null then
      raise exception using errcode = 'P0001', message = 'display_name_required';
    end if;
  end if;

  -- AC-5: editing one of five pending rows still works (id <> p_id).
  select count(*) into pending_count
  from public.recipe_submissions s
  where s.author_id = uid
    and s.status = 'pending'
    and s.id <> p_id;

  if pending_count >= 5 then
    raise exception using errcode = 'P0001', message = 'pending_cap';
  end if;

  select u.count into used_today
  from public.recipe_submission_usage u
  where u.user_id = uid and u.day = today;

  if coalesce(used_today, 0) >= 10 then
    raise exception using errcode = 'P0001', message = 'daily_cap';
  end if;

  insert into public.recipe_submission_usage as u (user_id, day, count)
  values (uid, today, 1)
  on conflict (user_id, day) do update set count = u.count + 1;

  -- Spec 0068: the first name is a pending candidate, screened like any
  -- other. invalid_display_name propagates and rolls the save back.
  if v_display_name is not null then
    perform public.apply_display_name(uid, v_display_name);
  end if;

  if is_edit then
    -- AC-6: back to pending, reason cleared, new submitted_at, new screening.
    -- locale never changes on edit.
    update public.recipe_submissions s
    set status = 'pending',
        name = v_name,
        instructions = v_instructions,
        ingredients = v_ingredients,
        glass = v_glass,
        alcoholic_status = p_alcoholic_status,
        note = v_note,
        photo_path = p_photo_path,
        text_screening = 'pending',
        photo_screening = case when p_photo_path is null then null else 'pending' end,
        screening_note = null,
        screening_attempts = 0,
        screening_claimed_at = null,
        rejection_reason = null,
        reviewed_at = null,
        submitted_at = clock_timestamp()
    where s.id = p_id;
  else
    insert into public.recipe_submissions (
      id, author_id, status, locale, name, instructions, ingredients, glass,
      alcoholic_status, note, photo_path, photo_screening, submitted_at
    )
    values (
      p_id, uid, 'pending', p_locale, v_name, v_instructions, v_ingredients, v_glass,
      p_alcoholic_status, v_note, p_photo_path,
      case when p_photo_path is null then null else 'pending' end,
      clock_timestamp()
    );
  end if;

  return query
  select s.id, s.status, s.updated_at
  from public.recipe_submissions s
  where s.id = p_id;
end;
$$;

create or replace function public.fetch_my_recipe_submission(p_id uuid default null)
returns table (
  id uuid,
  status text,
  locale text,
  name text,
  instructions text,
  ingredients jsonb,
  glass text,
  alcoholic_status text,
  note text,
  photo_path text,
  rejection_reason text,
  approved_recipe_id uuid,
  updated_at timestamptz,
  needs_display_name boolean,
  blocked boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  uid uuid := auth.uid();
  v_needs_display_name boolean;
  v_blocked boolean;
begin
  if uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception using errcode = 'P0001', message = 'anonymous';
  end if;

  select
    coalesce(bool_or(up.display_name is null), true),
    coalesce(bool_or(up.submissions_blocked_at is not null), false)
  into v_needs_display_name, v_blocked
  from public.user_preferences up
  where up.user_id = uid;

  -- Spec 0068: a pending or flagged candidate counts as having a name.
  v_needs_display_name := v_needs_display_name and not exists (
    select 1 from public.user_display_name_moderation m
    where m.user_id = uid and m.status is not null
  );

  if p_id is null then
    return query
    select
      null::uuid, null::text, null::text, null::text, null::text, null::jsonb,
      null::text, null::text, null::text, null::text, null::text, null::uuid,
      null::timestamptz, v_needs_display_name, v_blocked;
    return;
  end if;

  return query
  select
    s.id, s.status, s.locale, s.name, s.instructions, s.ingredients, s.glass,
    s.alcoholic_status, s.note,
    case when s.status = 'approved' then null else s.photo_path end,
    s.rejection_reason, s.approved_recipe_id, s.updated_at,
    v_needs_display_name, v_blocked
  from public.recipe_submissions s
  where s.id = p_id and s.author_id = uid;

  if not found then
    raise exception using errcode = 'P0001', message = 'not_found';
  end if;
end;
$$;

-- 5. admin_review_queue off the view, then drop the view -----------------------
--
-- Unchanged from the live definition (read 2026-11-29) except the
-- author name join, which reads user_preferences directly.

create or replace function public.admin_review_queue(
  p_cursor_group smallint default null,
  p_cursor_sort_at timestamptz default null,
  p_cursor_id uuid default null,
  p_limit integer default 20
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
    raise exception 'not_admin';
  end if;

  if p_limit is null or p_limit not between 1 and 50
    or not (
      (p_cursor_group is null and p_cursor_sort_at is null and p_cursor_id is null)
      or (p_cursor_group is not null and p_cursor_sort_at is not null and p_cursor_id is not null)
    )
  then
    raise exception 'invalid_input';
  end if;

  with page as (
    select q.comment_id, q.review_group, q.sort_at
    from public.admin_review_candidates() q
    where p_cursor_group is null
      or (q.review_group, q.sort_at, q.comment_id) > (p_cursor_group, p_cursor_sort_at, p_cursor_id)
    order by q.review_group, q.sort_at, q.comment_id
    limit p_limit + 1
  )
  select
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'review_group', page.review_group,
          'sort_at', page.sort_at,
          'recipe_name', r.name,
          'author_name', dn.display_name,
          'comment', jsonb_build_object(
            'id', c.id,
            'user_id', c.user_id,
            'recipe_id', c.recipe_id,
            'body', c.body,
            'created_at', c.created_at,
            'updated_at', c.updated_at,
            'moderation_status', c.moderation_status,
            'photos', coalesce(
              (
                select jsonb_agg(
                  jsonb_build_object(
                    'id', cp.id,
                    'storage_path', cp.storage_path,
                    'position', cp.position,
                    'width', cp.width,
                    'height', cp.height,
                    'alt_text', cp.alt_text,
                    'moderation_status', cp.moderation_status
                  )
                  order by cp.position
                )
                from public.comment_photos cp
                where cp.comment_id = c.id
              ),
              '[]'::jsonb
            )
          ),
          'targets', (
            select coalesce(jsonb_agg(t.target order by t.ord), '[]'::jsonb)
            from (
              select -1 as ord,
                public.admin_review_target_json(
                  'comment', c.id, null, c.moderation_status, c.flag_reason, null
                ) as target
              where c.moderation_status = 'flagged'
                or exists (
                  select 1 from public.content_reports cr
                  where cr.comment_id = c.id and cr.target_kind = 'comment' and cr.resolved_at is null
                )
              union all
              select cp.position,
                public.admin_review_target_json(
                  'photo', c.id, cp.id, cp.moderation_status, cp.flag_reason, cp.flag_categories
                )
              from public.comment_photos cp
              where cp.comment_id = c.id
                and (
                  cp.moderation_status = 'flagged'
                  or exists (
                    select 1 from public.content_reports cr
                    where cr.photo_id = cp.id and cr.target_kind = 'photo' and cr.resolved_at is null
                  )
                )
            ) t
          )
        )
        order by page.review_group, page.sort_at, page.comment_id
      ),
      '[]'::jsonb
    ),
    count(*)
  into v_rows, v_count
  from page
  join public.comments c on c.id = page.comment_id
  join public.recipes r on r.id = c.recipe_id
  left join public.user_preferences dn on dn.user_id = c.user_id;

  if v_count > p_limit then
    v_rows := v_rows - p_limit;
    return jsonb_build_object(
      'rows', v_rows,
      'next_cursor', jsonb_build_object(
        'review_group', v_rows -> (p_limit - 1) -> 'review_group',
        'sort_at', v_rows -> (p_limit - 1) -> 'sort_at',
        'id', v_rows -> (p_limit - 1) -> 'comment' -> 'id'
      )
    );
  end if;

  return jsonb_build_object('rows', v_rows, 'next_cursor', null);
end;
$$;

-- The live check before writing this found admin_review_queue as the only
-- dependent (pg_depend and function bodies). A plain drop fails loudly if
-- anything else appeared since.
drop view public.user_display_names;

-- 6. Clients can no longer write the public name (AC-9, invariant 3) ----------
--
-- The grants are column level, so theme, locale, bartender_mode_enabled, and
-- user_id keep their insert and update grants.
revoke insert (display_name), update (display_name) on public.user_preferences from authenticated;
revoke insert (display_name), update (display_name) on public.user_preferences from anon;

-- 7. Screening functions (service role only) -----------------------------------

-- Takes one check from today's (UTC) budget. False once p_cap are used.
create function public.reserve_display_name_screening(p_cap integer default 300)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reserved boolean;
  v_cap integer := greatest(coalesce(p_cap, 300), 0);
begin
  if v_cap = 0 then
    return false;
  end if;

  insert into public.display_name_screening_daily_total as t (day, count)
  values ((now() at time zone 'utc')::date, 1)
  on conflict (day) do update
    set count = t.count + 1
    where t.count < v_cap
  returning true into v_reserved;

  return coalesce(v_reserved, false);
end;
$$;

-- Trigger mode (p_user_id set): that one row. Sweep mode: up to p_limit rows
-- pending for more than 2 minutes, oldest first. Either way only pending rows
-- whose 3 minute lease is free, locked with skip locked and stamped.
create function public.claim_pending_display_names(
  p_user_id uuid default null,
  p_limit integer default 20
)
returns table (user_id uuid, submitted_at timestamptz, candidate text)
language sql
security definer
set search_path = ''
as $$
  with claimable as (
    select m.user_id
    from public.user_display_name_moderation m
    where m.status = 'pending'
      and (m.claimed_at is null or m.claimed_at < now() - interval '3 minutes')
      and (
        (p_user_id is not null and m.user_id = p_user_id)
        or (p_user_id is null and m.submitted_at < now() - interval '2 minutes')
      )
    order by m.submitted_at
    limit case
      when p_user_id is not null then 1
      else least(greatest(coalesce(p_limit, 20), 1), 50)
    end
    for update skip locked
  )
  update public.user_display_name_moderation m
  set claimed_at = now()
  from claimable
  where m.user_id = claimable.user_id
  returning m.user_id, m.submitted_at, m.pending_display_name;
$$;

-- Records one verdict for the claimed version. Returns null (stale, a quiet
-- no op) when the row's submitted_at moved or it is no longer pending.
-- Otherwise returns 'approved' (allowed and published), 'flagged', or
-- 'pending' (failed or skipped, retried on the next sweep). Writes only
-- user_preferences.display_name and the moderation row (invariant 5).
create function public.record_display_name_screening(
  p_user_id uuid,
  p_submitted_at timestamptz,
  p_outcome text,
  p_note text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mod public.user_display_name_moderation%rowtype;
  v_approved text;
  v_is_backfill boolean;
begin
  if p_outcome is null or p_outcome not in ('allowed', 'flagged', 'failed', 'skipped') then
    raise exception using errcode = 'P0001', message = 'invalid_input';
  end if;

  select * into v_mod
  from public.user_display_name_moderation m
  where m.user_id = p_user_id
  for update;

  if not found
    or v_mod.status is distinct from 'pending'
    or v_mod.submitted_at is distinct from p_submitted_at
  then
    return null;
  end if;

  if p_outcome = 'allowed' then
    insert into public.user_preferences as up (user_id, display_name)
    values (p_user_id, v_mod.pending_display_name)
    on conflict (user_id) do update set display_name = excluded.display_name;

    update public.user_display_name_moderation m
    set pending_display_name = null, status = null, flag_note = null,
        submitted_at = null, claimed_at = null, screening_attempts = 0
    where m.user_id = p_user_id;

    return 'approved';
  end if;

  if p_outcome = 'flagged' then
    select up.display_name into v_approved
    from public.user_preferences up
    where up.user_id = p_user_id;

    -- Derived at record time: a backfill row's candidate is the approved name.
    v_is_backfill := v_approved is not null and v_approved = v_mod.pending_display_name;

    if v_is_backfill then
      update public.user_preferences up
      set display_name = null
      where up.user_id = p_user_id;
    end if;

    update public.user_display_name_moderation m
    set status = 'flagged',
        flag_note = left(nullif(btrim(coalesce(p_note, '')), ''), 300),
        claimed_at = null,
        -- Refund a counted rename (it was counted when changed_at was set
        -- with this candidate).
        changed_at = case
          when m.changed_at is not null and m.changed_at >= m.submitted_at - interval '1 second'
          then null
          else m.changed_at
        end,
        flagged_count = case
          when m.flag_window_started_at is null
            or m.flag_window_started_at <= now() - interval '24 hours'
          then 1
          else m.flagged_count + 1
        end,
        flag_window_started_at = case
          when m.flag_window_started_at is null
            or m.flag_window_started_at <= now() - interval '24 hours'
          then now()
          else m.flag_window_started_at
        end
    where m.user_id = p_user_id;

    return 'flagged';
  end if;

  update public.user_display_name_moderation m
  set screening_attempts = case
        when p_outcome = 'failed' then least(m.screening_attempts + 1, 32767)
        else m.screening_attempts
      end,
      claimed_at = null
  where m.user_id = p_user_id;

  return 'pending';
end;
$$;

revoke execute on function public.reserve_display_name_screening(integer) from public, anon, authenticated;
revoke execute on function public.claim_pending_display_names(uuid, integer) from public, anon, authenticated;
revoke execute on function public.record_display_name_screening(uuid, timestamptz, text, text) from public, anon, authenticated;
grant execute on function public.reserve_display_name_screening(integer) to service_role;
grant execute on function public.claim_pending_display_names(uuid, integer) to service_role;
grant execute on function public.record_display_name_screening(uuid, timestamptz, text, text) to service_role;

-- 8. Screening triggers --------------------------------------------------------
--
-- net.http_post only queues the request, and it commits with the saving
-- transaction. Errors are swallowed so a rename never fails because of
-- screening; the cron picks those rows up. Insert and update are two
-- triggers because a WHEN on insert can't read OLD.

select vault.create_secret('REPLACE_ME_VIA_DASHBOARD_SQL_EDITOR', 'secret_key')
where not exists (select 1 from vault.secrets where name = 'secret_key');

create function public.request_display_name_screening()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    perform net.http_post(
      url := 'https://ctuzjhhpnkkhooneporu.supabase.co/functions/v1/screen-display-name',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'apikey', (
          select decrypted_secret
          from vault.decrypted_secrets
          where name = 'secret_key'
        )
      ),
      body := jsonb_build_object('user_id', new.user_id),
      timeout_milliseconds := 5000
    );
  exception when others then
    raise warning 'request_display_name_screening: % (%)', sqlerrm, sqlstate;
  end;
  return null;
end;
$$;

revoke execute on function public.request_display_name_screening() from public, anon, authenticated;

create trigger user_display_name_moderation_request_screening_insert
  after insert on public.user_display_name_moderation
  for each row
  when (new.status = 'pending')
  execute function public.request_display_name_screening();

create trigger user_display_name_moderation_request_screening_update
  after update on public.user_display_name_moderation
  for each row
  when (new.status = 'pending' and new.submitted_at is distinct from old.submitted_at)
  execute function public.request_display_name_screening();

-- 9. Cron: every 5 minutes (AC-10) ---------------------------------------------

select cron.schedule(
  'screen-display-names',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := 'https://ctuzjhhpnkkhooneporu.supabase.co/functions/v1/screen-display-name',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', (
        select decrypted_secret
        from vault.decrypted_secrets
        where name = 'secret_key'
      )
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 5000
  );
  $$
);

notify pgrst, 'reload schema';
