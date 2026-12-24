-- Rollback for 20261219120000_more_syrup_kinds.sql (spec 0098 task 1).
--
-- Order matters, so the old rules never meet rows they would reject:
-- 1. Rich honey batches go back to standard (the old trigger rejects rich on
--    honey). This edits variant only, so the date rule is not tripped.
-- 2. Shrub rows lose their kind. Their batches stay stored but are ignored,
--    and come back if the kind is set again (spec 0082 AC-18).
-- 3. The five kind check and the old trigger body (copied from
--    20261204170000_homemade_syrup_tracker.sql) come back.
-- Roll back the seed (20261219130000) first if it was applied.

begin;

update public.homemade_batches b
set variant = 'standard'
from public.ingredients i
where i.id = b.ingredient_id
  and i.syrup_kind = 'honey'
  and b.variant = 'rich';

update public.ingredients set syrup_kind = null where syrup_kind = 'shrub';

alter table public.ingredients drop constraint ingredients_syrup_kind_check;

alter table public.ingredients add constraint ingredients_syrup_kind_check check (syrup_kind in ('simple', 'grenadine', 'honey', 'orgeat', 'flavored'));

comment on column public.ingredients.syrup_kind is
  'Homemade syrup kind for the freshness tracker; null means not trackable. Set by admin_set_ingredient_syrup_kind or the reviewed seed (spec 0082).';

create or replace function public.homemade_batches_validate()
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

commit;
