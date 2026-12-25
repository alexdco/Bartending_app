import { localizedPath } from "@bartendingapp/shared";
import { SMOKE_PANTRY_INGREDIENT } from "../support/fixtures";
import { messagesFor } from "../support/messages";
import { expectOverlaysHidden, seedOverlaysDismissed } from "../support/overlays";
import { clickAndSave, emptyState, listRow, suggestionRow } from "../support/rows";
import { expect, FRESH_GUEST, gotoOk, reloadOk, test, waitForGuest } from "../support/smoke-test";

// Spec 0101 AC-3. A fresh guest (AC-8), so the pantry starts empty and no
// other test shares its rows. Pantry queries are not persisted, so what
// shows after a reload came from Supabase.
test.use(FRESH_GUEST);

const m = messagesFor("en");
const name = SMOKE_PANTRY_INGREDIENT.names.en;

test("pantry add and remove", async ({ page }) => {
  await seedOverlaysDismissed(page);
  await gotoOk(page, localizedPath("en", "/pantry"));
  await waitForGuest(page);
  await expectOverlaysHidden(page);
  await expect(emptyState(page, m.pantry.emptyTitle)).toBeVisible();

  await page.getByLabel(m.pantry.addIngredient, { exact: true }).fill(name);
  await clickAndSave(
    page,
    suggestionRow(page, name, m.common.add).getByRole("button", {
      name: m.common.add,
      exact: true,
    }),
    "pantry_items",
  );

  const item = listRow(page, name, m.common.remove);
  await expect(item).toBeVisible();
  await reloadOk(page);
  await expect(item).toBeVisible();

  await clickAndSave(
    page,
    item.getByRole("button", { name: m.common.remove, exact: true }),
    "pantry_items",
  );
  await expect(emptyState(page, m.pantry.emptyTitle)).toBeVisible();
  await reloadOk(page);
  await expect(emptyState(page, m.pantry.emptyTitle)).toBeVisible();
});
