-- Spec 0110 slice 2: the owner's controls for their creator page.
-- Spec: docs/specs/0110-community-creator-pages/index.md
--
-- get_my_creator_page: the signed in owner's own public_id, hidden switch,
--   and status (AC-7). Zero rows for anonymous sessions and people with no
--   creator_pages row.
-- set_creator_page_hidden: the only write to creator_pages.hidden (AC-5,
--   AC-19). Raises anonymous_not_allowed or no_creator_page.

begin;

create function public.get_my_creator_page()
returns table (
  public_id text,
  hidden boolean,
  status text
)
language sql
stable
security definer
set search_path = ''
as $$
  select cp.public_id, cp.hidden, public.creator_page_status(cp.user_id) as status
  from public.creator_pages cp
  where cp.user_id = (select auth.uid())
    and not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
$$;

create function public.set_creator_page_hidden(p_hidden boolean)
returns table (hidden boolean)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_hidden boolean;
begin
  if v_uid is null or coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) then
    raise exception using errcode = 'P0001', message = 'anonymous_not_allowed';
  end if;

  if p_hidden is null then
    raise exception using errcode = 'P0001', message = 'invalid_input';
  end if;

  update public.creator_pages cp
  set hidden = p_hidden, updated_at = now()
  where cp.user_id = v_uid
  returning cp.hidden into v_hidden;

  if not found then
    raise exception using errcode = 'P0001', message = 'no_creator_page';
  end if;

  return query select v_hidden;
end;
$$;

revoke all on function public.get_my_creator_page() from public, anon;
grant execute on function public.get_my_creator_page() to authenticated;
revoke all on function public.set_creator_page_hidden(boolean) from public, anon;
grant execute on function public.set_creator_page_hidden(boolean) to authenticated;

commit;
