-- Spec 0067, task 7 (last step): remove the batch check fixtures seeded by
-- private_comment_photo_storage_seed.sql. Run in the SQL editor only after the
-- phase 2 curl checks, which need the files to still exist. Then delete the
-- five files in the dashboard Storage UI (the orphan sweep catches any you miss).

-- The seed user's comments and photos cascade with it.
delete from auth.users where id = 'b7ba23e8-3efb-4cea-b8ed-f9609f0e4a2e';

-- The test account's fixture comments (their photos cascade).
delete from public.comments
where user_id = 'be1be5fb-699b-49f1-a746-19bccfe19860'
  and body like 'spec 0067 fixture:%';

-- Expect 0.
select count(*) as remaining_fixture_photos
from public.comment_photos
where storage_path in (
  'be1be5fb-699b-49f1-a746-19bccfe19860/d740a5de-4721-4c20-b7bd-47277d701ba5.jpg',
  'be1be5fb-699b-49f1-a746-19bccfe19860/eb098b40-4821-4eef-b063-b10d44a294ba.jpg',
  'b7ba23e8-3efb-4cea-b8ed-f9609f0e4a2e/38d975d8-87a9-4d57-8601-85709c62f679.jpg',
  'b7ba23e8-3efb-4cea-b8ed-f9609f0e4a2e/de896230-925b-4184-9c84-96968a1aeecd.jpg'
);
