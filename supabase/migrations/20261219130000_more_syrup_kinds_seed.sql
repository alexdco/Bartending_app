-- More syrup kinds seed (spec 0098 build plan task 4, AC-5).
--
-- Tags exactly the five rows approved in
-- docs/specs/0098-more-syrup-kinds-learn-coverage/syrup-kind-proposals.json
-- (engineer approved as drafted, 2026-12-19), matched by normalized_name.
-- Both "yourCall" rows (Rosemary-Infused Maple Syrup, the sugared ginger juice
-- row) and everything in "excluded" stay untagged.
--
-- Fails whole if any approved name matches no row or more than one, so a
-- catalog change can never tag half the list. Never changes a row that
-- already has a syrup_kind, so an admin's earlier choice wins.
--
-- Applied by hand in the dashboard SQL editor, after
-- 20261219120000_more_syrup_kinds.sql (which adds 'shrub' to the check).
-- Rollback: supabase/rollbacks/20261219130000_more_syrup_kinds_seed_down.sql.
-- Spec: docs/specs/0098-more-syrup-kinds-learn-coverage/index.md

begin;

create temporary table approved_syrup_kinds (normalized_name text primary key, kind text not null)
  on commit drop;

insert into approved_syrup_kinds (normalized_name, kind) values
    ('rich honey syrup (2:1 honey-to-water ratio)', 'honey'),
    ('mixed berry shrub', 'shrub'),
    ('cinnamon syrup', 'flavored'),
    ('peach syrup', 'flavored'),
    ('turbinado or demerara syrup', 'simple');

do $check$
declare
  v_bad text;
begin
  select string_agg(format('%s (%s matches)', a.normalized_name, coalesce(m.n, 0)), ', ')
  into v_bad
  from approved_syrup_kinds a
  left join (
    select i.normalized_name, count(*) as n
    from public.ingredients i
    group by i.normalized_name
  ) m on m.normalized_name = a.normalized_name
  where coalesce(m.n, 0) <> 1;

  if v_bad is not null then
    raise exception 'syrup seed: approved names must match exactly one ingredient: %', v_bad;
  end if;
end;
$check$;

update public.ingredients i
set syrup_kind = a.kind
from approved_syrup_kinds a
where i.normalized_name = a.normalized_name
  and i.syrup_kind is null;

commit;
