-- Rollback for 20261129150000_admin_learn_articles.sql (spec 0069, task 1).
-- Removes the admin policies and write grants, the new checks and index, and
-- restores the update only published_at trigger. The published_at backfill
-- is kept (it only filled values that were missing). Paste into the dashboard
-- SQL editor.

begin;

drop policy if exists learn_articles_admin_delete on public.learn_articles;
drop policy if exists learn_articles_admin_update on public.learn_articles;
drop policy if exists learn_articles_admin_insert on public.learn_articles;
drop policy if exists learn_articles_admin_select on public.learn_articles;

revoke insert, update, delete on public.learn_articles from authenticated;

drop trigger if exists learn_articles_set_published_at on public.learn_articles;

create or replace function public.learn_articles_set_published_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'published' and old.status is distinct from 'published' and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end;
$$;

create trigger learn_articles_set_published_at
  before update on public.learn_articles
  for each row
  execute function public.learn_articles_set_published_at();

drop index if exists public.learn_articles_updated_at_id_idx;

alter table public.learn_articles drop constraint if exists learn_articles_body_length_check;
alter table public.learn_articles drop constraint if exists learn_articles_title_trimmed_check;
alter table public.learn_articles drop constraint if exists learn_articles_title_length_check;

comment on table public.learn_articles is
  'Educational articles for the Learn section (spec 0025). Drafted via Haiku, reviewed/published by hand in Studio.';
comment on column public.learn_articles.published_at is
  'Set automatically the first time status transitions to published; see learn_articles_set_published_at trigger.';

commit;
