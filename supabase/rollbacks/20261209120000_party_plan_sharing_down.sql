-- Rollback for 20261209120000_party_plan_sharing.sql: drops the three
-- sharing functions, puts the touch trigger function back as invoker,
-- restores the table wide insert and update grants, and drops the index and
-- both share columns. Every live shared plan link then 404s (accepted).
-- Spec: docs/specs/0089-party-plan-sharing/index.md

begin;

drop function if exists public.fetch_shared_party_plan(text);
drop function if exists public.party_plan_id_for_token(text);
drop function if exists public.set_party_plan_sharing(uuid, text);

-- Grants first: the invoker trigger below needs update on updated_at.
grant insert, update on public.party_plans to authenticated;

create or replace function public.party_plan_drinks_touch_plan()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.party_plans
  set updated_at = now()
  where id = coalesce(new.plan_id, old.plan_id);
  return null;
end;
$$;

grant execute on function public.party_plan_drinks_touch_plan() to public;

drop index if exists public.party_plans_share_token_key;

alter table public.party_plans
  drop constraint if exists party_plans_share_pair_check,
  drop constraint if exists party_plans_share_token_check,
  drop column if exists shared_at,
  drop column if exists share_token;

notify pgrst, 'reload schema';

commit;
