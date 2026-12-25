-- More syrup kinds (spec 0098 build plan task 1, AC-1, AC-2, AC-4).
--
-- 1. ingredients_syrup_kind_check gains 'shrub'. The list is the twin of
--    SYRUP_KINDS in packages/shared/src/homemadeSyrup.ts, in the same order
--    (pinned by supabase/tests/homemade_syrup_check.sql and
--    homemadeSyrup.test.ts, which reads this file). Keep the check on one
--    line: the TS twin test parses it.
-- 2. homemade_batches_validate: rich is now allowed on simple and honey (the
--    kinds whose SYRUP_KINDS entry has a rich key). Everything else is the
--    same as 20261204170000_homemade_syrup_tracker.sql, including the
--    search_path and the date rule. create or replace keeps the trigger and
--    the revoke.
--
-- homemade_batches.variant's check already allows ('standard', 'rich'), and
-- admin_set_ingredient_syrup_kind maps its invalid_kind from the column check,
-- so neither needs a change. Matching is untouched (AC-13).
--
-- Applied by hand in the dashboard SQL editor. Rollback:
-- supabase/rollbacks/20261219120000_more_syrup_kinds_down.sql.
-- Checks: supabase/tests/homemade_syrup_check.sql.
-- Spec: docs/specs/0098-more-syrup-kinds-learn-coverage/index.md

begin;

-- 1. ingredients.syrup_kind --------------------------------------------------

alter table public.ingredients drop constraint ingredients_syrup_kind_check;

alter table public.ingredients add constraint ingredients_syrup_kind_check check (syrup_kind in ('simple', 'grenadine', 'honey', 'orgeat', 'flavored', 'shrub'));

comment on column public.ingredients.syrup_kind is
  'Homemade syrup kind for the freshness tracker; null means not trackable. Set by admin_set_ingredient_syrup_kind or a reviewed seed (specs 0082, 0098).';

-- 2. Validation trigger ------------------------------------------------------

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

  -- The rich kinds: the SYRUP_KINDS entries with a rich key (spec 0098 AC-4).
  if new.variant = 'rich' and v_kind not in ('simple', 'honey') then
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
