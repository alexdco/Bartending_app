-- Rollback for 20261129130000_display_name_screening.sql (spec 0068, task 1).
--
-- Re-grants the client column writes, restores the user_display_names view,
-- the old save_recipe_submission display name rule, fetch_my_recipe_submission,
-- and the view join in admin_review_queue, then drops the new objects.
-- Pending candidates are discarded. Approved names never left
-- user_preferences, so they are untouched. Run in the dashboard SQL editor.
begin;

select cron.unschedule('screen-display-names')
where exists (select 1 from cron.job where jobname = 'screen-display-names');

drop trigger if exists user_display_name_moderation_request_screening_insert on public.user_display_name_moderation;
drop trigger if exists user_display_name_moderation_request_screening_update on public.user_display_name_moderation;
drop function if exists public.request_display_name_screening();

drop function if exists public.record_display_name_screening(uuid, timestamptz, text, text);
drop function if exists public.claim_pending_display_names(uuid, integer);
drop function if exists public.reserve_display_name_screening(integer);

grant insert (display_name), update (display_name) on public.user_preferences to authenticated;

create view public.user_display_names as
  select user_id, display_name
  from public.user_preferences;

grant select on public.user_display_names to anon, authenticated;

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

  -- AC-3: a display name is required once, saved with the submission.
  if current_display_name is null then
    v_display_name := nullif(btrim(coalesce(p_display_name, '')), '');
    if v_display_name is null then
      raise exception using errcode = 'P0001', message = 'display_name_required';
    end if;
    if char_length(v_display_name) > 50 then
      raise exception using errcode = 'P0001', message = 'invalid_display_name';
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

  if v_display_name is not null then
    insert into public.user_preferences as up (user_id, display_name)
    values (uid, v_display_name)
    on conflict (user_id) do update set display_name = excluded.display_name;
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
  left join public.user_display_names dn on dn.user_id = c.user_id;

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

drop function if exists public.get_display_names(uuid[]);
drop function if exists public.get_my_display_name();
drop function if exists public.set_display_name(text);
drop function if exists public.apply_display_name(uuid, text);

drop table if exists public.display_name_screening_daily_total;
drop table if exists public.user_display_name_moderation;

notify pgrst, 'reload schema';

commit;
