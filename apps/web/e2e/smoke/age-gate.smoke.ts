import { localizedPath } from "@bartendingapp/shared";
import { messagesFor } from "../support/messages";
import { seedConsentDismissed } from "../support/overlays";
import { expect, FRESH_GUEST, gotoOk, reloadOk, test } from "../support/smoke-test";

// Spec 0101 AC-5, AC-6. Fresh guests with nothing seeded but the consent
// answer, so the banner never covers the gate buttons.
test.use(FRESH_GUEST);

const m = messagesFor("en");
const home = localizedPath("en", "/");

test.beforeEach(async ({ page }) => {
  await seedConsentDismissed(page);
  await gotoOk(page, home);
  await expect(page.getByRole("dialog", { name: m.ageGate.title, exact: true })).toBeVisible();
});

test("age gate yes", async ({ page }) => {
  await page.getByRole("button", { name: m.ageGate.yes, exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await reloadOk(page);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("age gate no, then mocktails only", async ({ page }) => {
  // The notice shares its text with the adult toggle, so it is found by its
  // data attribute, never by text alone.
  const notice = page
    .locator('[data-mocktails="notice"]')
    .filter({ hasText: m.mocktails.badge, visible: true })
    .first();

  await page.getByRole("button", { name: m.ageGate.no, exact: true }).click();
  await expect(
    page.getByRole("dialog", { name: m.ageGate.blockedTitle, exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: m.ageGate.mocktailsButton, exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(notice).toBeVisible();

  await reloadOk(page);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(notice).toBeVisible();
});
