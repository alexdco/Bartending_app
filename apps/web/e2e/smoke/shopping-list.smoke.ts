import { localizedPath } from "@bartendingapp/shared";
import { SMOKE_LIST_INGREDIENT } from "../support/fixtures";
import { messagesFor } from "../support/messages";
import { expectOverlaysHidden, seedOverlaysDismissed } from "../support/overlays";
import { clickAndSave, emptyState, listRow, suggestionRow } from "../support/rows";
import { expect, FRESH_GUEST, gotoOk, reloadOk, test, waitForGuest } from "../support/smoke-test";

// Spec 0101 AC-4. A fresh guest (AC-8); buying an item moves it to the pantry.
test.use(FRESH_GUEST);

const m = messagesFor("en");
const name = SMOKE_LIST_INGREDIENT.names.en;

test("shopping list add and buy", async ({ page }) => {
  await seedOverlaysDismissed(page);
  await gotoOk(page, localizedPath("en", "/shopping-list"));
  await waitForGuest(page);
  await expectOverlaysHidden(page);
  await expect(emptyState(page, m.shoppingList.emptyTitle)).toBeVisible();

  await page.getByLabel(m.shoppingList.addIngredient, { exact: true }).fill(name);
  await clickAndSave(
    page,
    suggestionRow(page, name, m.common.add).getByRole("button", {
      name: m.common.add,
      exact: true,
    }),
    "shopping_list_items",
  );

  const item = listRow(page, name, m.shoppingList.bought);
  await expect(item).toBeVisible();
  await reloadOk(page);
  await expect(item).toBeVisible();

  await clickAndSave(
    page,
    item.getByRole("button", { name: m.shoppingList.bought, exact: true }),
    "rpc/buy_shopping_list_item",
  );
  await expect(item).toHaveCount(0);
  await reloadOk(page);
  await expect(emptyState(page, m.shoppingList.emptyTitle)).toBeVisible();

  await gotoOk(page, localizedPath("en", "/pantry"));
  await expect(listRow(page, name, m.common.remove)).toBeVisible();
});
