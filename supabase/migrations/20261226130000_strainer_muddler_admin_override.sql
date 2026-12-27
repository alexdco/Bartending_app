-- Strainer and muddler as gear (spec 0094, migration C: AC-4 admin override).
--
-- _upsert_recipe_core, admin_upsert_recipe, and admin_approve_recipe_submission
-- gain two trailing parameters, p_set_extra_tools boolean default false and
-- p_extra_tools text[] default null. When p_set_extra_tools is true,
-- p_extra_tools must be a non null subset of {strainer, muddler} or the call
-- raises 'extra tools must be strainer or muddler'; the value is stored
-- deduplicated in the order strainer, muddler with extra_tools_source
-- 'admin'. When false, extra_tools is left as it is.
--
-- A new parameter list can't go through create or replace (it would add a
-- second overload, and PostgREST then fails named calls with PGRST203), so all
-- three are dropped by their exact signatures (outer functions first) and
-- recreated in this one file, with their grants restated. Bodies otherwise
-- unchanged: the core from 20261209150000_classify_recipes_no_method.sql, the
-- outer two from 20261204160000_admin_taste_axis.sql (all three checked equal
-- to the live definitions on 2026-12-24).
--
-- Run in the dashboard SQL editor, then redeploy admin-approve-submission.
-- The old function and the old web form send no new params, and the defaults
-- keep them working (extra_tools left as it is).
--
-- Rollback: supabase/rollbacks/20261226130000_strainer_muddler_admin_override_down.sql
-- Check:    supabase/tests/strainer_muddler_gear_check.sql
-- Spec:     docs/specs/0094-strainer-muddler-gear/index.md

begin;

drop function public.admin_approve_recipe_submission(
  uuid, timestamptz, uuid, text, text, text, text, text, jsonb, jsonb, jsonb, boolean, text, boolean, smallint, text, text
);
drop function public.admin_upsert_recipe(
  uuid, text, text, text, text, text, jsonb, jsonb, jsonb, boolean, text, boolean, smallint
);
drop function public._upsert_recipe_core(
  text, text, uuid, uuid, uuid, text, text, text, text, text, jsonb, jsonb, jsonb, boolean, text, boolean, smallint
);

-- 1. _upsert_recipe_core -----------------------------------------------------
create function public._upsert_recipe_core(
  p_source text,
  p_source_id text,
  p_submitted_by uuid,
  p_new_recipe_id uuid,
  p_recipe_id uuid,
  p_name text,
  p_instructions text,
  p_glass text,
  p_alcoholic_status text,
  p_region text,
  p_ingredients jsonb,
  p_tags jsonb,
  p_flavor_profile jsonb,
  p_set_method boolean,
  p_method text,
  p_set_fame_score boolean,
  p_fame_score smallint,
  p_set_extra_tools boolean default false,
  p_extra_tools text[] default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  recipe_row_id uuid;
  ingredient jsonb;
  tag jsonb;
  flavor jsonb;
  flavor_name text;
  flavor_axis text;
  ingredient_row_id uuid;
  tag_row_id uuid;
  tag_row_kind text;
  ingredient_count int;
  stored public.recipes%rowtype;
  stored_ingredients jsonb;
  input_ingredients jsonb;
  stored_tags text[];
  input_tags text[];
  import_owned_changed boolean;
  old_region text;
  old_fame_score smallint;
  rank_changed boolean;
begin
  if p_name is null or btrim(p_name) = '' then
    raise exception 'name is required';
  end if;

  if length(p_name) > 200 then
    raise exception 'name must be 200 characters or fewer';
  end if;

  if p_instructions is null or btrim(p_instructions) = '' then
    raise exception 'instructions are required';
  end if;

  if length(p_instructions) > 10000 then
    raise exception 'instructions must be 10,000 characters or fewer';
  end if;

  if p_alcoholic_status is null
    or p_alcoholic_status not in ('alcoholic', 'non_alcoholic', 'optional', 'unknown')
  then
    raise exception 'alcoholic_status must be one of alcoholic, non_alcoholic, optional, unknown';
  end if;

  select coalesce(jsonb_array_length(p_ingredients), 0) into ingredient_count;

  if ingredient_count = 0 then
    raise exception 'at least one ingredient is required';
  end if;

  -- Spec 0081 AC-20, validation order: the array shape, each element's
  -- shape, the axis (for every element, blank names included, so a bad axis
  -- never reaches tags_taste_axis_check), then the name length.
  if p_flavor_profile is not null then
    if jsonb_typeof(p_flavor_profile) <> 'array' then
      raise exception 'invalid flavor entry';
    end if;

    for flavor in select * from jsonb_array_elements(p_flavor_profile)
    loop
      if jsonb_typeof(flavor) = 'string' then
        flavor_name := flavor #>> '{}';
        flavor_axis := null;
      elsif jsonb_typeof(flavor) = 'object' and jsonb_typeof(flavor -> 'name') = 'string' then
        flavor_name := flavor ->> 'name';
        -- Missing, JSON null, and '' all read as no axis.
        flavor_axis := nullif(flavor ->> 'axis', '');
      else
        raise exception 'invalid flavor entry';
      end if;

      if flavor_axis is not null
        and flavor_axis not in ('sweet', 'sour', 'bitter', 'boozy', 'refreshing', 'fruity', 'spicy', 'creamy')
      then
        raise exception 'invalid taste axis: %', flavor_axis;
      end if;

      if length(btrim(flavor_name)) > 50 then
        raise exception 'flavor must be 50 characters or fewer: %', flavor_name;
      end if;
    end loop;
  end if;

  -- Spec 0090 AC-2: a caller that sets the method must pick one. The null
  -- check runs first (blank reads as null); 'none' is an admin's "no method
  -- applies" mark. recipes_method_check would also reject an unknown value;
  -- this gives the admin form a readable message first.
  if p_set_method and nullif(btrim(p_method), '') is null then
    raise exception 'choose a method';
  end if;

  if p_set_method
    and btrim(p_method) not in ('shake', 'stir', 'build', 'blend', 'layer', 'none')
  then
    raise exception 'method must be one of shake, stir, build, blend, layer, none';
  end if;

  -- Spec 0056 AC-10: a whole number from 0 to 100, or null (the next import
  -- scores it). smallint already rules out fractions.
  if p_set_fame_score
    and p_fame_score is not null
    and (p_fame_score < 0 or p_fame_score > 100)
  then
    raise exception 'fame score must be a whole number from 0 to 100';
  end if;

  -- Spec 0094 AC-4: a caller that sets the extra tools sends a non null
  -- subset of {strainer, muddler} ({} means the drink needs neither).
  if p_set_extra_tools
    and (p_extra_tools is null
         or not (p_extra_tools <@ array['strainer', 'muddler']::text[])
         or array_position(p_extra_tools, null) is not null)
  then
    raise exception 'extra tools must be strainer or muddler';
  end if;

  perform pg_advisory_xact_lock(hashtext('admin_upsert_recipe'));

  if p_recipe_id is null then
    insert into public.recipes (
      id, source_id, source, submitted_by, name, instructions, glass, alcoholic_status, region, fame_score
    )
    values (
      coalesce(p_new_recipe_id, gen_random_uuid()),
      coalesce(p_source_id, 'admin-' || gen_random_uuid()::text),
      p_source,
      p_submitted_by,
      p_name,
      p_instructions,
      p_glass,
      p_alcoholic_status,
      p_region,
      case when p_set_fame_score then p_fame_score end
    )
    returning id into recipe_row_id;

    rank_changed := p_region is not null
      or (p_set_fame_score and p_fame_score is not null);
  else
    -- Spec 0056 AC-1: read the stored row under the row lock before any
    -- write, so the comparison never sees content an import is changing.
    select * into stored
    from public.recipes r
    where r.id = p_recipe_id
    for update;

    if not found then
      raise exception 'recipe not found: %', p_recipe_id;
    end if;

    -- AC-10: the old region is read before the write, so both the region a
    -- recipe leaves and the one it joins are reranked.
    old_region := stored.region;
    old_fame_score := stored.fame_score;
    rank_changed := p_region is distinct from old_region
      or (p_set_fame_score and p_fame_score is distinct from old_fame_score);

    if stored.source = 'catalog' and stored.admin_locked_at is null then
      -- Each side is normalized the way the form normalizes before sending:
      -- ingredient names to ingredients.normalized_name, measures trimmed
      -- with blank as null, list order by position (the import numbers from
      -- 1, the form from 0), glass by lower(btrim()), tags as a set.
      select coalesce(
        jsonb_agg(
          jsonb_build_array(
            i.normalized_name,
            nullif(btrim(ri.measure), ''),
            ri.amount_value,
            ri.amount_max_value,
            ri.amount_unit
          )
          order by ri.sort_order, i.normalized_name
        ),
        '[]'::jsonb
      )
      into stored_ingredients
      from public.recipe_ingredients ri
      join public.ingredients i on i.id = ri.ingredient_id
      where ri.recipe_id = p_recipe_id;

      select coalesce(
        jsonb_agg(
          jsonb_build_array(
            lower(btrim(regexp_replace(e ->> 'name', '\s+', ' ', 'g'))),
            nullif(btrim(e ->> 'measure'), ''),
            (e ->> 'amount_value')::numeric,
            (e ->> 'amount_max_value')::numeric,
            e ->> 'amount_unit'
          )
          order by ord
        ),
        '[]'::jsonb
      )
      into input_ingredients
      from jsonb_array_elements(p_ingredients) with ordinality as x(e, ord);

      select coalesce(array_agg(t.normalized_name order by t.normalized_name), '{}')
      into stored_tags
      from public.recipe_tags rtags
      join public.tags t on t.id = rtags.tag_id and t.kind = 'catalog'
      where rtags.recipe_id = p_recipe_id;

      -- A name that matches an existing taste tag is skipped by the tag loop
      -- below, so it is no catalog tag change either.
      select coalesce(array_agg(n order by n), '{}')
      into input_tags
      from (
        select distinct lower(btrim(regexp_replace(e ->> 'name', '\s+', ' ', 'g'))) as n
        from jsonb_array_elements(coalesce(p_tags, '[]'::jsonb)) as e
        where nullif(btrim(e ->> 'name'), '') is not null
      ) names
      where not exists (
        select 1 from public.tags t
        where t.normalized_name = names.n and t.kind <> 'catalog'
      );

      import_owned_changed :=
        btrim(stored.name) is distinct from btrim(p_name)
        or nullif(lower(btrim(stored.glass)), '') is distinct from nullif(lower(btrim(p_glass)), '')
        or stored.alcoholic_status is distinct from p_alcoholic_status
        or (
          stored.source_id ~ '^custom:'
          and btrim(stored.instructions) is distinct from btrim(p_instructions)
        )
        or stored_ingredients is distinct from input_ingredients
        or stored_tags is distinct from input_tags;
    else
      import_owned_changed := false;
    end if;

    update public.recipes
    set name = p_name,
        instructions = p_instructions,
        glass = p_glass,
        alcoholic_status = p_alcoholic_status,
        region = p_region,
        fame_score = case when p_set_fame_score then p_fame_score else fame_score end,
        -- Cleared here so moving regions never collides with a rank already
        -- held in the new region; recompute_popularity_ranks sets it again.
        popularity_rank = case when rank_changed then null else popularity_rank end,
        admin_locked_at = case
          when import_owned_changed then now()
          else admin_locked_at
        end,
        -- AC-5: any save of a row that is locked after this save acknowledges
        -- the latest upstream version.
        source_hash = case
          when admin_locked_at is not null or import_owned_changed then latest_source_hash
          else source_hash
        end,
        updated_at = now()
    where id = p_recipe_id
    returning id into recipe_row_id;
  end if;

  delete from public.recipe_ingredients where recipe_id = recipe_row_id;

  delete from public.recipe_tags rtags
  using public.tags t
  where rtags.recipe_id = recipe_row_id
    and t.id = rtags.tag_id
    and t.kind = 'catalog';

  for ingredient in select * from jsonb_array_elements(p_ingredients)
  loop
    if (ingredient ->> 'name') is null or btrim(ingredient ->> 'name') = '' then
      raise exception 'ingredient name is required';
    end if;

    insert into public.ingredients (name)
    values (ingredient ->> 'name')
    on conflict (normalized_name) do update
    set name = excluded.name
    returning id into ingredient_row_id;

    -- recipe_ingredients_amount_unit_check and _amount_pair_check reject an
    -- unknown unit or a half set pair, and _amount_max_check rejects a max
    -- that is not above the value, failing the whole save atomically.
    insert into public.recipe_ingredients (
      recipe_id, ingredient_id, measure, sort_order, amount_value, amount_max_value, amount_unit
    )
    values (
      recipe_row_id,
      ingredient_row_id,
      ingredient ->> 'measure',
      (ingredient -> 'sortOrder')::int,
      (ingredient ->> 'amount_value')::numeric,
      (ingredient ->> 'amount_max_value')::numeric,
      ingredient ->> 'amount_unit'
    )
    on conflict (recipe_id, ingredient_id) do nothing;
  end loop;

  for tag in select * from jsonb_array_elements(coalesce(p_tags, '[]'::jsonb))
  loop
    if (tag ->> 'name') is null or btrim(tag ->> 'name') = '' then
      continue;
    end if;

    insert into public.tags (name)
    values (tag ->> 'name')
    on conflict (normalized_name) do update
    set name = excluded.name
    returning id, kind into tag_row_id, tag_row_kind;

    -- Flavor profile is managed only through p_flavor_profile.
    if tag_row_kind <> 'catalog' then
      continue;
    end if;

    insert into public.recipe_tags (recipe_id, tag_id)
    values (recipe_row_id, tag_row_id)
    on conflict (recipe_id, tag_id) do nothing;
  end loop;

  if p_flavor_profile is not null then
    delete from public.recipe_tags rtags
    using public.tags t
    where rtags.recipe_id = recipe_row_id
      and t.id = rtags.tag_id
      and t.kind = 'taste';

    for flavor in select * from jsonb_array_elements(p_flavor_profile)
    loop
      -- Validated above: a string, or an object with a string name.
      if jsonb_typeof(flavor) = 'string' then
        flavor_name := flavor #>> '{}';
        flavor_axis := null;
      else
        flavor_name := flavor ->> 'name';
        flavor_axis := nullif(flavor ->> 'axis', '');
      end if;

      if btrim(flavor_name) = '' then
        continue;
      end if;

      -- A new flavor becomes a new taste tag with the picked axis. An
      -- existing taste tag keeps its stored spelling and its axis, even
      -- none. A catalog tag of the same name is promoted to taste (names are
      -- unique across kinds) and takes the pick, since a catalog tag never
      -- has an axis (spec 0081 AC-20).
      insert into public.tags as t (name, kind, taste_axis)
      values (btrim(flavor_name), 'taste', flavor_axis)
      on conflict (normalized_name) do update
      set kind = 'taste',
          taste_axis = case when t.kind = 'taste'
                            then t.taste_axis
                            else excluded.taste_axis end
      returning id into tag_row_id;

      insert into public.recipe_tags (recipe_id, tag_id)
      values (recipe_row_id, tag_row_id)
      on conflict (recipe_id, tag_id) do nothing;
    end loop;

    update public.recipes
    set flavor_profile_locked = true
    where id = recipe_row_id;
  end if;

  -- Spec 0054 AC-11, changed by spec 0090 AC-2: only when the caller asks.
  -- Every pick is an admin pick the classifier never overwrites. 'none' is
  -- stored as a null method with source admin (the word itself never is).
  if p_set_method then
    update public.recipes
    set method = case when btrim(p_method) = 'none' then null else btrim(p_method) end,
        method_source = 'admin'
    where id = recipe_row_id;
  end if;

  -- Spec 0094 AC-4: only when the caller asks. Stored deduplicated in the
  -- fixed order strainer, muddler, as an admin pick the classifier never
  -- overwrites.
  if p_set_extra_tools then
    update public.recipes
    set extra_tools = array(
          select t.tool
          from unnest(array['strainer', 'muddler']::text[]) with ordinality as t(tool, ord)
          where t.tool = any (p_extra_tools)
          order by t.ord
        ),
        extra_tools_source = 'admin'
    where id = recipe_row_id;
  end if;

  if rank_changed then
    perform public.recompute_popularity_ranks(array_remove(array[old_region, p_region], null));
  end if;

  return recipe_row_id;
end;
$$;

-- Internal: only other definer functions call it.
revoke all on function public._upsert_recipe_core(
  text, text, uuid, uuid, uuid, text, text, text, text, text, jsonb, jsonb, jsonb, boolean, text, boolean, smallint, boolean, text[]
) from public, anon, authenticated;

-- 2. admin_upsert_recipe -----------------------------------------------------
create function public.admin_upsert_recipe(
  p_recipe_id uuid,
  p_name text,
  p_instructions text,
  p_glass text,
  p_alcoholic_status text,
  p_region text,
  p_ingredients jsonb,
  p_tags jsonb,
  p_flavor_profile jsonb default null,
  p_set_method boolean default false,
  p_method text default null,
  p_set_fame_score boolean default false,
  p_fame_score smallint default null,
  p_set_extra_tools boolean default false,
  p_extra_tools text[] default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.user_preferences up
    where up.user_id = auth.uid()
      and up.is_admin
  ) then
    raise exception 'not authorized';
  end if;

  return public._upsert_recipe_core(
    'admin', null, null, null,
    p_recipe_id, p_name, p_instructions, p_glass, p_alcoholic_status, p_region,
    p_ingredients, p_tags, p_flavor_profile, p_set_method, p_method,
    p_set_fame_score, p_fame_score, p_set_extra_tools, p_extra_tools
  );
end;
$$;

revoke all on function public.admin_upsert_recipe(
  uuid, text, text, text, text, text, jsonb, jsonb, jsonb, boolean, text, boolean, smallint, boolean, text[]
) from public, anon;

grant execute on function public.admin_upsert_recipe(
  uuid, text, text, text, text, text, jsonb, jsonb, jsonb, boolean, text, boolean, smallint, boolean, text[]
) to authenticated;

-- 3. admin_approve_recipe_submission -----------------------------------------
create function public.admin_approve_recipe_submission(
  p_submission_id uuid,
  p_expected_updated_at timestamptz,
  p_recipe_id uuid,
  p_name text,
  p_instructions text,
  p_glass text,
  p_alcoholic_status text,
  p_region text,
  p_ingredients jsonb,
  p_tags jsonb,
  p_flavor_profile jsonb default null,
  p_set_method boolean default false,
  p_method text default null,
  p_set_fame_score boolean default false,
  p_fame_score smallint default null,
  p_bartender_tip text default null,
  p_image_url text default null,
  p_set_extra_tools boolean default false,
  p_extra_tools text[] default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  sub public.recipe_submissions%rowtype;
  v_tip text;
  v_prefix text;
  v_hash text;
  v_file_count int;
  new_recipe_id uuid;
begin
  if not public.is_current_user_admin() then
    raise exception using errcode = 'P0001', message = 'not_admin';
  end if;

  if p_recipe_id is null then
    raise exception using errcode = 'P0001', message = 'invalid_recipe_id';
  end if;

  select * into sub
  from public.recipe_submissions s
  where s.id = p_submission_id
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'not_found';
  end if;

  if sub.status <> 'pending' or sub.updated_at is distinct from p_expected_updated_at then
    raise exception using errcode = 'P0001', message = 'stale';
  end if;

  -- recipes_bartender_tip_check: trimmed, 1 to 240 characters.
  v_tip := nullif(btrim(coalesce(p_bartender_tip, ''), E' \t\r\n'), '');
  if v_tip is not null and char_length(v_tip) > 240 then
    raise exception using errcode = 'P0001', message = 'invalid_bartender_tip';
  end if;

  -- The kept photo: a hero in this recipe's own folder whose card exists.
  if p_image_url is not null then
    v_prefix := 'recipes/' || p_recipe_id::text || '/';
    v_hash := substring(
      p_image_url
      from '^https?://[^/]+/storage/v1/object/public/recipe-images/'
        || v_prefix
        || '([0-9a-f]{16})-hero\.webp$'
    );

    if v_hash is null then
      raise exception using errcode = 'P0001', message = 'invalid_image';
    end if;

    select count(*) into v_file_count
    from storage.objects o
    where o.bucket_id = 'recipe-images'
      and o.name in (v_prefix || v_hash || '-hero.webp', v_prefix || v_hash || '-card.webp');

    if v_file_count <> 2 then
      raise exception using errcode = 'P0001', message = 'invalid_image';
    end if;
  end if;

  new_recipe_id := public._upsert_recipe_core(
    'community', 'community-' || sub.id::text, sub.author_id, p_recipe_id,
    null, p_name, p_instructions, p_glass, p_alcoholic_status, p_region,
    p_ingredients, p_tags, p_flavor_profile, p_set_method, p_method,
    p_set_fame_score, p_fame_score, p_set_extra_tools, p_extra_tools
  );

  update public.recipes
  set bartender_tip = v_tip,
      image_url = coalesce(p_image_url, image_url),
      image_origin = case when p_image_url is not null then 'admin_upload' else image_origin end,
      image_source_url = case when p_image_url is not null then null else image_source_url end
  where id = new_recipe_id;

  update public.recipe_submissions s
  set status = 'approved',
      approved_recipe_id = new_recipe_id,
      reviewed_at = clock_timestamp()
  where s.id = sub.id;

  return new_recipe_id;
end;
$$;

revoke all on function public.admin_approve_recipe_submission(
  uuid, timestamptz, uuid, text, text, text, text, text, jsonb, jsonb, jsonb, boolean, text, boolean, smallint, text, text, boolean, text[]
) from public, anon;

grant execute on function public.admin_approve_recipe_submission(
  uuid, timestamptz, uuid, text, text, text, text, text, jsonb, jsonb, jsonb, boolean, text, boolean, smallint, text, text, boolean, text[]
) to authenticated;

commit;
