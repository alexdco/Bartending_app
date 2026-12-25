-- Spec 0067, task 1: committed fixtures for the live createSignedUrls batch
-- check (packages/shared/scripts/check-comment-photo-sign-batch.ts). Run once
-- in the SQL editor after uploading the five files below through the
-- dashboard Storage UI. Remove with private_comment_photo_storage_teardown.sql,
-- only after the phase 2 curl checks (task 7).
--
-- Files to upload into the comment-photos bucket (any small JPEG):
--   be1be5fb-699b-49f1-a746-19bccfe19860/d740a5de-4721-4c20-b7bd-47277d701ba5.jpg  own approved
--   be1be5fb-699b-49f1-a746-19bccfe19860/eb098b40-4821-4eef-b063-b10d44a294ba.jpg  own flagged (AC-4a)
--   be1be5fb-699b-49f1-a746-19bccfe19860/dc1ed75c-faee-49be-949a-7c8f96b728be.jpg  own unattached (no row)
--   b7ba23e8-3efb-4cea-b8ed-f9609f0e4a2e/38d975d8-87a9-4d57-8601-85709c62f679.jpg  other approved
--   b7ba23e8-3efb-4cea-b8ed-f9609f0e4a2e/de896230-925b-4184-9c84-96968a1aeecd.jpg  other flagged
--
-- No row is ever pending, so the comment_photos_request_screening trigger
-- never fires and Haiku cannot change a status mid check.

do $$
declare
  v_test_user constant uuid := 'be1be5fb-699b-49f1-a746-19bccfe19860'; -- test@bartendingapp.dev
  v_seed_user constant uuid := 'b7ba23e8-3efb-4cea-b8ed-f9609f0e4a2e';
  v_recipe uuid;
  v_comment uuid;
begin
  select r.id into v_recipe from public.recipes r where r.deleted_at is null order by r.id limit 1;

  insert into auth.users (id, aud, role, email, created_at, is_anonymous)
  values (v_seed_user, 'authenticated', 'authenticated',
          'photo-sign-seed-' || v_seed_user || '@example.test', now() - interval '2 days', false);

  -- Own approved
  insert into public.comments (user_id, recipe_id, body, moderation_status)
  values (v_test_user, v_recipe, 'spec 0067 fixture: own approved', 'approved')
  returning id into v_comment;
  insert into public.comment_photos (comment_id, user_id, storage_path, position, width, height, moderation_status)
  values (v_comment, v_test_user, v_test_user || '/d740a5de-4721-4c20-b7bd-47277d701ba5.jpg', 0, 100, 100, 'approved');

  -- Own flagged
  insert into public.comments (user_id, recipe_id, body, moderation_status)
  values (v_test_user, v_recipe, 'spec 0067 fixture: own flagged', 'approved')
  returning id into v_comment;
  insert into public.comment_photos (comment_id, user_id, storage_path, position, width, height, moderation_status)
  values (v_comment, v_test_user, v_test_user || '/eb098b40-4821-4eef-b063-b10d44a294ba.jpg', 0, 100, 100, 'flagged');

  -- Other approved
  insert into public.comments (user_id, recipe_id, body, moderation_status)
  values (v_seed_user, v_recipe, 'spec 0067 fixture: other approved', 'approved')
  returning id into v_comment;
  insert into public.comment_photos (comment_id, user_id, storage_path, position, width, height, moderation_status)
  values (v_comment, v_seed_user, v_seed_user || '/38d975d8-87a9-4d57-8601-85709c62f679.jpg', 0, 100, 100, 'approved');

  -- Other flagged
  insert into public.comments (user_id, recipe_id, body, moderation_status)
  values (v_seed_user, v_recipe, 'spec 0067 fixture: other flagged', 'approved')
  returning id into v_comment;
  insert into public.comment_photos (comment_id, user_id, storage_path, position, width, height, moderation_status)
  values (v_comment, v_seed_user, v_seed_user || '/de896230-925b-4184-9c84-96968a1aeecd.jpg', 0, 100, 100, 'flagged');
end;
$$;

-- Expect 4 rows: two approved, two flagged.
select storage_path, moderation_status
from public.comment_photos
where storage_path like 'be1be5fb-699b-49f1-a746-19bccfe19860/%'
   or storage_path like 'b7ba23e8-3efb-4cea-b8ed-f9609f0e4a2e/%'
order by storage_path;
