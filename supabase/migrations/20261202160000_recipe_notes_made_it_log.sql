-- Spec 0079 (personal recipe notes and made it log), build plan task 1
-- (AC-1 to AC-6, AC-9 to AC-11).
--
-- 1. recipe_notes: one private note per user and recipe.
-- 2. made_it_entries: one row per make, with a trigger that bounds made_on
--    to UTC today plus 1 and allows at most 20 makes per user, recipe, and
--    day (advisory lock, so two racing logs never both pass).
-- 3. Column grants: clients never write user_id; it comes from auth.uid().
-- 4. Panel read: fetch_recipe_journal (security invoker, RLS scoped).
--
-- Owner only: no admin policy and no security definer read path. The only
-- definer function is the trigger, which counts the row owner's own rows.
--
-- Applied by hand in the dashboard SQL editor. Rollback:
-- supabase/rollbacks/20261202160000_recipe_notes_made_it_log_down.sql.
-- Checks: supabase/tests/recipe_journal_check.sql.
-- Spec: docs/specs/0079-recipe-notes-made-it-log/index.md

begin;

-- 1. recipe_notes ---------------------------------------------------------------

create table public.recipe_notes (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, recipe_id),
  -- 1000 matches NOTE_BODY_MAX in packages/shared/src/recipeJournal.ts.
  constraint recipe_notes_body_check
    check (body = btrim(body) and char_length(body) between 1 and 1000)
);

-- The recipe cascade.
create index recipe_notes_recipe_id_idx on public.recipe_notes (recipe_id);

alter table public.recipe_notes enable row level security;

create policy recipe_notes_select on public.recipe_notes
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy recipe_notes_insert on public.recipe_notes
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy recipe_notes_update on public.recipe_notes
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy recipe_notes_delete on public.recipe_notes
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

create trigger recipe_notes_set_updated_at
  before update on public.recipe_notes
  for each row
  execute function public.set_updated_at();

-- 2. made_it_entries --------------------------------------------------------------

create table public.made_it_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  made_on date not null,
  comment text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- 2000-01-01 matches MADE_ON_MIN in packages/shared/src/recipeJournal.ts.
  constraint made_it_entries_made_on_min_check
    check (made_on >= date '2000-01-01'),
  -- 140 matches COMMENT_MAX in packages/shared/src/recipeJournal.ts.
  constraint made_it_entries_comment_check
    check (comment is null or (comment = btrim(comment) and char_length(comment) between 1 and 140))
);

-- History paging, newest first.
create index made_it_entries_user_id_made_on_idx
  on public.made_it_entries (user_id, made_on desc, created_at desc);

-- The recipe page panel.
create index made_it_entries_user_id_recipe_id_made_on_idx
  on public.made_it_entries (user_id, recipe_id, made_on desc, created_at desc);

-- The recipe cascade.
create index made_it_entries_recipe_id_idx on public.made_it_entries (recipe_id);

alter table public.made_it_entries enable row level security;

create policy made_it_entries_select on public.made_it_entries
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy made_it_entries_insert on public.made_it_entries
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy made_it_entries_update on public.made_it_entries
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy made_it_entries_delete on public.made_it_entries
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

create trigger made_it_entries_set_updated_at
  before update on public.made_it_entries
  for each row
  execute function public.set_updated_at();

-- AC-11: made_on is at most UTC today plus 1 (UTC+14 is at most one
-- calendar day ahead, so every real local today passes; a check constraint
-- can't hold it because it depends on now()). At most 20 makes per user,
-- recipe, and made_on day: the advisory lock serializes concurrent writes
-- to the same day. A comment only edit skips the lock. security definer so
-- the count sees every row of that owner whatever the caller's RLS.
create function public.made_it_entries_enforce_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.made_on > (now() at time zone 'utc')::date + 1 then
    raise exception 'made_on_in_future' using errcode = 'P0001',
      detail = 'made_on can be at most one day after UTC today.';
  end if;

  if tg_op = 'INSERT'
     or new.made_on is distinct from old.made_on
     or new.recipe_id is distinct from old.recipe_id then
    perform pg_advisory_xact_lock(hashtext(
      'made_it:' || new.user_id::text || ':' || new.recipe_id::text || ':' || new.made_on::text
    ));

    if (
      select count(*)
      from public.made_it_entries e
      where e.user_id = new.user_id
        and e.recipe_id = new.recipe_id
        and e.made_on = new.made_on
        and e.id <> new.id
    ) >= 20 then
      raise exception 'made_it_limit' using errcode = 'P0001',
        detail = 'At most 20 makes of one drink per day.';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.made_it_entries_enforce_rules() from public, anon, authenticated;

create trigger made_it_entries_enforce_rules
  before insert or update on public.made_it_entries
  for each row
  execute function public.made_it_entries_enforce_rules();

-- 3. Grants ------------------------------------------------------------------------
--
-- New public tables grant everything to anon and authenticated by default,
-- and a column grant does not narrow a table grant, so revoke first.
-- user_id is never granted: it comes from its default and the policies pin
-- it. The client sends id (optimistic rows) and created_at (only the Undo
-- restore, which puts back the original value; it can only reorder the
-- caller's own rows).

revoke all on public.recipe_notes, public.made_it_entries from anon, authenticated;

grant select, delete on public.recipe_notes to authenticated;
grant insert (recipe_id, body) on public.recipe_notes to authenticated;
grant update (body) on public.recipe_notes to authenticated;

grant select, delete on public.made_it_entries to authenticated;
grant insert (id, recipe_id, made_on, comment, created_at) on public.made_it_entries to authenticated;
grant update (made_on, comment) on public.made_it_entries to authenticated;

-- 4. Panel read ---------------------------------------------------------------------

-- AC-1, AC-4: the caller's note, make count, last date, and latest 3
-- entries for one recipe. Joining recipes lets recipes_select hide a soft
-- deleted or invisible recipe (AC-9): then it returns a null note, zero, and
-- an empty list. Always exactly one row.
create function public.fetch_recipe_journal(p_recipe_id uuid)
returns table (
  note_body text,
  make_count integer,
  last_made_on date,
  latest jsonb
)
language sql
stable
security invoker
set search_path = ''
as $function$
  with visible_recipe as (
    select r.id from public.recipes r where r.id = p_recipe_id
  ),
  entries as (
    select e.id, e.made_on, e.comment, e.created_at
    from public.made_it_entries e
    join visible_recipe vr on vr.id = e.recipe_id
    where e.user_id = (select auth.uid())
  )
  select
    (
      select n.body
      from public.recipe_notes n
      join visible_recipe vr on vr.id = n.recipe_id
      where n.user_id = (select auth.uid())
    ) as note_body,
    (select count(*)::integer from entries) as make_count,
    (select max(en.made_on) from entries en) as last_made_on,
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', l.id,
            'made_on', l.made_on,
            'comment', l.comment,
            'created_at', l.created_at
          )
          order by l.made_on desc, l.created_at desc, l.id desc
        )
        from (
          select en.id, en.made_on, en.comment, en.created_at
          from entries en
          order by en.made_on desc, en.created_at desc, en.id desc
          limit 3
        ) l
      ),
      '[]'::jsonb
    ) as latest;
$function$;

revoke execute on function public.fetch_recipe_journal(uuid) from public;
grant execute on function public.fetch_recipe_journal(uuid) to anon, authenticated;

notify pgrst, 'reload schema';

commit;
