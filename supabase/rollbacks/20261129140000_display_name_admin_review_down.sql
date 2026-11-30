-- Rollback for 20261129140000_display_name_admin_review.sql (spec 0068,
-- migration 2). Restores admin_review_count to comments only and drops the
-- Names review functions. Paste into the dashboard SQL editor.

create or replace function public.admin_review_count()
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_current_user_admin() then
    raise exception 'not_admin';
  end if;

  return (select count(*)::integer from public.admin_review_candidates());
end;
$$;

drop function if exists public.admin_reset_display_name(uuid, timestamptz);
drop function if exists public.admin_approve_display_name(uuid, timestamptz);
drop function if exists public.admin_display_name_review_queue(text, timestamptz, uuid, integer);
drop function if exists public.admin_display_name_review_candidates();
