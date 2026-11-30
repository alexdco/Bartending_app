-- Spec 0069 (admin Learn article management), build plan task 1
-- (AC-4, AC-5, AC-9, AC-11).
--
-- Lets the site admin read and write every learn_articles row from
-- /admin/articles, through the admin's own session (no service role key):
--
-- 1. Backfills published_at on any published row that lacks it, so the
--    Archive versus Delete rule can't treat a live article as never published.
-- 2. Checks every row against the new rules and raises if one fails, so
--    nothing applies halfway (one transaction).
-- 3. Adds the title length, title trimmed, and body length checks (AC-4).
-- 4. Adds learn_articles_updated_at_id_idx for the admin list's keyset paging.
-- 5. Replaces learn_articles_set_published_at so the trigger owns
--    published_at on insert and update: set once on the first publish, never
--    changed or cleared afterwards, whatever the client sends (AC-5).
-- 6. Adds the four admin RLS policies and the write grants (AC-9, AC-11).
--    Admins may delete only rows that were never published.
--
-- A deliberate manual fix to published_at (for example backdating) is still
-- possible from the SQL editor by disabling the trigger around it:
--   alter table public.learn_articles disable trigger learn_articles_set_published_at;
--   update public.learn_articles set published_at = '...' where id = '...';
--   alter table public.learn_articles enable trigger learn_articles_set_published_at;
--
-- Applied by hand in the dashboard SQL editor. Rollback:
-- supabase/rollbacks/20261129150000_admin_learn_articles_down.sql.
-- Checks: supabase/tests/admin_learn_articles_check.sql.
-- Spec: docs/specs/0069-admin-learn-articles/index.md

begin;

-- 1. Backfill -----------------------------------------------------------------
-- Runs before the trigger is replaced (the old trigger leaves an explicit
-- published_at alone on a row that is already published).

update public.learn_articles
set published_at = coalesce(updated_at, created_at)
where status = 'published'
  and published_at is null;

-- 2. Preflight ----------------------------------------------------------------

do $$
declare
  v_bad text;
begin
  select string_agg(id::text || ' (' || left(title, 40) || ')', ', ')
  into v_bad
  from public.learn_articles
  where char_length(title) not between 3 and 120
    or title <> btrim(title)
    or char_length(body_markdown) not between 1 and 20000;

  if v_bad is not null then
    raise exception 'learn_articles rows that break the new checks: %', v_bad;
  end if;
end;
$$;

-- 3. Checks (AC-4) --------------------------------------------------------------

alter table public.learn_articles
  add constraint learn_articles_title_length_check
  check (char_length(title) between 3 and 120);

alter table public.learn_articles
  add constraint learn_articles_title_trimmed_check
  check (title = btrim(title));

alter table public.learn_articles
  add constraint learn_articles_body_length_check
  check (char_length(body_markdown) between 1 and 20000);

-- 4. Index for the admin list --------------------------------------------------

create index learn_articles_updated_at_id_idx
  on public.learn_articles (updated_at desc, id desc);

-- 5. published_at is owned by the trigger (AC-5) --------------------------------

create or replace function public.learn_articles_set_published_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    -- Any value the client sent is ignored.
    if new.status = 'published' then
      new.published_at := now();
    else
      new.published_at := null;
    end if;
    return new;
  end if;

  -- UPDATE: once set, published_at never changes or clears.
  if old.published_at is not null then
    new.published_at := old.published_at;
  elsif new.status = 'published' then
    new.published_at := now();
  else
    new.published_at := null;
  end if;
  return new;
end;
$$;

drop trigger learn_articles_set_published_at on public.learn_articles;

create trigger learn_articles_set_published_at
  before insert or update on public.learn_articles
  for each row
  execute function public.learn_articles_set_published_at();

-- 6. Admin RLS and grants (AC-9, AC-11) -------------------------------------------
-- learn_articles_select (published rows, anon and authenticated) is unchanged.
-- Select policies combine with OR, so an admin sees every row and everyone
-- else still sees published rows only.

create policy learn_articles_admin_select on public.learn_articles
  for select
  to authenticated
  using ((select public.is_current_user_admin()));

create policy learn_articles_admin_insert on public.learn_articles
  for insert
  to authenticated
  with check ((select public.is_current_user_admin()));

create policy learn_articles_admin_update on public.learn_articles
  for update
  to authenticated
  using ((select public.is_current_user_admin()))
  with check ((select public.is_current_user_admin()));

-- A published article can never be hard deleted; archive it instead.
create policy learn_articles_admin_delete on public.learn_articles
  for delete
  to authenticated
  using ((select public.is_current_user_admin()) and published_at is null);

-- The policies are the gate; anon stays without write grants.
grant insert, update, delete on public.learn_articles to authenticated;

comment on table public.learn_articles is
  'Educational articles for the Learn section (spec 0025). Created, edited, and published by the admin at /admin/articles (spec 0069).';
comment on column public.learn_articles.published_at is
  'Set by the learn_articles_set_published_at trigger on the first move to published (insert or update); never changed or cleared afterwards (spec 0069).';

commit;
