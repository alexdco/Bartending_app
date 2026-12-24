// The one Claude model every script and shared module calls (scope feature
// 90). Change it here, and change the hand copy in
// supabase/functions/_shared/claude-model.ts in the same commit: Deno Edge
// Functions can't import packages/shared, and a vitest check fails if the two
// drift apart.
//
// Pure, no imports, so it is safe in the barrel and in tsx scripts alike.

/** Claude Haiku 5.5, the model for every catalog, content, and screening call. */
export const CLAUDE_HAIKU_MODEL = "claude-haiku-5-5";
