-- Rollback for 20261220120000_submission_edit_cap.sql (spec 0086). Apply by
-- hand in the SQL editor.
--
-- Puts back the 20261205140000 save_recipe_submission body, where every save
-- (edits included) counts toward the daily cap of 10, then drops the edit
-- columns. Usage rows written while 0086 was live undercount edits for the
-- rest of that UTC day, which is harmless.

begin;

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
  p_display_name text default null,
  p_source_version_id uuid default null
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
  v_based_on uuid;
  v_constraint text;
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

  -- Spec 0083 AC-15: read only when this call creates the row. The version
  -- must be the caller's; its original is read here, never from the client.
  -- On an edit the stored links are kept and p_source_version_id is ignored.
  if not is_edit and p_source_version_id is not null then
    select v.recipe_id into v_based_on
    from public.recipe_versions v
    where v.id = p_source_version_id and v.user_id = uid;

    if not found then
      raise exception using errcode = 'P0001', message = 'invalid_version';
    end if;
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

  -- Spec 0083 AC-16: one pending submission per version, on both paths.
  begin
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
      alcoholic_status, note, photo_path, photo_screening, submitted_at,
      source_version_id, based_on_recipe_id
    )
    values (
      p_id, uid, 'pending', p_locale, v_name, v_instructions, v_ingredients, v_glass,
      p_alcoholic_status, v_note, p_photo_path,
      case when p_photo_path is null then null else 'pending' end,
      clock_timestamp(),
      p_source_version_id,
      v_based_on
    );
  end if;
  exception when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint = 'recipe_submissions_one_pending_per_version' then
      raise exception using errcode = 'P0001', message = 'version_pending';
    end if;
    raise;
  end;

  return query
  select s.id, s.status, s.updated_at
  from public.recipe_submissions s
  where s.id = p_id;
end;
$$;

revoke all on function public.save_recipe_submission(uuid, text, jsonb, text, text, text, text, text, text, text, uuid)
  from public, anon;
grant execute on function public.save_recipe_submission(uuid, text, jsonb, text, text, text, text, text, text, text, uuid)
  to authenticated, service_role;

alter table public.recipe_submission_usage
  drop constraint if exists recipe_submission_usage_edit_count_check,
  drop column if exists edit_count;

comment on column public.recipe_submission_usage.count is null;

alter table public.recipe_submissions
  drop constraint if exists recipe_submissions_edit_count_check,
  drop column if exists edit_count,
  drop column if exists edit_day;

commit;
