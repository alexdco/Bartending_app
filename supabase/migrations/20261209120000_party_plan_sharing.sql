-- Spec 0089 (party plan sharing with a co host), build plan task 1
-- (AC-2, AC-6, AC-9, AC-10, AC-11).
--
-- 1. party_plans: share_token and shared_at, with the same checks and
--    unique partial index as collections (spec 0073).
-- 2. Grant narrowing: clients may write only the five header columns.
--    A column grant does not narrow a table grant, so insert and update
--    are revoked first. select and delete stay table wide (createPartyPlan's
--    insert ... select and the invoker fetch_shopping_list_items need select).
-- 3. party_plan_drinks_touch_plan: recreated as security definer, because
--    after the narrowing clients can no longer update updated_at, and the
--    trigger runs as the caller. Same fix as collection_recipes_touch_collection.
-- 4. set_party_plan_sharing mints, clears, or resets the token (signed in
--    owners only).
-- 5. party_plan_id_for_token (internal) and fetch_shared_party_plan, the
--    only read by token.
--
-- Applied by hand in the dashboard SQL editor. Rollback:
-- supabase/rollbacks/20261209120000_party_plan_sharing_down.sql.
-- Checks: supabase/tests/party_plan_sharing_check.sql.
-- Spec: docs/specs/0089-party-plan-sharing/index.md

begin;

-- 1. Share columns -----------------------------------------------------------------

alter table public.party_plans
  add column share_token text,
  add column shared_at timestamptz,
  add constraint party_plans_share_token_check
    check (share_token ~ '^[A-Za-z0-9_-]{22}$'),
  add constraint party_plans_share_pair_check
    check ((share_token is null) = (shared_at is null));

create unique index party_plans_share_token_key
  on public.party_plans (share_token)
  where share_token is not null;

-- 2. Grant narrowing (AC-10) ----------------------------------------------------------

revoke insert, update on public.party_plans from authenticated;
grant insert (name, party_date, guest_count, drinks_per_guest, unit)
  on public.party_plans to authenticated;
grant update (name, party_date, guest_count, drinks_per_guest, unit)
  on public.party_plans to authenticated;

-- 3. Touch trigger as definer ---------------------------------------------------------
--
-- Any drink change bumps the parent plan's updated_at, so the plans list
-- orders by the last edit (spec 0072 AC-2). security definer because clients
-- may no longer update updated_at. The trigger's own where clause is the
-- only scope: it touches the plan the drink row belongs to, which RLS on
-- party_plan_drinks already limits to the caller's plans. During a cascade
-- delete the parent is already gone and the update touches 0 rows.

create or replace function public.party_plan_drinks_touch_plan()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.party_plans
  set updated_at = now()
  where id = coalesce(new.plan_id, old.plan_id);
  return null;
end;
$$;

revoke all on function public.party_plan_drinks_touch_plan() from public, anon, authenticated;

-- 4. Sharing (AC-1, AC-10, AC-11) -------------------------------------------------------
--
-- Only a signed in (non guest) owner. A missing is_anonymous claim counts as
-- a guest. enable is idempotent; disable clears both columns; reset mints a
-- new token so the old link dies at once. Another user's plan is not_found.

create function public.set_party_plan_sharing(p_plan_id uuid, p_action text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_token text;
begin
  if v_uid is null or coalesce(auth.jwt() ->> 'is_anonymous', 'true') <> 'false' then
    raise exception 'sign_in_required' using errcode = 'P0001';
  end if;

  if p_action is null or p_action not in ('enable', 'disable', 'reset') then
    raise exception 'invalid_action' using errcode = 'P0001';
  end if;

  select p.share_token into v_token
  from public.party_plans p
  where p.id = p_plan_id and p.user_id = v_uid
  for update;

  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;

  if p_action = 'disable' then
    update public.party_plans
    set share_token = null, shared_at = null
    where id = p_plan_id;
    return null;
  end if;

  if p_action = 'enable' and v_token is not null then
    return v_token;
  end if;

  -- 128 random bits, base64url without padding: 22 characters.
  v_token := translate(rtrim(encode(extensions.gen_random_bytes(16), 'base64'), '='), '+/', '-_');

  update public.party_plans
  set share_token = v_token, shared_at = now()
  where id = p_plan_id;

  return v_token;
end;
$$;

revoke all on function public.set_party_plan_sharing(uuid, text) from public, anon;
grant execute on function public.set_party_plan_sharing(uuid, text) to authenticated;

-- 5. Shared read (AC-2, AC-6, AC-9, AC-11) ----------------------------------------------

-- Internal: the plan id for a well formed, live token, else null. Every
-- token path uses it, so a malformed token, a reset token, and a plan with
-- sharing off all behave the same (AC-6).
create function public.party_plan_id_for_token(p_token text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $function$
  select p.id
  from public.party_plans p
  where p_token ~ '^[A-Za-z0-9_-]{22}$'
    and p.share_token = p_token;
$function$;

revoke all on function public.party_plan_id_for_token(text) from public, anon, authenticated;

-- The header, the approved display name, the plan id (only to the owner),
-- every drink's settings in plan order, and the first available drink for
-- og:image. No user id, email, pantry, or shopping list data. security
-- definer skips RLS, so the drinks subquery's plan_id filter is the only
-- gate: it uses the same resolved plan row.
create function public.fetch_shared_party_plan(p_token text)
returns table (
  name text,
  party_date date,
  guest_count integer,
  drinks_per_guest integer,
  unit text,
  owner_display_name text,
  owned_plan_id uuid,
  cover_recipe_id uuid,
  cover_name text,
  cover_base_name text,
  drinks jsonb
)
language sql
stable
security definer
set search_path = ''
as $function$
  select
    p.name,
    p.party_date,
    p.guest_count,
    p.drinks_per_guest,
    p.unit,
    (select dn.display_name from public.get_display_names(array[p.user_id]) dn) as owner_display_name,
    case when p.user_id = (select auth.uid()) then p.id end as owned_plan_id,
    cover.id as cover_recipe_id,
    cover.name as cover_name,
    cover.name as cover_base_name,
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'recipe_id', d.recipe_id,
          'created_at', d.created_at,
          'servings_override', d.servings_override,
          'dilution_level', d.dilution_level,
          'custom_dilution_percent', d.custom_dilution_percent
        )
        order by d.created_at, d.recipe_id
      )
      from public.party_plan_drinks d
      where d.plan_id = p.id
    ), '[]'::jsonb) as drinks
  from public.party_plans p
  left join lateral (
    select r.id, r.name
    from public.party_plan_drinks d
    join public.recipes r on r.id = d.recipe_id
    where d.plan_id = p.id
      and r.deleted_at is null
    order by d.created_at, d.recipe_id
    limit 1
  ) cover on true
  where p.id = public.party_plan_id_for_token(p_token);
$function$;

revoke all on function public.fetch_shared_party_plan(text) from public;
grant execute on function public.fetch_shared_party_plan(text) to anon, authenticated;

notify pgrst, 'reload schema';

commit;
