# Shared

## Overview

Non UI logic shared between `apps/web` and `apps/mobile`: the Supabase client, generated database types, and the pantry matching algorithm. Written once so both clients stay in sync.

## Key files

| File | Owns |
|---|---|
| `src/index.ts` | Public exports |
| `src/supabaseClient.ts` | Shared Supabase client setup |
| `src/pantryMatching.ts` | Pantry to recipe matching logic |
| `src/database.types.ts` | Generated Supabase types; regenerate after every migration |
| `src/tokens.ts` | Design token values, source of truth for web theme CSS and mobile theme |
| `src/recipeImages.ts` | Recipe image bucket constants, path and card URL helpers, upload and set calls (spec 0041); also the `@bartendingapp/shared/recipe-images` subpath |
| `src/<feature>.ts` (e.g. `shoppingList.ts`, `comments.ts`) | Per feature data access: functions take a `SupabaseClient<Database>` as their first argument |
| `src/offlineCache.ts` | Pure offline cache rules both apps use (spec 0114): persisted key paths, keep set, owner stamp restore filter, saved copy picking, prefetch batching, and the offline error and guard |
| `src/claudeModel.ts` | `CLAUDE_HAIKU_MODEL`, the one Claude model ID every module and script calls (`@bartendingapp/shared/claude-model`); `supabase/functions/_shared/claude-model.ts` is its Deno hand copy |
| `scripts/` | One off catalog and content jobs (classification, translation, Learn articles, quizzes) run with `tsx` |

## Commands

Consumed via the `@bartendingapp/shared` workspace package; no standalone dev server. Test with `pnpm test` (vitest, repo-wide). Typecheck with `pnpm --filter @bartendingapp/shared typecheck`. Content jobs run as package scripts, e.g. `pnpm --filter @bartendingapp/shared translate-catalog` (see `package.json` for the full list).

## Conventions

- Pure functions only: pantry matching and any future shared logic takes plain data in, returns plain data out, no side effects or Supabase calls buried inside.
- No UI code here; this package has no framework (React/RN) dependency.
- Exported types are the contract both apps build against; a breaking change here breaks both clients.
- Server only modules that call Anthropic or need the service role key (translation, classification, Learn article and quiz generation) stay out of the `src/index.ts` barrel and are exposed as subpath exports in `package.json` (e.g. `@bartendingapp/shared/catalog-translation`), so they never reach a client bundle.
- Guest sessions start only through `ensureAnonymousSession` (`src/supabaseClient.ts`), which shares one in flight sign in per client; a second direct `signInAnonymously()` call in app code mints an orphaned guest.
- Every Claude call takes its model from `CLAUDE_HAIKU_MODEL`; never write a model ID literal. Change it together with the Edge Function hand copy (a vitest check fails if they drift). Haiku 5.5 thinks by default, and the catalog and content calls send `thinking: { type: "disabled" }` to keep their token caps.
- A package script only reads `packages/shared/.env` when its command includes `tsx --env-file-if-exists=.env` (e.g. `classify-method-and-aliases`); most scripts lack the flag, so export the keys yourself or add the flag when a script needs Supabase or Anthropic keys.
- Scripts run with `tsx` load the `src/index.ts` barrel as CommonJS, which hides its `export *` names at runtime (typecheck and vitest still pass). A script importing runtime values imports them from a subpath export (e.g. `@bartendingapp/shared/recipe-images`); type only imports from the barrel are fine.

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
