-- Spec 0110 slice 3: the sitemap list of live creator pages (AC-14).
-- Spec: docs/specs/0110-community-creator-pages/index.md
--
-- Every page whose status is live (blocks don't apply to a guest), with the
-- newest counted recipe's created_at as last_modified. Returns only the
-- public_id, never a user id or anything about a page that isn't live.

begin;

create function public.list_live_creator_pages()
returns table (
  public_id text,
  last_modified timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select cp.public_id, latest.created_at as last_modified
  from public.creator_pages cp
  cross join lateral (
    select max(r.created_at) as created_at
    from public.recipes r
    where r.source = 'community'
      and r.submitted_by = cp.user_id
      and r.deleted_at is null
  ) as latest
  where public.creator_page_status(cp.user_id) = 'live'
  order by latest.created_at desc, cp.public_id
  limit 50000;
$$;

revoke all on function public.list_live_creator_pages() from public;
grant execute on function public.list_live_creator_pages() to anon, authenticated;

commit;
