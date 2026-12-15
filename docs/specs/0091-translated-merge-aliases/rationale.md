# 0091. Translated merge aliases: rationale

_Decision record for [index.md](index.md)._

## Context

Spec 0056 (feature 59) added `recipe_aliases` rows with `source = 'merge'`. `import_catalog` writes one per merge in `catalogOverrides.json`, holding the hidden recipe's stored English name on the kept recipe. `search_recipes` matches them in its `alias_matches` tier (bucket 1, trigram rule). Its Consequences noted the gap this spec closes: merge aliases are English only. Scope feature 138 sets the bar: searching a merged recipe's old translated name in any locale finds the surviving recipe.

State of the live project (`ctuzjhhpnkkhooneporu`) on 2026-12-11: there are 5 merges, and all 5 hidden recipes are soft deleted (`deleted_at` set, `merged_into_recipe_id` pointing at the kept recipe). Each hidden recipe still has `recipe_translations` rows from before it was hidden, but only in `es` and `pt`. The translation job (`packages/shared/src/catalogTranslation.ts`) reads only live recipes, so it never wrote the other 6 locales and never will. Every recipe that is live today has all 8 locales, though, so a future merge of a live recipe will bring its full set of old translated names.

All 9 stored old translations were run through `search_recipes` in their own locale. 7 already find the kept recipe through ordinary name search, because the old and new translated names share words. 2 miss: pt "Vodca e Tônica" and pt "Ponche de Hallowen". Translated names only get full text matching (`name_matches`) and, for CJK, substring matching (`name_cjk_matches`). The trigram tier (`name_trgm_matches`, fuzzy matching on shared three letter chunks) looks at the English name only. So a variant spelling in a non English locale finds nothing.

There is one hard constraint. `search_recipes` is `security invoker` (it runs with the caller's rights), and the `recipes_select` policy only lets `anon` and `authenticated` see rows with `deleted_at is null`. Every hidden duplicate is soft deleted, so a query running as a user can't read a hidden recipe or its `merged_into_recipe_id`. `recipe_translations` and `recipe_aliases` are readable by everyone (`using (true)`), but neither one says which kept recipe a hidden recipe merged into. (The 9 test searches above ran as the database owner, which skips row level security.)

## Options considered

### Option 1: Narrow security definer helper, read live

A new `public.merge_alias_names(p_locale text)` function, `security definer` (it runs with its owner's rights, so it can read soft deleted rows), returns `(recipe_id, alias)`: the kept recipe id and the hidden recipe's stored translated name in that locale. `search_recipes` combines it with the English merge aliases in one candidate list, and the alias tier matches over that list.

**Pros**:
- No new data. The pointer and the translations already exist, so there's nothing to backfill and nothing that can drift.
- `import_catalog`, the riskiest function in the schema, is untouched.
- A merge added or removed takes effect at the next import automatically, because the pointer is already kept in step with the overrides file.

**Cons**:
- Adds one definer function. It needs a tight body and tight grants, because it skips row level security.
- A second database function to read when you debug search.

### Option 2: Copy old translations into recipe_aliases

Add a `locale` column to `recipe_aliases`. `import_catalog` step 5b writes one merge alias per stored translation of each hidden recipe, and the alias tier filters by locale.

**Pros**:
- Search reads only tables that are already public. No definer function.
- Every alias lives in one table, which an admin view could list.

**Cons**:
- Grows `import_catalog`, which has no automated test, and changes `recipe_aliases_merge_unique`.
- A stored copy only refreshes on an import run.
- A column and an index change for 10 rows today.

### Option 3: Switch search_recipes to security definer

Keep the direct join and make the whole search function run with its owner's rights.

**Pros**:
- Smallest diff.

**Cons**:
- Every tier then skips row level security. Soft deleted recipes stay out only because each tier filters `deleted_at` by hand, so one missed filter in a later edit leaks hidden recipes into search.
- The gear tier reads `user_gear` through `auth.uid()` and relies on row level security. Under definer rights, that read becomes a hand written trust boundary too.

### Option 4: Machine translate each old English name into every locale

The import job asks Claude to translate each merged recipe's old name into all 8 locales and stores the results as aliases.

**Pros**:
- Covers every locale, even for the 5 merges that only have es/pt.

**Cons**:
- Makes up "old names" that users in those locales never saw, so it adds noise and doesn't help recall.
- An AI call and a cost on every import, for a feature that touches 5 recipes.

## Rationale

The data this needs already exists and is already correct. `merged_into_recipe_id` follows the overrides file (import step 4), and the hidden recipes' translations stay frozen because the translation job skips deleted rows. The only thing in the way is row level security on soft deleted recipes. A helper that reads exactly the pair it needs, and nothing else, removes that obstacle with the smallest trusted surface. Option 2 would copy correct data into a second place, inside the one function spec 0056 already called the schema's riskiest. Option 3 would trade one narrow trust boundary for a whole function's worth of them.

Locales without a stored old name (fr, ru, hi, ja, ko, zh for today's 5 merges) get no new name, on purpose. Users there never saw a translated old name, and the English alias already matches in every locale. Inventing names (Option 4) adds noise without helping anyone remember. The CJK rule is still in scope, because any future merge of a recipe that is live today brings ja/ko/zh names, and trigram matching doesn't work on CJK text, which is why `name_cjk_matches` exists.

The wider gap the two misses reveal, no trigram match on translated names in general, is a ranking change for every non English search. It is enrolled as its own scope feature, not folded in here.
