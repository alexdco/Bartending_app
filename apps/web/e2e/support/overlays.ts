import { expect, type Page } from "@playwright/test";
import { AGE_CONFIRMED_KEY, AGE_GATE_VERSION } from "@bartendingapp/shared";
import { COOKIE_CONSENT_KEY } from "@/consent/consent-storage";
import { messagesFor } from "./messages";

// Shared by spec 0058's a11y scans and spec 0101's smoke tests. Init scripts
// run before any page script, so the age gate's inline head script and the
// consent banner read the dismissed state on first paint.

const CONSENT_VALUE = JSON.stringify({ accepted: true, acceptedAt: "2026-01-01T00:00:00.000Z" });

/** Dismisses only the consent banner, so it never covers the age gate buttons. */
export async function seedConsentDismissed(page: Page): Promise<void> {
  await page.addInitScript(([key, value]) => window.localStorage.setItem(key, value), [
    COOKIE_CONSENT_KEY,
    CONSENT_VALUE,
  ] as const);
}

/** Confirms the age gate only, so the consent banner shows (spec 0037 AC-15). */
export async function seedAgeConfirmed(page: Page): Promise<void> {
  await page.addInitScript(([key, value]) => window.localStorage.setItem(key, value), [
    AGE_CONFIRMED_KEY,
    AGE_GATE_VERSION,
  ] as const);
}

/** Dismisses the age gate (as a confirmed adult) and the consent banner. */
export async function seedOverlaysDismissed(page: Page): Promise<void> {
  await seedConsentDismissed(page);
  await seedAgeConfirmed(page);
}

/** Fails if the age gate or the consent banner shows after load (spec 0101 AC-9). */
export async function expectOverlaysHidden(page: Page): Promise<void> {
  const en = messagesFor("en");
  await expect(page.getByRole("dialog"), "age gate should be dismissed").toHaveCount(0);
  await expect(
    page.getByRole("button", { name: en.consent.accept, exact: true }),
    "consent banner should be dismissed",
  ).toHaveCount(0);
}
