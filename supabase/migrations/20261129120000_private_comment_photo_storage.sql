-- Spec 0067, phase 1 (migration A): gate signing of comment photo files on the
-- same visibility rule the comment_photos rows use. The bucket stays public in
-- this migration; phase 2 (a separate migration, run after the web deploy)
-- flips it private.
--
-- Run in the SQL editor on BartendingAppWeb.

-- The whole file read rule in one place (key invariant 2a: one select policy).
-- Three branches joined with OR:
--   1. the admin reads everything
--   2. the caller's own folder, unless a flagged row points at the path (own
--      pending photos, edit drafts, unattached uploads, and remove())
--   3. a visible, unflagged row (photo_own_visible passes authors for any
--      status, so the flagged check is repeated here, AC-4a)
-- With no session auth.uid() is null, so only branch 3 can pass.
create or replace function public.can_view_comment_photo_object(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select public.is_current_user_admin())
    or (
      (storage.foldername(p_name))[1] = (select auth.uid())::text
      and not exists (
        select 1
        from public.comment_photos cp
        where cp.storage_path = p_name
          and cp.moderation_status = 'flagged'
      )
    )
    or exists (
      select 1
      from public.comment_photos cp
      where cp.storage_path = p_name
        and cp.moderation_status <> 'flagged'
        and public.photo_own_visible(cp.id)
    );
$$;

revoke execute on function public.can_view_comment_photo_object(text) from public;
grant execute on function public.can_view_comment_photo_object(text) to anon, authenticated;

-- Replace the own folder or admin policy with the single select policy. Guests
-- carry an anonymous session (authenticated); anon is the no session fallback.
drop policy comment_photos_storage_select on storage.objects;

create policy comment_photos_storage_select on storage.objects
  for select
  to anon, authenticated
  using (
    bucket_id = 'comment-photos'
    and (select public.can_view_comment_photo_object(name))
  );
