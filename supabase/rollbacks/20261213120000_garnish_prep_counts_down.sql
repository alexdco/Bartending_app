-- Rollback for 20261213120000_garnish_prep_counts.sql (spec 0092).
--
-- Garnish lines go back to unparsed (the measure text stays), garnish counts
-- leave shopping list rows (the row stays, with no count), then the old
-- constraints and function bodies return. Revert the shared code with it, or
-- the next reparse and the next send write garnish units again.

begin;

update public.recipe_ingredients
set amount_value = null, amount_max_value = null, amount_unit = null
where amount_unit in ('slice', 'wedge', 'twist', 'sprig', 'wheel');

update public.recipe_version_ingredients
set amount_value = null, amount_max_value = null, amount_unit = null
where amount_unit in ('slice', 'wedge', 'twist', 'sprig', 'wheel');

update public.shopping_list_items
set count = null, count_unit = null
where count_unit in ('slice', 'wedge', 'twist', 'sprig', 'wheel');

-- 1. Unit check constraints -----------------------------------------------------

alter table public.recipe_ingredients
  drop constraint if exists recipe_ingredients_amount_unit_check;

alter table public.recipe_ingredients
  add constraint recipe_ingredients_amount_unit_check
  check (
    amount_unit is null
    or amount_unit in (
      'oz', 'ml', 'cl', 'tsp', 'tbsp', 'cup',
      'shot', 'jigger', 'dl', 'l', 'pint', 'qt', 'gal', 'part',
      'dash', 'splash', 'drop', 'each'
    )
  );

alter table public.recipe_version_ingredients
  drop constraint if exists recipe_version_ingredients_amount_unit_check;

alter table public.recipe_version_ingredients
  add constraint recipe_version_ingredients_amount_unit_check
  check (
    amount_unit is null
    or amount_unit in (
      'oz', 'ml', 'cl', 'tsp', 'tbsp', 'cup',
      'shot', 'jigger', 'dl', 'l', 'pint', 'qt', 'gal', 'part',
      'dash', 'splash', 'drop', 'each'
    )
  );

alter table public.shopping_list_items
  drop constraint if exists shopping_list_items_count_unit_check;

alter table public.shopping_list_items
  add constraint shopping_list_items_count_unit_check
  check (count_unit in (
    'dash', 'splash', 'drop', 'each'
  ));

-- 2. send_party_list: the count_unit guard as before ------------------

--
-- AC-10: all or nothing. Validation raises 22023 before any write; the
-- upsert replaces every quantity column and the plan link from the input,
-- so sending an "as needed" line clears an old quantity, and the same input
-- sent twice leaves the same rows. security invoker: RLS still guards every
-- row it reads or writes.

create or replace function public.send_party_list(p_plan_id uuid, p_items jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_len integer;
  v_written integer;
begin
  if v_uid is null then
    raise exception 'no active session' using errcode = '28000';
  end if;

  if not exists (
    select 1 from public.party_plans p where p.id = p_plan_id and p.user_id = v_uid
  ) then
    raise exception 'party plan not found' using errcode = 'P0002';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'items must be an array' using errcode = '22023';
  end if;

  v_len := jsonb_array_length(p_items);
  if v_len < 1 or v_len > 100 then
    raise exception 'items must hold 1 to 100 lines' using errcode = '22023';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_items) e where jsonb_typeof(e) <> 'object'
  ) then
    raise exception 'every line must be an object' using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_items) as i(ingredient_id uuid)
    where i.ingredient_id is null
  ) then
    raise exception 'every line needs an ingredient_id' using errcode = '22023';
  end if;

  if (
    select count(distinct i.ingredient_id)
    from jsonb_to_recordset(p_items) as i(ingredient_id uuid)
  ) <> v_len then
    raise exception 'an ingredient_id repeats' using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_items) as i(
      amount_ml numeric, amount_unit text, bottle_ml integer, count numeric, count_unit text
    )
    where (i.amount_ml is null) <> (i.amount_unit is null)
      or (i.count is null) <> (i.count_unit is null)
      or (i.bottle_ml is not null and i.amount_ml is null)
      or i.amount_ml <= 0
      or i.count <= 0
      or i.bottle_ml <= 0
      or i.amount_unit not in ('oz', 'ml', 'cl', 'l')
      or i.count_unit not in (
        'dash', 'splash', 'drop', 'each'
      )
  ) then
    raise exception 'invalid quantity on a line' using errcode = '22023';
  end if;

  insert into public.shopping_list_items
    (user_id, ingredient_id, amount_ml, amount_unit, bottle_ml, count, count_unit, party_plan_id)
  select v_uid, i.ingredient_id, i.amount_ml, i.amount_unit, i.bottle_ml, i.count, i.count_unit, p_plan_id
  from jsonb_to_recordset(p_items) as i(
    ingredient_id uuid, amount_ml numeric, amount_unit text, bottle_ml integer, count numeric, count_unit text
  )
  on conflict (user_id, ingredient_id) do update set
    amount_ml = excluded.amount_ml,
    amount_unit = excluded.amount_unit,
    bottle_ml = excluded.bottle_ml,
    count = excluded.count,
    count_unit = excluded.count_unit,
    party_plan_id = excluded.party_plan_id;

  get diagnostics v_written = row_count;
  return v_written;
end;
$$;

revoke all on function public.send_party_list(uuid, jsonb) from public, anon;
grant execute on function public.send_party_list(uuid, jsonb) to authenticated;

-- 3. save_recipe_version: v_units as before ----------------------------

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
create or replace function public.save_recipe_version(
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

commit;
