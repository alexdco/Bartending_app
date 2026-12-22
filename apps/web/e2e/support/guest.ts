import { expect, type Page } from "@playwright/test";

const GUEST_TIMEOUT_MS = 30_000;

// @supabase/ssr keeps the session in `sb-<ref>-auth-token` cookies, possibly
// split into `.0` / `.1` chunks.
const isAuthCookie = (name: string): boolean =>
  name.startsWith("sb-") && name.includes("auth-token");

/**
 * Waits for the app's own `ensureAnonymousSession` to mint a guest, failing
 * with a clear message instead of a bare locator timeout (spec 0101 AC-7).
 */
export async function waitForGuest(page: Page): Promise<void> {
  await expect
    .poll(
      async () => (await page.context().cookies()).some((cookie) => isAuthCookie(cookie.name)),
      {
        message: "anonymous session not created (check that anonymous sign ins are on)",
        timeout: GUEST_TIMEOUT_MS,
      },
    )
    .toBe(true);
}
