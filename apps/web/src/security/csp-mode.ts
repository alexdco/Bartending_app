// The Content Security Policy mode (spec 0085). A code constant, not an env
// var, so the switch to enforce is one reviewed line in git history and can
// never drift between environments. Flip to "enforce" only after 7 clean days
// of report only in production (AC-13).

export type CspMode = "report-only" | "enforce";

export const CSP_MODE: CspMode = "report-only";
