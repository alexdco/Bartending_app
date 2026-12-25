-- Homemade syrup tracker (spec 0082 build plan tasks 1 and 7, AC-1 to AC-4,
-- AC-9 to AC-12, AC-18).
--
-- 1. ingredients gains syrup_kind: null means not trackable. The check list
--    is the twin of SYRUP_KINDS in packages/shared/src/homemadeSyrup.ts
--    (pinned by supabase/tests/homemade_syrup_check.sql and
--    homemadeSyrup.test.ts).
-- 2. homemade_batches: at most one batch per pantry row, owner only RLS,
--    cascading from pantry_items (so removing the item or deleting the
--    account removes the batch, AC-7, AC-11).
-- 3. homemade_batches_validate: the AC-10 rules a check constraint can't hold
--    (the ingredient's kind, rich only on simple, and the date bounds, which
--    need current_date). Errors are raised as errcode 23514 with the message
--    set to the key the shared write functions map (not_a_syrup,
--    invalid_variant, invalid_date).
-- 4. fetch_pantry_items gains syrup_kind, made_on, variant. A new return type
--    needs a drop and create; grants match the live ones (anon,
--    authenticated, service_role). Recreated from
--    20261119150000_mocktails_only_lists.sql (the newest definition). The
--    batch fields are null when the kind is null, so a cleared kind hides a
--    stored batch without deleting it (AC-18).
-- 5. Tags only Simple Syrup for the thin thread. The reviewed seed (task 6)
--    tags the rest.
-- 6. admin_set_ingredient_syrup_kind: the admin editor's write (AC-12).
--
-- No other pantry consumer changes: freshness never affects ownership (AC-9).
--
-- Applied by hand in the dashboard SQL editor. Rollback:
-- supabase/rollbacks/20261204170000_homemade_syrup_tracker_down.sql.
-- Checks: supabase/tests/homemade_syrup_check.sql.
-- Spec: docs/specs/0082-homemade-syrup-tracker/index.md

begin;

-- 1. ingredients.syrup_kind --------------------------------------------------

alter table public.ingredients
  add column syrup_kind text null
    constraint ingredients_syrup_kind_check
    check (syrup_kind in ('simple', 'grenadine', 'honey', 'orgeat', 'flavored'));

comment on column public.ingredients.syrup_kind is
  'Homemade syrup kind for the freshness tracker; null means not trackable. Set by admin_set_ingredient_syrup_kind or the reviewed seed (spec 0082).';

-- 2. homemade_batches --------------------------------------------------------

create table public.homemade_batches (
  user_id uuid not null,
  ingredient_id uuid not null,
  made_on date not null,
  variant text not null default 'standard'
    constraint homemade_batches_variant_check check (variant in ('standard', 'rich')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, ingredient_id),
  constraint homemade_batches_pantry_item_fkey
    foreign key (user_id, ingredient_id)
    references public.pantry_items (user_id, ingredient_id)
    on delete cascade
);

comment on table public.homemade_batches is
  'The day a user made a homemade syrup in their pantry. Owner only; state is derived on the client, never stored (spec 0082).';

create index homemade_batches_ingredient_id_idx on public.homemade_batches (ingredient_id);

create trigger homemade_batches_set_updated_at
  before update on public.homemade_batches
  for each row execute function public.set_updated_at();

-- 3. Validation trigger ------------------------------------------------------

create function public.homemade_batches_validate()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare
  v_kind text;
  -- The server's today is UTC, never the session time zone. One day of slack
  -- ahead covers time zones east of UTC; the strict local check is the
  -- client's (spec 0082 AC-10).
  v_today date := (now() at time zone 'utc')::date;
begin
  select i.syrup_kind into v_kind
  from public.ingredients i
  where i.id = new.ingredient_id;

  if v_kind is null then
    raise exception using errcode = '23514', message = 'not_a_syrup';
  end if;

  if new.variant = 'rich' and v_kind <> 'simple' then
    raise exception using errcode = '23514', message = 'invalid_variant';
  end if;

  -- A type only edit on an old batch never trips the date rule.
  if tg_op = 'INSERT' or new.made_on is distinct from old.made_on then
    if new.made_on > v_today + 1 or new.made_on < v_today - 366 then
      raise exception using errcode = '23514', message = 'invalid_date';
    end if;
  end if;

  return new;
end;
$function$;

revoke execute on function public.homemade_batches_validate() from public, anon, authenticated;

create trigger homemade_batches_validate
  before insert or update on public.homemade_batches
  for each row execute function public.homemade_batches_validate();

-- RLS: guests are anonymous users on the authenticated role, so they get the
-- full feature. No anon grants.
alter table public.homemade_batches enable row level security;

create policy homemade_batches_select on public.homemade_batches
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy homemade_batches_insert on public.homemade_batches
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy homemade_batches_update on public.homemade_batches
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy homemade_batches_delete on public.homemade_batches
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.homemade_batches from public, anon, authenticated;
grant select, insert, update, delete on public.homemade_batches to authenticated;
grant all on public.homemade_batches to service_role;

-- 4. fetch_pantry_items with the syrup fields --------------------------------

drop function public.fetch_pantry_items(text, boolean);

create function public.fetch_pantry_items(
  p_locale text default 'en'::text,
  p_mocktails_only boolean default false
)
returns table (ingredient_id uuid, name text, syrup_kind text, made_on date, variant text)
language sql
stable
set search_path = ''
as $function$
  with resolved_locale as (
    select public.resolve_locale(p_locale) as locale
  )
  select
    pi.ingredient_id,
    coalesce(it.name, i.name) as name,
    i.syrup_kind,
    -- Spec 0082 AC-18: a cleared kind hides the stored batch.
    case when i.syrup_kind is not null then hb.made_on end as made_on,
    case when i.syrup_kind is not null then hb.variant end as variant
  from public.pantry_items pi
  join public.ingredients i on i.id = pi.ingredient_id
  left join public.ingredient_translations it
    on it.ingredient_id = i.id
    and it.locale = (select locale from resolved_locale)
  left join public.homemade_batches hb
    on hb.user_id = pi.user_id
    and hb.ingredient_id = pi.ingredient_id
  where pi.user_id = auth.uid()
    -- Spec 0063 AC-7.
    and (not p_mocktails_only
         or pi.ingredient_id in (select v.id from public.mocktail_visible_ingredients v));
$function$;

revoke execute on function public.fetch_pantry_items(text, boolean) from public;
grant execute on function public.fetch_pantry_items(text, boolean)
  to anon, authenticated, service_role;

-- 5. Thin thread tag ---------------------------------------------------------

update public.ingredients
set syrup_kind = 'simple'
where normalized_name = 'simple syrup';

-- 6. admin_set_ingredient_syrup_kind (build plan task 7, AC-12) -------------
-- The admin edit, checked against user_preferences.is_admin inside (the same
-- pattern as admin_set_ingredient_strength). Null clears the kind (AC-18:
-- stored batches are kept and come back if it is set again). The kind list is
-- the column's check constraint, so an unknown kind is mapped from it rather
-- than listed a third time. Errors are raised as message keys the shared
-- setIngredientSyrupKind maps: not_admin, invalid_kind, not_found.

create function public.admin_set_ingredient_syrup_kind(p_ingredient_id uuid, p_kind text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if not exists (
    select 1 from public.user_preferences up
    where up.user_id = auth.uid()
      and up.is_admin
  ) then
    raise exception using errcode = '42501', message = 'not_admin';
  end if;

  begin
    update public.ingredients
    set syrup_kind = p_kind
    where id = p_ingredient_id;
  exception when check_violation then
    raise exception using errcode = '22023', message = 'invalid_kind';
  end;

  if not found then
    raise exception using errcode = 'P0002', message = 'not_found';
  end if;
end;
$function$;

revoke execute on function public.admin_set_ingredient_syrup_kind(uuid, text) from public, anon;
grant execute on function public.admin_set_ingredient_syrup_kind(uuid, text) to authenticated;

commit;
