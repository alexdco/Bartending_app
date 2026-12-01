// The daily AI budget every quota checked function shares, so the limits can
// never drift between them. Specs: docs/specs/0034-ai-quota-abuse-hardening/index.md,
// docs/specs/0074-snap-your-bottles/index.md (Build details, shared quota constants).
//
// Pure, with no jsr:/npm: imports, so vitest can import it as well as Deno.

/** Per day, per anonymous guest. */
export const ANON_DAILY_QUOTA = 5;
/** Per day, per signed in user, across drink ideas and shelf scans. */
export const LINKED_DAILY_QUOTA = 10;
/** Per day, per guest IP bucket. */
export const ANON_IP_DAILY_QUOTA = 20;
/** Per day, every AI call together. */
export const GLOBAL_DAILY_CAP = 2000;
/** Per day, the share of the global cap guests may use. */
export const ANON_GLOBAL_DAILY_CAP = 1600;

/** When today's counters reset: the next midnight UTC, as an ISO string. */
export function startOfNextUtcDay(now: Date = new Date()): string {
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1),
  ).toISOString();
}
