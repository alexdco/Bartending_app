# 0091. Translated merge aliases in recipe search

**Date**: 2026-12-11
**Status**: In Progress

## Summary

When two catalog recipes are duplicates, we hide one and keep the other. Spec 0056 made the hidden recipe's old English name a search alias, so it still finds the kept recipe. This spec does the same for the hidden recipe's old translated names: searching, for example, "Vodca e Tônica" in Portuguese finds Vodka Tônica. Search reads the old names that are already stored through one small database helper, so there is no new table, no new column, and no change to the import job. Users see no new UI. Search just finds a few more old names.

## Requirements

**User stories**:
- As a Spanish or Portuguese user who remembers a drink by the name the app used to show, I want to type that old name and land on the drink we kept, so a cleanup doesn't make a drink seem to disappear.
- As a user in any locale whose drink gets merged later, I want the old name I knew in my language to keep working.

**Acceptance criteria**:
- **AC-1**: For a non English locale L, `search_recipes` returns the kept recipe in bucket 1 when the query matches the stored `recipe_translations.name` in locale L of any recipe whose `merged_into_recipe_id` is that kept recipe. "Matches" uses the same rule as the existing alias tier (`query <% name`, trigram word similarity), or, when the query is CJK (`cjk_query.active`), the folded substring rule `name_cjk_matches` uses. Live checks (default call: `sort_order` Popular, no status, mocktail, or gear filter): pt `Vodca e Tônica` returns Vodka Tônica and pt `Ponche de Hallowen` returns Ponche de Dia das Bruxas, each within the first 3 rows. Matching is accent sensitive, like the rest of search: `Vodca e Tonica` without the circumflex may miss, and that is out of scope (see Follow-up).
- **AC-2**: AC-1 holds for an `anon` caller and for an `authenticated` caller, even though the hidden recipe is soft deleted and hidden from them by `recipes_select`.
- **AC-3**: Only the searched locale's old translation is used. A pt query never matches an old `es` name through this tier. English merge aliases (spec 0056 AC-12) keep matching in every locale, exactly as today.
- **AC-4**: The kept recipe appears at most once per result. The alias tier still excludes ids the name, trigram, and CJK tiers already returned. A kept recipe with several matching old names (English alias and translated) takes its best rank. `ingredient_matches` still excludes alias tier ids.
- **AC-5**: Old translated names follow `merged_into_recipe_id`, with nothing stored. When a merge is removed from `catalogOverrides.json`, the next `import_catalog` run clears the pointer (its existing step 4), and the old translated name stops matching. There is nothing to clean up. A hidden recipe with no stored translation in locale L adds nothing in L (its English alias still works).
- **AC-6**: Nothing else changes. `search_recipes` keeps its 8 argument signature, output columns, grants, and every other tier, filter (`status_filter`, `mocktails_only`, `use_gear`), and sort order. Locale `en` results are identical to today. `import_catalog`, the translation job, `recipe_aliases`, and `search_bartender` are untouched.
- **AC-7**: The new helper returns only `(kept recipe id, old translated name)` pairs for merged recipes whose kept recipe is live (`deleted_at is null`), in the one locale it's asked for. It can't be used to read any other column, any soft deleted recipe that wasn't merged, or the old names of a kept recipe that is itself deleted. A null locale returns no rows.
- **AC-8**: Regression: each of the 9 stored old translations (5 merges × es/pt) returns its kept recipe within the first 3 rows when searched in its own locale as `anon`, with the default call from AC-1.

## Decision

**Chosen option**: Option 1: a narrow security definer helper, read live.

`search_recipes`'s alias tier matches over the English merge aliases plus `public.merge_alias_names(locale)`, a definer helper that returns the hidden recipes' stored translated names keyed to the kept recipe. It uses the trigram rule, plus the CJK substring rule for CJK queries.

**Implementation skills**: `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`)

## Feature design

**Data model sketch**: no schema change. One new function:

```sql
create function public.merge_alias_names(p_locale text)
returns table (recipe_id uuid, alias text)
language sql
stable
security definer
set search_path = ''
as $$
  select from_r.merged_into_recipe_id, ot.name
  from public.recipes from_r
  join public.recipe_translations ot
    on ot.recipe_id = from_r.id
   and ot.locale = p_locale
  where from_r.merged_into_recipe_id is not null
    and exists (
      select 1 from public.recipes k
      where k.id = from_r.merged_into_recipe_id
        and k.deleted_at is null
    )
$$;
revoke execute on function public.merge_alias_names(text) from public;
grant execute on function public.merge_alias_names(text) to anon, authenticated, service_role;
```

A null `p_locale` (what `resolve_locale` returns for English and for unsupported codes) matches no rows, so English gets nothing new from it. The hidden recipe needs no `deleted_at` filter. Only `import_catalog` writes `merged_into_recipe_id` (steps 3 to 4), so a row with it set exists only as a merge. The kept recipe must be live (the `exists` filter), so calling the helper directly over the API can't list old names of a deleted recipe. The alias tier also filters `r.deleted_at is null` as the caller. Its comment must say: definer, returns only these two columns, and do not widen it.

**`search_recipes` change** (body copied from the live definition in `20261204120000_taste_profile.sql`, same 8 argument signature, `create or replace`). Add one CTE before `alias_matches`, and rewrite `alias_matches` to read from it:

```sql
alias_candidates as (
  select ra.recipe_id, ra.alias
  from public.recipe_aliases ra
  where ra.source = 'merge'
  union all
  select m.recipe_id, m.alias
  from public.merge_alias_names((select locale from resolved_locale)) m
),
alias_matches as (
  select r.id,
         coalesce(rt.name, r.name) as name,
         r.image_url, r.alcoholic_status,
         1 as match_bucket,
         max(
           case
             -- CJK first, so CJK matches rank like name_cjk_matches.
             when (select active from cjk_query)
                  and strpos(public.search_fold(ac.alias), (select folded from cjk_query)) > 0
               then case when starts_with(public.search_fold(ac.alias), (select folded from cjk_query))
                         then 1.0 else 0.5 end
             else extensions.word_similarity(query, ac.alias)
           end
         )::real as rank,
         r.fame_score,
         r.name as base_name
  from alias_candidates ac
  join public.recipes r on r.id = ac.recipe_id
  left join public.recipe_translations rt
    on rt.recipe_id = r.id and rt.locale = (select locale from resolved_locale)
  where r.deleted_at is null
    and query <> ''
    and (
      query operator(extensions.<%) ac.alias
      or ((select active from cjk_query)
          and strpos(public.search_fold(ac.alias), (select folded from cjk_query)) > 0)
    )
    and r.id not in (select nm.id from name_matches nm)
    and r.id not in (select ntm.id from name_trgm_matches ntm)
    and r.id not in (select ncm.id from name_cjk_matches ncm)
    and (status_filter is null or r.alcoholic_status = status_filter)
  group by r.id, rt.name, r.name, r.image_url, r.alcoholic_status, r.fame_score
),
```

Everything after `combined` (sort, gear, mocktails) is unchanged, so the new matches pass through the same filters as every other tier.

**API surface**:

| Function | Kind | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `public.search_recipes` | RPC, unchanged contract | same 8 args | same 8 columns | anon, authenticated (invoker) | none new |
| `public.merge_alias_names` | new SQL helper, definer | `p_locale text` | `recipe_id uuid, alias text` | execute: anon, authenticated, service_role | none (unknown locale returns no rows) |

No app code changes. Web and mobile already call `search_recipes` with the user's locale through `packages/shared/src/recipes.ts`. `database.types.ts` gains the helper's entry when types are regenerated. No caller uses it directly.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| `merge_alias_names` | kept recipe id | `recipes.merged_into_recipe_id` of the hidden recipe (set by `import_catalog` steps 3 to 4 from `catalogOverrides.json`) |
| `merge_alias_names` | old translated name | `recipe_translations.name` of the hidden recipe, `locale = p_locale` (written before it was hidden, frozen since) |
| `search_recipes` alias tier | which locale to read | `resolve_locale(locale)` from the existing `resolved_locale` CTE (the caller's `locale` arg) |
| `search_recipes` alias tier | whether the query is CJK, and its folded form | existing `cjk_query` CTE (`has_cjk`, `search_fold`) |
| `search_recipes` alias tier | rank | trigram `word_similarity(query, alias)`, or 1.0 / 0.5 for a CJK prefix / substring match (same values as `name_cjk_matches`), best per kept recipe |
| `search_recipes` alias tier | displayed name, image, status | the kept recipe's row and its translation in the caller's locale (unchanged) |

**Key invariants**:
- `merge_alias_names` returns only the two columns above, and only for rows with `merged_into_recipe_id` set. It never takes a recipe id, and it never returns any other column.
- The alias tier still joins the kept recipe as the caller, so a kept recipe the caller can't see (soft deleted) never appears.
- One row per recipe across all tiers (the existing `not in` chain plus `group by`).
- Nothing is written. Old translated names are derived on every search.
- One hop only. The overrides validator (`packages/import-job/src/overrides.ts`) rejects a merge into a recipe that is itself hidden, so there are no chains (A to B to C) to resolve.
- The helper relies on its owner (`postgres`) skipping row level security on `recipes`, which holds as long as `recipes` does not have `FORCE ROW LEVEL SECURITY` on (same basis as `resolve_recipe_redirect`, `20261012120000_catalog_cleanup.sql`).

**Security model**: `merge_alias_names` is a definer function with `set search_path = ''`, fully qualified names, no dynamic SQL, and no user controlled identifiers. It reveals that a hidden recipe merged into a kept one, plus its old translated name. The English half of that is already public through `recipe_aliases`, and the kept recipe is public. No PII and no compliance scope. Execute is revoked from `public` and granted to `anon`, `authenticated`, and `service_role` only. `search_recipes` stays `security invoker`.

**Configuration required**: none.

**Critical test scenarios** (new `supabase/tests/translated_merge_aliases_check.sql`, house pattern: `begin`, a DO block that raises its PASS/FAIL report, then `rollback`. Seed everything as the owner first, then `set local role anon`, then run the searches, because the SQL editor's owner role skips row level security):
- Preconditions: `pg_class.relforcerowsecurity` is false for `public.recipes`, and after `set local role anon`, `select count(*) from public.recipes where id = <hidden id>` is 0. If either fails, report FAIL and stop, so the rest can't pass by accident. Verifies **AC-2**.
- Seed a live kept recipe with an es translation, plus a soft deleted recipe merged into it with es `Trago Antiguo Raro` and pt `Copo Velho Estranho` (deliberately unlike each other). As anon, es `trago antiguo raro` returns the kept recipe in bucket 1. Verifies **AC-1**, **AC-2**.
- As anon, pt `trago antiguo raro` does not return it, and `en` with the seeded English alias still does. Verifies **AC-3**.
- Give the hidden recipe a zh name, then search a CJK substring of it in `zh`. The kept recipe is returned. Verifies **AC-1** (CJK rule).
- A query matching the kept recipe's own translated name and an old translated name returns it once. Verifies **AC-4**.
- Clear `merged_into_recipe_id`, then search again: no match. Verifies **AC-5**.
- As `anon`, call `merge_alias_names('es')`: only `(recipe_id, alias)` rows of merged recipes. A soft deleted recipe that wasn't merged never appears. Soft delete the kept recipe, call again: its pair is gone. `merge_alias_names(null)` returns 0 rows. Verifies **AC-7**, and **AC-6** (English path unchanged).
- `verify.md` style snapshot for **AC-6**: before apply, on live, save the result of 5 `en` searches (`long island tea`, `margarita`, `vodka`, `cuba libra`, `punch`) with the default call. After apply, run them again: identical rows.
- `verify.md`: on the live project, the 9 stored old names (es/pt) as anon each return the kept recipe in the first 3 rows. Verifies **AC-8**.

## Build plan

This is a tracer bullet, and the whole thread is one migration, because the only layer this touches is the database (web and mobile already pass the locale).

1. Migration `<ts>_translated_merge_aliases.sql`: create `public.merge_alias_names(text)` with its revoke and grants, then `create or replace` `search_recipes` from the live body in `20261204120000_taste_profile.sql` with the `alias_candidates` CTE and the new `alias_matches`, then `notify pgrst, 'reload schema'`, all inside `begin; … commit;`. Add `supabase/rollbacks/<ts>_translated_merge_aliases_down.sql` (house convention): restore `search_recipes` from `20261204120000_taste_profile.sql`, then `drop function public.merge_alias_names(text)`. Before apply, save the AC-6 `en` snapshot. Per the project's memory, the engineer applies it in the Supabase SQL editor. Satisfies **AC-1**, **AC-3**, **AC-4**, **AC-5**, **AC-6**, **AC-7**.
2. `supabase/tests/translated_merge_aliases_check.sql` with the scenarios above, run as `anon`. Satisfies **AC-1** to **AC-7**.
3. Regenerate `packages/shared/src/database.types.ts` so the helper is typed. No other app code changes. Satisfies **AC-6**.
4. After apply, run the live verify checklist in `## Follow-up` (the 9 stored old names, each in its own locale, as anon: from the web app, or in the SQL editor after `set local role anon`). Satisfies **AC-2**, **AC-8**.

## Consequences

**Positive**:
- The 2 known misses are fixed, and every future merge carries all 8 of its old translated names with no extra work.
- No new stored data, no change to the import or translation jobs.

**Negative / tradeoffs**:
- A definer function now sits in the search path. A careless later edit to its body (adding columns, dropping the `merged_into_recipe_id` filter) would leak soft deleted recipe data. Its comment must say so.
- `search_recipes` gets one more CTE and a slightly wider rank expression. The cost is nothing at today's volume (10 candidate rows).
- English merge aliases now also go through the CJK branch. That has no effect in practice, because an English alias contains no CJK text.

**Neutral**:
- Old translated names freeze at the moment a recipe is hidden. If an admin later edits a hidden recipe's translation, search follows the edit. That is fine, and nothing does it today.
- Bartender search stays English only, by choice.

## Follow-up

- [ ] Enroll a scope feature: fuzzy (trigram) matching on translated recipe names in `name_trgm_matches`, so misspellings outside English find drinks. It needs a trigram index on `recipe_translations.name` and its own ranking review. Accent folding (`unaccent`, so `Tonica` finds `Tônica`) belongs there too.
- [ ] Verify after apply, as anon, each in its own locale, default call (Popular, no filters), kept recipe in the first 3 rows: es `Long Island Tea`, pt `Chá Long Island`, es `Vodka con Tónica`, pt `Vodca e Tônica`, es `Ponche Halloween`, pt `Ponche de Hallowen`, es `Cuba Libra`, es `Ponche de Plantador`, pt `Ponche de Plantador` (**AC-8**).
- [ ] Spec 0056's Follow-up "Consider translating merge aliases per locale" is settled by this spec. Tick it when this ships.
