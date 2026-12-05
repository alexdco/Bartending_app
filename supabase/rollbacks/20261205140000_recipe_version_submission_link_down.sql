-- Rollback for 20261205140000_recipe_version_submission_link.sql: puts back
-- the spec 0064 functions and the version reads without the submission link.

drop trigger if exists recipe_submissions_copy_based_on on public.recipe_submissions;
drop trigger if exists recipe_submissions_keep_links on public.recipe_submissions;
drop function if exists public.recipe_submissions_copy_based_on();
drop function if exists public.recipe_submissions_keep_links();

create or replace function public.fetch_recipe_versions(
  p_recipe_id uuid,
  p_locale text default 'en',
  p_mocktails_only boolean default false
)
returns table (
  id uuid,
  name text,
  instructions text,
  origin text,
  created_at timestamptz,
  updated_at timestamptz,
  original_changed boolean,
  lines jsonb,
  submission jsonb
)
language sql
stable
security invoker
set search_path = ''
as $$
  with current_fp as (
    select public.recipe_content_fingerprint(p_recipe_id) as fingerprint
  )
  select
    v.id,
    v.name,
    v.instructions,
    v.origin,
    v.created_at,
    v.updated_at,
    (fp.fingerprint is not null and v.original_fingerprint is distinct from fp.fingerprint),
    public.recipe_version_lines_json(v.id, p_locale),
    null::jsonb
  from public.recipe_versions v
  cross join current_fp fp
  where v.recipe_id = p_recipe_id
    and v.user_id = (select auth.uid())
    and public.recipe_is_visible(p_recipe_id)
    and (not p_mocktails_only or public.version_is_mocktail_safe(v.id))
  order by v.created_at, v.id;
$$;

create or replace function public.fetch_recipe_version(
  p_id uuid,
  p_locale text default 'en',
  p_mocktails_only boolean default false
)
returns table (
  id uuid,
  name text,
  instructions text,
  origin text,
  created_at timestamptz,
  updated_at timestamptz,
  original_changed boolean,
  lines jsonb,
  submission jsonb,
  recipe_id uuid,
  original_name text,
  original_visible boolean,
  original_display_name text,
  original_base_name text,
  original_glass text,
  original_alcoholic_status text,
  original_image_url text,
  mocktail_safe boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    v.id,
    v.name,
    v.instructions,
    v.origin,
    v.created_at,
    v.updated_at,
    (
      fp.fingerprint is not null
      and v.original_fingerprint is distinct from fp.fingerprint
    ) as original_changed,
    public.recipe_version_lines_json(v.id, p_locale) as lines,
    null::jsonb as submission,
    v.recipe_id,
    v.original_name,
    (
      r.id is not null
      and (
        not p_mocktails_only
        or r.id in (select ms.id from public.mocktail_safe_recipes ms)
      )
    ) as original_visible,
    coalesce(rt.name, r.name) as original_display_name,
    r.name as original_base_name,
    coalesce(rt.glass, r.glass) as original_glass,
    r.alcoholic_status as original_alcoholic_status,
    r.image_url as original_image_url,
    public.version_is_mocktail_safe(v.id) as mocktail_safe
  from public.recipe_versions v
  left join public.recipes r
    on r.id = v.recipe_id and r.deleted_at is null
  left join public.recipe_translations rt
    on rt.recipe_id = r.id and rt.locale = public.resolve_locale(p_locale)
  cross join lateral (
    select public.recipe_content_fingerprint(v.recipe_id) as fingerprint
  ) fp
  where v.id = p_id
    and v.user_id = (select auth.uid())
    and (not p_mocktails_only or public.version_is_mocktail_safe(v.id));
$$;

create or replace function public.fetch_my_recipe_versions(
  p_locale text default 'en',
  p_mocktails_only boolean default false
)
returns table (
  id uuid,
  name text,
  updated_at timestamptz,
  recipe_id uuid,
  original_visible boolean,
  original_display_name text,
  original_base_name text,
  original_image_url text,
  submission jsonb
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    v.id,
    v.name,
    v.updated_at,
    v.recipe_id,
    (
      r.id is not null
      and (
        not p_mocktails_only
        or r.id in (select ms.id from public.mocktail_safe_recipes ms)
      )
    ) as original_visible,
    coalesce(rt.name, r.name, v.original_name) as original_display_name,
    r.name as original_base_name,
    r.image_url as original_image_url,
    null::jsonb as submission
  from public.recipe_versions v
  left join public.recipes r
    on r.id = v.recipe_id and r.deleted_at is null
  left join public.recipe_translations rt
    on rt.recipe_id = r.id and rt.locale = public.resolve_locale(p_locale)
  where v.user_id = (select auth.uid())
    and (not p_mocktails_only or public.version_is_mocktail_safe(v.id))
  order by v.updated_at desc, v.id
  limit 100;
$$;

drop function if exists public.my_version_submissions(uuid[]);

drop function public.save_recipe_submission(uuid, text, jsonb, text, text, text, text, text, text, text, uuid);

create function public.save_recipe_submission(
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

revoke all on function public.save_recipe_submission(uuid, text, jsonb, text, text, text, text, text, text, text)
  from public, anon;
grant execute on function public.save_recipe_submission(uuid, text, jsonb, text, text, text, text, text, text, text)
  to authenticated, service_role;

drop function public.fetch_my_recipe_submission(uuid);

create function public.fetch_my_recipe_submission(p_id uuid default null)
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

revoke all on function public.fetch_my_recipe_submission(uuid) from public, anon;
grant execute on function public.fetch_my_recipe_submission(uuid) to authenticated, service_role;

drop function public.admin_fetch_recipe_submission(uuid);

create function public.admin_fetch_recipe_submission(p_id uuid)
returns table (
  id uuid,
  author_id uuid,
  status text,
  locale text,
  name text,
  instructions text,
  ingredients jsonb,
  glass text,
  alcoholic_status text,
  note text,
  photo_path text,
  text_screening text,
  photo_screening text,
  screening_note text,
  screening_attempts smallint,
  rejection_reason text,
  approved_recipe_id uuid,
  submitted_at timestamptz,
  reviewed_at timestamptz,
  created_at timestamptz,
  updated_at timestamptz,
  author_display_name text,
  author_blocked boolean,
  similar_recipes jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not public.is_current_user_admin() then
    raise exception using errcode = 'P0001', message = 'not_admin';
  end if;

  return query
  select
    s.id, s.author_id, s.status, s.locale, s.name, s.instructions, s.ingredients,
    s.glass, s.alcoholic_status, s.note, s.photo_path, s.text_screening,
    s.photo_screening, s.screening_note, s.screening_attempts, s.rejection_reason,
    s.approved_recipe_id, s.submitted_at, s.reviewed_at, s.created_at, s.updated_at,
    up.display_name,
    coalesce(up.submissions_blocked_at is not null, false),
    coalesce(
      (
        select jsonb_agg(jsonb_build_object('id', sr.id, 'name', sr.name, 'base_name', sr.base_name))
        from public.search_recipes(s.name, null, 5, 0, 'en', 'popular', false) sr
      ),
      '[]'::jsonb
    )
  from public.recipe_submissions s
  left join public.user_preferences up on up.user_id = s.author_id
  where s.id = p_id;

  if not found then
    raise exception using errcode = 'P0001', message = 'not_found';
  end if;
end;
$$;

revoke all on function public.admin_fetch_recipe_submission(uuid) from public, anon;
grant execute on function public.admin_fetch_recipe_submission(uuid) to authenticated, service_role;

drop function public.fetch_recipe_detail(uuid, text);

create function public.fetch_recipe_detail(p_id uuid, p_locale text default 'en'::text)
returns table (
  id uuid,
  name text,
  instructions text,
  image_url text,
  alcoholic_status text,
  glass text,
  difficulty text,
  method text,
  straining text,
  taste_tags text[],
  is_favorited boolean,
  ingredients jsonb,
  is_cocktaildb_recipe boolean,
  drink_style text,
  drink_style_note text,
  bartender_tip text,
  presentation_tip text,
  base_name text,
  mocktail_safe boolean,
  submitted_by_name text,
  is_community boolean
)
language sql
stable
set search_path = ''
as $$
  with resolved_locale as (
    select public.resolve_locale(p_locale) as locale
  )
  select
    r.id,
    coalesce(rt.name, r.name) as name,
    coalesce(rt.instructions, r.instructions) as instructions,
    r.image_url,
    r.alcoholic_status,
    coalesce(rt.glass, r.glass) as glass,
    r.difficulty,
    r.method,
    r.straining,
    coalesce(
      (
        select array_agg(coalesce(tt.name, t.name) order by t.normalized_name)
        from public.recipe_tags rtags
        join public.tags t on t.id = rtags.tag_id and t.kind = 'taste'
        left join public.tag_translations tt
          on tt.tag_id = t.id and tt.locale = (select locale from resolved_locale)
        where rtags.recipe_id = r.id
      ),
      array[]::text[]
    ) as taste_tags,
    exists (
      select 1 from public.favorites f
      where f.recipe_id = r.id and f.user_id = auth.uid()
    ) as is_favorited,
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'ingredient_id', ri.ingredient_id,
            'name', coalesce(it.name, i.name),
            'measure', coalesce(rit.measure, ri.measure),
            'sort_order', ri.sort_order,
            'amount_value', ri.amount_value,
            'amount_max_value', ri.amount_max_value,
            'amount_unit', ri.amount_unit,
            'category', i.category,
            'is_staple', i.is_staple,
            'allergens', i.allergens,
            -- Spec 0078 AC-9: both returned as stored; the estimator reads
            -- abv only on alcoholic lines and volume_role only on the rest.
            'abv', i.abv,
            'volume_role', i.volume_role,
            -- Spec 0076 AC-14: only alcoholic lines (null category included)
            -- carry a review flag and non alcoholic swaps.
            'swaps_reviewed',
              public.is_alcoholic_category(i.category) and i.substitutes_reviewed_at is not null,
            'na_swaps',
              case
                when public.is_alcoholic_category(i.category) then coalesce(
                  (
                    select jsonb_agg(top.swap order by top.rank)
                    from (
                      select
                        s.rank,
                        jsonb_build_object(
                          'substitute_ingredient_id', s.substitute_ingredient_id,
                          'name', coalesce(sit.name, si.name),
                          'ratio', s.ratio,
                          'note', coalesce(st.note, s.note),
                          'category', si.category,
                          'allergens', si.allergens
                        ) as swap
                      from public.ingredient_substitutes s
                      join public.ingredients si on si.id = s.substitute_ingredient_id
                      left join public.ingredient_translations sit
                        on sit.ingredient_id = si.id
                        and sit.locale = (select locale from resolved_locale)
                      left join public.ingredient_substitute_translations st
                        on st.ingredient_id = s.ingredient_id
                        and st.substitute_ingredient_id = s.substitute_ingredient_id
                        and st.locale = (select locale from resolved_locale)
                        and st.source_note_hash = s.note_hash
                      where s.ingredient_id = i.id
                        and not public.is_alcoholic_category(si.category)
                      order by s.rank
                      limit 3
                    ) as top
                  ),
                  '[]'::jsonb
                )
                else '[]'::jsonb
              end
          )
          order by ri.sort_order
        )
        from public.recipe_ingredients ri
        join public.ingredients i on i.id = ri.ingredient_id
        left join public.ingredient_translations it
          on it.ingredient_id = i.id and it.locale = (select locale from resolved_locale)
        left join public.recipe_ingredient_translations rit
          on rit.recipe_id = ri.recipe_id
          and rit.ingredient_id = ri.ingredient_id
          and rit.locale = (select locale from resolved_locale)
        where ri.recipe_id = r.id
      ),
      '[]'::jsonb
    ) as ingredients,
    (r.source = 'catalog' and r.source_id !~ '^custom:') as is_cocktaildb_recipe,
    r.drink_style,
    coalesce(rt.drink_style_note, r.drink_style_note) as drink_style_note,
    coalesce(rt.bartender_tip, r.bartender_tip) as bartender_tip,
    coalesce(rt.presentation_tip, r.presentation_tip) as presentation_tip,
    r.name as base_name,
    -- Spec 0063 AC-6: the one definition of mocktail safe, from the view.
    r.id in (select ms.id from public.mocktail_safe_recipes ms) as mocktail_safe,
    -- Spec 0064 AC-16: read live, null once the account is deleted.
    case when r.source = 'community' then public.recipe_submitted_by_name(r.id) end as submitted_by_name,
    r.source = 'community' as is_community
  from public.recipes r
  left join public.recipe_translations rt
    on rt.recipe_id = r.id and rt.locale = (select locale from resolved_locale)
  where r.id = p_id
    and r.deleted_at is null;
$$;

revoke all on function public.fetch_recipe_detail(uuid, text) from public;
grant execute on function public.fetch_recipe_detail(uuid, text) to anon, authenticated, service_role;

drop index if exists public.recipes_based_on_recipe_idx;
alter table public.recipes
  drop constraint if exists recipes_based_on_not_self,
  drop constraint if exists recipes_based_on_community_only,
  drop column if exists based_on_recipe_id;

drop index if exists public.recipe_submissions_based_on_recipe_idx;
drop index if exists public.recipe_submissions_source_version_idx;
drop index if exists public.recipe_submissions_one_pending_per_version;
alter table public.recipe_submissions
  drop column if exists based_on_recipe_id,
  drop column if exists source_version_id;
