-- Spec 0072 (party planner), build plan task 1
-- (AC-1, AC-2, AC-5, AC-6, AC-10, AC-11, AC-15, AC-16).
--
-- 1. party_plans: one row per saved plan, owner scoped like pantry_items,
--    with range checks, a 50 plans per user limit trigger, and updated_at.
-- 2. party_plan_drinks: 1 to 5 drinks per plan, keyed (plan_id, recipe_id),
--    with servings override and dilution checks, a 5 drinks limit trigger,
--    and a trigger that bumps the parent plan's updated_at.
-- 3. shopping_list_items: nullable quantity columns (amount_ml, amount_unit,
--    bottle_ml, count, count_unit) and party_plan_id, a first UPDATE policy,
--    and plan ownership checks on INSERT and UPDATE. Existing rows get nulls
--    and behave exactly as today.
-- 4. send_party_list: writes the ticked merged lines in one atomic upsert
--    that replaces (never sums) the quantity of a row already on the list.
-- 5. fetch_shopping_list_items: dropped and created again with the new
--    columns plus the plan name (a new return shape needs a drop). The body
--    is the live one from 20261119150000_mocktails_only_lists.sql (checked
--    2026-11-30) with only the new columns and the plan join added. Grants
--    match the live ones.
--
-- Limits take a lock before counting, so two concurrent inserts cannot both
-- pass: the plan limit takes a per user advisory lock, the drink limit locks
-- the parent plan row.
--
-- Applied by hand in the dashboard SQL editor. Rollback:
-- supabase/rollbacks/20261130130000_party_planner_down.sql.
-- Checks: supabase/tests/party_planner_check.sql.
-- Spec: docs/specs/0072-party-planner/index.md

begin;

-- 1. party_plans ---------------------------------------------------------------

create table public.party_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  party_date date,
  guest_count integer not null default 10,
  drinks_per_guest integer not null default 2,
  unit text not null default 'oz',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint party_plans_name_length_check
    check (char_length(btrim(name)) between 1 and 80),
  constraint party_plans_guest_count_check check (guest_count between 1 and 200),
  constraint party_plans_drinks_per_guest_check check (drinks_per_guest between 1 and 10),
  constraint party_plans_unit_check check (unit in ('oz', 'ml', 'cl', 'l'))
);

-- The plans list reads one user's plans, most recently updated first (AC-2).
create index party_plans_user_id_updated_at_idx
  on public.party_plans (user_id, updated_at desc);

alter table public.party_plans enable row level security;

create policy party_plans_select on public.party_plans
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy party_plans_insert on public.party_plans
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy party_plans_update on public.party_plans
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy party_plans_delete on public.party_plans
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.party_plans from anon;
grant select, insert, update, delete on public.party_plans to authenticated;

create trigger party_plans_set_updated_at
  before update on public.party_plans
  for each row
  execute function public.set_updated_at();

-- AC-16: at most 50 plans per user. The advisory lock serializes concurrent
-- inserts for one user, so the count cannot race.
create function public.party_plans_enforce_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('party_plans:' || new.user_id::text));
  if (select count(*) from public.party_plans p where p.user_id = new.user_id) >= 50 then
    raise exception 'party_plan_limit' using errcode = 'P0001',
      detail = 'A user can have at most 50 party plans.';
  end if;
  return new;
end;
$$;

create trigger party_plans_enforce_limit
  before insert on public.party_plans
  for each row
  execute function public.party_plans_enforce_limit();

-- 2. party_plan_drinks -----------------------------------------------------------

create table public.party_plan_drinks (
  plan_id uuid not null references public.party_plans (id) on delete cascade,
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  servings_override integer,
  dilution_level text,
  custom_dilution_percent numeric,
  created_at timestamptz not null default now(),
  primary key (plan_id, recipe_id),
  constraint party_plan_drinks_servings_override_check
    check (servings_override between 1 and 500),
  constraint party_plan_drinks_dilution_level_check
    check (dilution_level in ('none', '15', '20', '25', 'custom')),
  constraint party_plan_drinks_custom_dilution_range_check
    check (custom_dilution_percent between 0 and 50),
  -- custom_dilution_percent is set exactly when the level is custom.
  constraint party_plan_drinks_custom_dilution_pair_check
    check ((dilution_level is not distinct from 'custom') = (custom_dilution_percent is not null))
);

create index party_plan_drinks_recipe_id_idx on public.party_plan_drinks (recipe_id);

alter table public.party_plan_drinks enable row level security;

create policy party_plan_drinks_select on public.party_plan_drinks
  for select
  to authenticated
  using (exists (
    select 1 from public.party_plans p
    where p.id = plan_id and p.user_id = (select auth.uid())
  ));

create policy party_plan_drinks_insert on public.party_plan_drinks
  for insert
  to authenticated
  with check (exists (
    select 1 from public.party_plans p
    where p.id = plan_id and p.user_id = (select auth.uid())
  ));

create policy party_plan_drinks_update on public.party_plan_drinks
  for update
  to authenticated
  using (exists (
    select 1 from public.party_plans p
    where p.id = plan_id and p.user_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.party_plans p
    where p.id = plan_id and p.user_id = (select auth.uid())
  ));

create policy party_plan_drinks_delete on public.party_plan_drinks
  for delete
  to authenticated
  using (exists (
    select 1 from public.party_plans p
    where p.id = plan_id and p.user_id = (select auth.uid())
  ));

revoke all on public.party_plan_drinks from anon;
grant select, insert, update, delete on public.party_plan_drinks to authenticated;

-- AC-16: at most 5 drinks per plan. Locking the parent plan row serializes
-- concurrent inserts into one plan. A recipe already in the plan passes, so
-- the insert's "on conflict do nothing" stays a no op on a full plan (AC-3).
create function public.party_plan_drinks_enforce_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform 1 from public.party_plans p where p.id = new.plan_id for update;

  if exists (
    select 1 from public.party_plan_drinks d
    where d.plan_id = new.plan_id and d.recipe_id = new.recipe_id
  ) then
    return new;
  end if;

  if (select count(*) from public.party_plan_drinks d where d.plan_id = new.plan_id) >= 5 then
    raise exception 'party_plan_drink_limit' using errcode = 'P0001',
      detail = 'A party plan can hold at most 5 drinks.';
  end if;
  return new;
end;
$$;

create trigger party_plan_drinks_enforce_limit
  before insert on public.party_plan_drinks
  for each row
  execute function public.party_plan_drinks_enforce_limit();

-- Any drink change bumps the parent plan's updated_at, so the plans list
-- orders by the last edit (AC-2). During a cascade delete the parent is
-- already gone and the update touches 0 rows, silently.
create function public.party_plan_drinks_touch_plan()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.party_plans
  set updated_at = now()
  where id = coalesce(new.plan_id, old.plan_id);
  return null;
end;
$$;

create trigger party_plan_drinks_touch_plan
  after insert or update or delete on public.party_plan_drinks
  for each row
  execute function public.party_plan_drinks_touch_plan();

-- 3. shopping_list_items quantities ----------------------------------------------

alter table public.shopping_list_items
  add column amount_ml numeric,
  add column amount_unit text,
  add column bottle_ml integer,
  add column count numeric,
  add column count_unit text,
  add column party_plan_id uuid references public.party_plans (id) on delete set null,
  add constraint shopping_list_items_amount_ml_check check (amount_ml > 0),
  add constraint shopping_list_items_amount_unit_check
    check (amount_unit in ('oz', 'ml', 'cl', 'l')),
  add constraint shopping_list_items_amount_pair_check
    check ((amount_ml is null) = (amount_unit is null)),
  add constraint shopping_list_items_bottle_ml_check
    check (bottle_ml is null or (bottle_ml > 0 and amount_ml is not null)),
  add constraint shopping_list_items_count_check check (count > 0),
  add constraint shopping_list_items_count_unit_check
    check (count_unit in ('dash', 'splash', 'drop', 'each')),
  add constraint shopping_list_items_count_pair_check
    check ((count is null) = (count_unit is null));

create index shopping_list_items_party_plan_id_idx
  on public.shopping_list_items (party_plan_id);

-- AC-15: a row's plan link must be null or a plan its own user owns. A
-- foreign key only proves the plan exists.
drop policy shopping_list_items_insert on public.shopping_list_items;

create policy shopping_list_items_insert on public.shopping_list_items
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and (party_plan_id is null or exists (
      select 1 from public.party_plans p
      where p.id = party_plan_id and p.user_id = (select auth.uid())
    ))
  );

-- The first UPDATE policy on this table: send_party_list replaces an
-- existing row's quantity and plan link (AC-10).
create policy shopping_list_items_update on public.shopping_list_items
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and (party_plan_id is null or exists (
      select 1 from public.party_plans p
      where p.id = party_plan_id and p.user_id = (select auth.uid())
    ))
  );

-- 4. send_party_list --------------------------------------------------------------
--
-- AC-10: all or nothing. Validation raises 22023 before any write; the
-- upsert replaces every quantity column and the plan link from the input,
-- so sending an "as needed" line clears an old quantity, and the same input
-- sent twice leaves the same rows. security invoker: RLS still guards every
-- row it reads or writes.

create function public.send_party_list(p_plan_id uuid, p_items jsonb)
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
      or i.count_unit not in ('dash', 'splash', 'drop', 'each')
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

-- 5. fetch_shopping_list_items ----------------------------------------------------

drop function public.fetch_shopping_list_items(text, boolean);

create function public.fetch_shopping_list_items(
  p_locale text default 'en'::text,
  p_mocktails_only boolean default false
)
returns table (
  ingredient_id uuid,
  name text,
  amount_ml numeric,
  amount_unit text,
  bottle_ml integer,
  count numeric,
  count_unit text,
  party_plan_id uuid,
  party_plan_name text
)
language sql
stable
set search_path = ''
as $function$
  with resolved_locale as (
    select public.resolve_locale(p_locale) as locale
  )
  select
    sli.ingredient_id,
    coalesce(it.name, i.name) as name,
    sli.amount_ml,
    sli.amount_unit,
    sli.bottle_ml,
    sli.count,
    sli.count_unit,
    sli.party_plan_id,
    pp.name as party_plan_name
  from public.shopping_list_items sli
  join public.ingredients i on i.id = sli.ingredient_id
  left join public.ingredient_translations it
    on it.ingredient_id = i.id
    and it.locale = (select locale from resolved_locale)
  left join public.party_plans pp on pp.id = sli.party_plan_id
  where sli.user_id = (select auth.uid())
    -- Spec 0063 AC-7.
    and (not p_mocktails_only
         or sli.ingredient_id in (select v.id from public.mocktail_visible_ingredients v))
  order by sli.created_at, sli.ingredient_id;
$function$;

revoke execute on function public.fetch_shopping_list_items(text, boolean) from public;
grant execute on function public.fetch_shopping_list_items(text, boolean)
  to anon, authenticated, service_role;

notify pgrst, 'reload schema';

commit;
