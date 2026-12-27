-- Spec 0107 task 3 (migration B): the admin price tier edit.
--
-- admin_set_ingredient_price_tier(p_id, p_tier): sets or clears (null) one
-- ingredient's price tier from the web admin ingredient list. Checked against
-- user_preferences.is_admin inside (42501), the same flag the other admin
-- ingredient edits read. A staple, non alcoholic, or unknown id, or a tier
-- other than budget, mid, or premium, is refused with 22023. The alcoholic
-- split is public.is_alcoholic_category (spec 0066), so a null category counts.
--
-- Rollback: supabase/rollbacks/20261226150000_admin_ingredient_price_tier_down.sql
-- Spec: docs/specs/0107-starter-kit-budget-tier/index.md

begin;

create or replace function public.admin_set_ingredient_price_tier(
  p_id uuid,
  p_tier text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_is_staple boolean;
  v_category text;
begin
  if not exists (
    select 1 from public.user_preferences up
    where up.user_id = auth.uid()
      and up.is_admin
  ) then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  if p_tier is not null and p_tier not in ('budget', 'mid', 'premium') then
    raise exception 'unknown price_tier %', p_tier using errcode = '22023';
  end if;

  select i.is_staple, i.category into v_is_staple, v_category
  from public.ingredients i
  where i.id = p_id;
  if not found then
    raise exception 'ingredient not found: %', p_id using errcode = '22023';
  end if;
  if v_is_staple then
    raise exception 'ingredient % is a staple', p_id using errcode = '22023';
  end if;
  if not public.is_alcoholic_category(v_category) then
    raise exception 'ingredient % is not alcoholic', p_id using errcode = '22023';
  end if;

  update public.ingredients
  set price_tier = p_tier
  where id = p_id;
end;
$$;

comment on function public.admin_set_ingredient_price_tier(uuid, text) is
  'Spec 0107 AC-13: an admin sets or clears (null) a non staple alcoholic ingredient''s price tier.';

revoke all on function public.admin_set_ingredient_price_tier(uuid, text) from public, anon;
grant execute on function public.admin_set_ingredient_price_tier(uuid, text) to authenticated;

commit;
