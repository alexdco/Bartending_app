// Hand copy of CLAUDE_HAIKU_MODEL in packages/shared/src/claudeModel.ts (scope
// feature 90): this Deno code can't import packages/shared, so change both in
// the same commit. claude-model.test.ts fails if they drift.
//
// Pure, with no jsr:/npm: imports, so vitest can import it as well as Deno.

/** Claude Haiku 5.5, the default model for every Edge Function's Claude call. */
export const CLAUDE_HAIKU_MODEL = "claude-haiku-5-5";
