import { localizedPath } from "@bartendingapp/shared";
import {
  SMOKE_PANTRY_INGREDIENT,
  SMOKE_RECIPE,
  SMOKE_SEARCH_QUERY,
  smokeRecipePath,
} from "../support/fixtures";
import { messagesFor, type SmokeLocale } from "../support/messages";
import { expectOverlaysHidden, seedOverlaysDismissed } from "../support/overlays";
import { clickToOk, expect, gotoOk, test } from "../support/smoke-test";

// Spec 0101 AC-2. Read paths reuse spec 0058's one saved guest session
// (AC-8) and never add, remove, or save anything, so that guest stays empty.
const LOCALES: readonly SmokeLocale[] = ["en", "es"];

const BATCH_SERVINGS = "8";

for (const locale of LOCALES) {
  const m = messagesFor(locale);

  test.describe(`read paths (${locale})`, () => {
    test.beforeEach(async ({ page }) => {
      await seedOverlaysDismissed(page);
    });

    test("home", async ({ page }) => {
      await gotoOk(page, localizedPath(locale, "/"));
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expectOverlaysHidden(page);
    });

    test("search to recipe with batch", async ({ page }) => {
      await gotoOk(page, localizedPath(locale, "/search"));
      await expectOverlaysHidden(page);

      // Search runs as you type, after a debounce; there is no submit.
      await page.getByLabel(m.search.inputLabel, { exact: true }).fill(SMOKE_SEARCH_QUERY);
      await expect(page).toHaveURL(new RegExp(`[?&]q=${SMOKE_SEARCH_QUERY}`));

      const recipePath = smokeRecipePath(locale);
      const resultLink = page.locator(`main a[href="${recipePath}"]`).first();
      await expect(resultLink).toBeVisible();
      await clickToOk(page, resultLink, recipePath);
      await expect(page.getByRole("heading", { level: 1 })).toContainText(
        SMOKE_RECIPE.names[locale],
      );

      // The part size has a default, so servings alone computes a batch.
      const batchPanel = page.getByRole("region", { name: m.batch.title, exact: true });
      await expect(batchPanel).toBeVisible();
      await batchPanel.getByLabel(m.batch.servings, { exact: true }).fill(BATCH_SERVINGS);
      await expect(
        batchPanel
          .getByRole("listitem")
          .filter({ hasText: SMOKE_PANTRY_INGREDIENT.names[locale] })
          .first(),
      ).toBeVisible();
    });

    test("privacy", async ({ page }) => {
      await gotoOk(page, localizedPath(locale, "/privacy"));
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expectOverlaysHidden(page);
    });
  });
}
