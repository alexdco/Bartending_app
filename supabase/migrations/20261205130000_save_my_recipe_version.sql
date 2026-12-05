-- Spec 0083 (save my version of a recipe), build plan tasks 1 and 3
-- (AC-1 to AC-6, AC-8, AC-9, AC-10, AC-13, AC-19, AC-21).
--
-- 1. recipe_versions and recipe_version_ingredients: owner only snapshots.
--    Clients may read and delete their own rows; they can never insert or
--    update them. Every write goes through save_recipe_version (security
--    definer, checks auth.uid() itself) or acknowledge_recipe_version_original.
-- 2. recipe_is_visible: the recipes_select rule in one place, so the definer
--    functions (which RLS does not reach) apply the same predicate.
-- 3. recipe_content_fingerprint: md5 over the English instructions and the
--    recipe_ingredients lines (AC-8). Translations, image, tags never count.
-- 4. version_is_mocktail_safe: every line linked and passing the same per
--    ingredient test mocktail_safe_recipes uses (public.is_alcoholic_category,
--    already the one shared SQL rule since spec 0066, so the view is unchanged).
-- 5. Reads, all security invoker: fetch_recipe_versions (switcher),
--    fetch_recipe_version (one version, standalone view and editor),
--    fetch_my_recipe_versions (My versions list and Saved row).
--
-- The `submission` column of the three reads is null until the submission
-- link migration (build plan task 5) replaces those bodies with the same
-- signatures.
--
-- Applied by hand in the dashboard SQL editor. Rollback:
-- supabase/rollbacks/20261205130000_save_my_recipe_version_down.sql.
-- Spec: docs/specs/0083-save-my-recipe-version/index.md

begin;

-- 1. Tables -------------------------------------------------------------------------

create table public.recipe_versions (
  -- The client supplies id on create, so a retried create cannot make two rows.
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- Set at create; only ever changes to null (the hard delete's set null).
  recipe_id uuid references public.recipes (id) on delete set null,
  original_name text not null,
  original_fingerprint text,
  name text not null,
  instructions text not null,
  origin text not null,
  created_at timestamptz not null default now(),
  -- Set explicitly by save_recipe_version only: the AC-18 concurrency token.
  updated_at timestamptz not null default now(),
  -- AC-3 limits; they match spec 0064 AC-2 so every version fits the submit form.
  constraint recipe_versions_name_check
    check (name = btrim(name) and char_length(name) between 1 and 100),
  constraint recipe_versions_instructions_check
    check (instructions = btrim(instructions) and char_length(instructions) between 1 and 2000),
  constraint recipe_versions_origin_check
    check (origin in ('recipe_page', 'mocktail', 'substitution'))
);

comment on table public.recipe_versions is
  'A user''s private snapshot of a recipe (spec 0083). Owner only; written only by save_recipe_version.';

create index recipe_versions_user_recipe_idx
  on public.recipe_versions (user_id, recipe_id, created_at);
create index recipe_versions_user_updated_idx
  on public.recipe_versions (user_id, updated_at desc);
create index recipe_versions_recipe_id_idx on public.recipe_versions (recipe_id);

create table public.recipe_version_ingredients (
  version_id uuid not null references public.recipe_versions (id) on delete cascade,
  sort_order smallint not null,
  -- Null means a free text line.
  ingredient_id uuid references public.ingredients (id) on delete set null,
  name text not null,
  measure text,
  amount_value numeric,
  amount_max_value numeric,
  amount_unit text,
  primary key (version_id, sort_order),
  constraint recipe_version_ingredients_sort_order_check
    check (sort_order between 0 and 19),
  constraint recipe_version_ingredients_name_check
    check (name = btrim(name) and char_length(name) between 1 and 80),
  constraint recipe_version_ingredients_measure_check
    check (measure is null or (measure = btrim(measure) and char_length(measure) between 1 and 50)),
  constraint recipe_version_ingredients_amount_value_check
    check (amount_value is null or amount_value > 0),
  -- Same rules as recipe_ingredients (amount_pair, amount_max, amount_unit).
  constraint recipe_version_ingredients_amount_pair_check
    check ((amount_value is null) = (amount_unit is null)),
  constraint recipe_version_ingredients_amount_max_check
    check (
      amount_max_value is null
      or (amount_value is not null and amount_max_value > amount_value)
    ),
  constraint recipe_version_ingredients_amount_unit_check
    check (
      amount_unit is null
      or amount_unit in (
        'oz', 'ml', 'cl', 'tsp', 'tbsp', 'cup',
        'shot', 'jigger', 'dl', 'l', 'pint', 'qt', 'gal', 'part',
        'dash', 'splash', 'drop', 'each'
      )
    )
);

comment on table public.recipe_version_ingredients is
  'Lines of a recipe version (spec 0083), 1 to 20 with contiguous sort_order from 0. Ownership comes from the parent version.';

create index recipe_version_ingredients_ingredient_id_idx
  on public.recipe_version_ingredients (ingredient_id);

-- A version's original never changes after create, except to null when the
-- original is hard deleted (AC-21). The owner never changes either.
create function public.recipe_versions_keep_links()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.recipe_id is distinct from old.recipe_id and new.recipe_id is not null then
    raise exception using errcode = 'P0001', message = 'recipe_immutable';
  end if;
  if new.user_id is distinct from old.user_id then
    raise exception using errcode = 'P0001', message = 'owner_immutable';
  end if;
  return new;
end;
$$;

revoke all on function public.recipe_versions_keep_links() from public, anon, authenticated;

create trigger recipe_versions_keep_links
  before update on public.recipe_versions
  for each row
  execute function public.recipe_versions_keep_links();

-- RLS: select and delete only, owner only, no admin policy (AC-19).

alter table public.recipe_versions enable row level security;
alter table public.recipe_version_ingredients enable row level security;

create policy recipe_versions_select on public.recipe_versions
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy recipe_versions_delete on public.recipe_versions
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

create policy recipe_version_ingredients_select on public.recipe_version_ingredients
  for select
  to authenticated
  using (
    exists (
      select 1 from public.recipe_versions v
      where v.id = version_id and v.user_id = (select auth.uid())
    )
  );

create policy recipe_version_ingredients_delete on public.recipe_version_ingredients
  for delete
  to authenticated
  using (
    exists (
      select 1 from public.recipe_versions v
      where v.id = version_id and v.user_id = (select auth.uid())
    )
  );

-- New public tables grant everything to anon and authenticated by default:
-- revoke first, then grant only read and delete. No insert or update grant.
revoke all on public.recipe_versions, public.recipe_version_ingredients
  from public, anon, authenticated;
grant select, delete on public.recipe_versions, public.recipe_version_ingredients
  to authenticated;

-- 2. recipe_is_visible ----------------------------------------------------------------

-- The recipes_select predicate (deleted_at is null), written once so the
-- security definer functions below apply exactly what RLS applies to the
-- caller. Under security invoker callers RLS adds the same filter again.
create function public.recipe_is_visible(p_recipe_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.recipes r
    where r.id = p_recipe_id and r.deleted_at is null
  );
$$;

comment on function public.recipe_is_visible(uuid) is
  'The recipes_select rule (deleted_at is null) in one place, for security definer callers (spec 0083).';

revoke all on function public.recipe_is_visible(uuid) from public, anon;
grant execute on function public.recipe_is_visible(uuid) to authenticated;

-- 3. recipe_content_fingerprint -------------------------------------------------------

-- AC-8: the English instructions plus every line's sort order, ingredient,
-- and English measure. Null when the recipe is not readable.
create function public.recipe_content_fingerprint(p_recipe_id uuid)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when public.recipe_is_visible(p_recipe_id) then (
      select md5(
        jsonb_build_array(
          btrim(coalesce(r.instructions, '')),
          coalesce(
            (
              select jsonb_agg(
                jsonb_build_array(ri.sort_order, ri.ingredient_id, coalesce(ri.measure, ''))
                order by ri.sort_order
              )
              from public.recipe_ingredients ri
              where ri.recipe_id = r.id
            ),
            '[]'::jsonb
          )
        )::text
      )
      from public.recipes r
      where r.id = p_recipe_id
    )
  end;
$$;

revoke all on function public.recipe_content_fingerprint(uuid) from public, anon;
grant execute on function public.recipe_content_fingerprint(uuid) to authenticated;

-- 4. version_is_mocktail_safe ---------------------------------------------------------

-- AC-13: no free text line, and every linked ingredient is not alcoholic by
-- the same rule mocktail_safe_recipes uses.
create function public.version_is_mocktail_safe(p_version_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
      select 1 from public.recipe_version_ingredients l where l.version_id = p_version_id
    )
    and not exists (
      select 1
      from public.recipe_version_ingredients l
      left join public.ingredients i on i.id = l.ingredient_id
      where l.version_id = p_version_id
        and (l.ingredient_id is null or public.is_alcoholic_category(i.category))
    );
$$;

revoke all on function public.version_is_mocktail_safe(uuid) from public, anon;
grant execute on function public.version_is_mocktail_safe(uuid) to authenticated;

-- Lines as jsonb, in order, for the three reads. A linked line shows its
-- ingredient's name in p_locale (same resolution as fetch_recipe_detail);
-- a free text line shows its stored text and carries no ingredient data.
create function public.recipe_version_lines_json(p_version_id uuid, p_locale text)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'sort_order', l.sort_order,
        'ingredient_id', i.id,
        'name', case when i.id is null then l.name else coalesce(it.name, i.name) end,
        'stored_name', l.name,
        'measure', l.measure,
        'amount_value', l.amount_value,
        'amount_max_value', l.amount_max_value,
        'amount_unit', l.amount_unit,
        'category', i.category,
        'is_staple', coalesce(i.is_staple, false),
        'allergens', i.allergens,
        'abv', i.abv,
        'volume_role', i.volume_role
      )
      order by l.sort_order
    ),
    '[]'::jsonb
  )
  from public.recipe_version_ingredients l
  left join public.ingredients i on i.id = l.ingredient_id
  left join public.ingredient_translations it
    on it.ingredient_id = i.id and it.locale = public.resolve_locale(p_locale)
  where l.version_id = p_version_id;
$$;

revoke all on function public.recipe_version_lines_json(uuid, text) from public, anon;
grant execute on function public.recipe_version_lines_json(uuid, text) to authenticated;

-- 5. save_recipe_version ---------------------------------------------------------------

-- The only write path for versions and their lines (AC-21). Security definer,
-- so RLS does not apply here: every read filters by auth.uid() explicitly
-- and recipe visibility goes through recipe_is_visible.
--
-- p_lines: [{ ingredient_id: uuid | null, name, measure: text | null,
--             amount_value, amount_max_value, amount_unit }] in order.
-- Returns { id, updated_at }. Raises P0001 with one of: not_found,
-- invalid_name, invalid_instructions, invalid_lines, invalid_line (detail is
-- the 0 based line index), invalid_origin, recipe_not_found, recipe_cap,
-- total_cap, stale.
create function public.save_recipe_version(
  p_id uuid,
  p_recipe_id uuid,
  p_name text,
  p_instructions text,
  p_lines jsonb,
  p_origin text default 'recipe_page',
  p_expected_updated_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_instructions text := btrim(coalesce(p_instructions, ''));
  v_units constant text[] := array[
    'oz', 'ml', 'cl', 'tsp', 'tbsp', 'cup',
    'shot', 'jigger', 'dl', 'l', 'pint', 'qt', 'gal', 'part',
    'dash', 'splash', 'drop', 'each'
  ];
  v_line jsonb;
  v_index integer;
  v_ingredient_id uuid;
  v_line_name text;
  v_measure text;
  v_value numeric;
  v_max numeric;
  v_unit text;
  v_row public.recipe_versions%rowtype;
  v_fingerprint text;
  v_now timestamptz := now();
begin
  -- Step 0.
  if v_uid is null or p_id is null then
    raise exception using errcode = 'P0001', message = 'not_found';
  end if;

  -- Step 1: every field and line (AC-3, AC-21).
  if char_length(v_name) not between 1 and 100 then
    raise exception using errcode = 'P0001', message = 'invalid_name';
  end if;
  if char_length(v_instructions) not between 1 and 2000 then
    raise exception using errcode = 'P0001', message = 'invalid_instructions';
  end if;
  if p_lines is null
    or jsonb_typeof(p_lines) <> 'array'
    or jsonb_array_length(p_lines) not between 1 and 20 then
    raise exception using errcode = 'P0001', message = 'invalid_lines';
  end if;

  for v_line, v_index in
    select e.value, (e.ord - 1)::integer
    from jsonb_array_elements(p_lines) with ordinality as e (value, ord)
  loop
    begin
      if jsonb_typeof(v_line) <> 'object' then
        raise exception using errcode = 'P0001', message = 'invalid_line', detail = v_index::text;
      end if;
      v_ingredient_id := nullif(v_line ->> 'ingredient_id', '')::uuid;
      v_line_name := btrim(coalesce(v_line ->> 'name', ''));
      v_measure := nullif(btrim(coalesce(v_line ->> 'measure', '')), '');
      v_value := (v_line ->> 'amount_value')::numeric;
      v_max := (v_line ->> 'amount_max_value')::numeric;
      v_unit := nullif(v_line ->> 'amount_unit', '');
    exception
      when invalid_text_representation or numeric_value_out_of_range then
        raise exception using errcode = 'P0001', message = 'invalid_line', detail = v_index::text;
    end;

    if char_length(v_line_name) not between 1 and 80
      or (v_measure is not null and char_length(v_measure) > 50)
      or (v_value is not null and v_value <= 0)
      or ((v_value is null) <> (v_unit is null))
      or (v_unit is not null and not (v_unit = any (v_units)))
      or (v_max is not null and (v_value is null or v_max <= v_value))
      or (
        v_ingredient_id is not null
        and not exists (select 1 from public.ingredients i where i.id = v_ingredient_id)
      ) then
      raise exception using errcode = 'P0001', message = 'invalid_line', detail = v_index::text;
    end if;
  end loop;

  -- Step 2: one save at a time per user, so the caps hold under concurrency.
  perform pg_advisory_xact_lock(hashtextextended('recipe_versions:' || v_uid::text, 0));

  -- Step 3: look up without the owner filter; someone else's row is not_found.
  select * into v_row from public.recipe_versions rv where rv.id = p_id;

  if found and v_row.user_id <> v_uid then
    raise exception using errcode = 'P0001', message = 'not_found';
  end if;

  if not found then
    -- Step 4: create.
    if p_recipe_id is null or not public.recipe_is_visible(p_recipe_id) then
      raise exception using errcode = 'P0001', message = 'recipe_not_found';
    end if;
    if p_origin is null or p_origin not in ('recipe_page', 'mocktail', 'substitution') then
      raise exception using errcode = 'P0001', message = 'invalid_origin';
    end if;
    if (
      select count(*) from public.recipe_versions rv
      where rv.user_id = v_uid and rv.recipe_id = p_recipe_id
    ) >= 5 then
      raise exception using errcode = 'P0001', message = 'recipe_cap';
    end if;
    if (select count(*) from public.recipe_versions rv where rv.user_id = v_uid) >= 100 then
      raise exception using errcode = 'P0001', message = 'total_cap';
    end if;

    insert into public.recipe_versions (
      id, user_id, recipe_id, original_name, original_fingerprint,
      name, instructions, origin, created_at, updated_at
    )
    select
      p_id, v_uid, r.id, r.name, public.recipe_content_fingerprint(r.id),
      v_name, v_instructions, p_origin, v_now, v_now
    from public.recipes r
    where r.id = p_recipe_id
    returning * into v_row;
  elsif p_expected_updated_at is null then
    -- Step 5: a retried create. Return the stored row without writing.
    return jsonb_build_object('id', v_row.id, 'updated_at', v_row.updated_at);
  else
    -- Step 6: update, guarded by the loaded updated_at (AC-18).
    if v_row.updated_at is distinct from p_expected_updated_at then
      raise exception using errcode = 'P0001', message = 'stale';
    end if;
    v_fingerprint := public.recipe_content_fingerprint(v_row.recipe_id);

    update public.recipe_versions rv
    set
      name = v_name,
      instructions = v_instructions,
      updated_at = v_now,
      -- An unreadable original keeps the stored fingerprint (AC-8).
      original_fingerprint = coalesce(v_fingerprint, rv.original_fingerprint)
    where rv.id = v_row.id
    returning * into v_row;
  end if;

  -- Step 7: replace the lines, sort_order = array index.
  delete from public.recipe_version_ingredients l where l.version_id = v_row.id;

  insert into public.recipe_version_ingredients (
    version_id, sort_order, ingredient_id, name, measure,
    amount_value, amount_max_value, amount_unit
  )
  select
    v_row.id,
    (e.ord - 1)::smallint,
    nullif(e.value ->> 'ingredient_id', '')::uuid,
    btrim(e.value ->> 'name'),
    nullif(btrim(coalesce(e.value ->> 'measure', '')), ''),
    (e.value ->> 'amount_value')::numeric,
    (e.value ->> 'amount_max_value')::numeric,
    nullif(e.value ->> 'amount_unit', '')
  from jsonb_array_elements(p_lines) with ordinality as e (value, ord);

  -- Step 8.
  return jsonb_build_object('id', v_row.id, 'updated_at', v_row.updated_at);
end;
$$;

revoke all on function public.save_recipe_version(uuid, uuid, text, text, jsonb, text, timestamptz)
  from public, anon;
grant execute on function public.save_recipe_version(uuid, uuid, text, text, jsonb, text, timestamptz)
  to authenticated;

-- 6. acknowledge_recipe_version_original -------------------------------------------------

-- AC-8 Dismiss: store the current fingerprint when the original is readable.
-- Never touches updated_at, so an open editor never goes stale from it.
create function public.acknowledge_recipe_version_original(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_recipe_id uuid;
  v_fingerprint text;
begin
  select rv.recipe_id into v_recipe_id
  from public.recipe_versions rv
  where rv.id = p_id and rv.user_id = auth.uid();

  if not found then
    raise exception using errcode = 'P0001', message = 'not_found';
  end if;

  v_fingerprint := public.recipe_content_fingerprint(v_recipe_id);

  if v_fingerprint is not null then
    update public.recipe_versions rv
    set original_fingerprint = v_fingerprint
    where rv.id = p_id and rv.user_id = auth.uid();
  end if;

  return jsonb_build_object('original_fingerprint_set', v_fingerprint is not null);
end;
$$;

revoke all on function public.acknowledge_recipe_version_original(uuid) from public, anon;
grant execute on function public.acknowledge_recipe_version_original(uuid) to authenticated;

-- 7. Reads (security invoker) -------------------------------------------------------------

-- AC-6: the caller's versions of one visible recipe, oldest first. In
-- mocktails only mode only mocktail safe versions (AC-13).
create function public.fetch_recipe_versions(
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

revoke all on function public.fetch_recipe_versions(uuid, text, boolean) from public, anon;
grant execute on function public.fetch_recipe_versions(uuid, text, boolean) to authenticated;

-- AC-9, editor, submit prefill: one version plus what it needs of its
-- original. original_visible is false when the original is gone, hidden, or
-- (mocktails only mode) not mocktail safe; then the standalone view shows.
-- A version hidden by mocktails only mode returns no row (not_found).
create function public.fetch_recipe_version(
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

revoke all on function public.fetch_recipe_version(uuid, text, boolean) from public, anon;
grant execute on function public.fetch_recipe_version(uuid, text, boolean) to authenticated;

-- AC-10: every visible version of the caller, newest update first (at most
-- 100 exist). The client groups them by original.
create function public.fetch_my_recipe_versions(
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

revoke all on function public.fetch_my_recipe_versions(text, boolean) from public, anon;
grant execute on function public.fetch_my_recipe_versions(text, boolean) to authenticated;

notify pgrst, 'reload schema';

commit;
