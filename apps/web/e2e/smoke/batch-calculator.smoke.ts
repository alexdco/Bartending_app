import { localizedPath } from "@bartendingapp/shared";
import type { Page } from "@playwright/test";
import { SMOKE_LIST_INGREDIENT, SMOKE_PANTRY_INGREDIENT } from "../support/fixtures";
import { messagesFor } from "../support/messages";
import { expectOverlaysHidden, seedOverlaysDismissed } from "../support/overlays";
import { clickToOk, expect, FRESH_GUEST, gotoOk, reloadOk, test } from "../support/smoke-test";

// Spec 0113, the standalone batch calculator, as a fresh guest (AC-1): open it
// from the pantry dropdown, build a batch from a catalog row, a custom row,
// and a citrus catalog row (AC-3, AC-7, AC-8), copy it (AC-12), and get the
// same draft back after a reload (AC-10). Nothing here writes to Supabase.
test.use({ ...FRESH_GUEST, permissions: ["clipboard-read", "clipboard-write"] });

const m = messagesFor("en");
const t = m.batchCalculator;
const campari = SMOKE_PANTRY_INGREDIENT.names.en;
const lime = SMOKE_LIST_INGREDIENT.names.en;
const batchPath = localizedPath("en", "/batch");

const nameField = (page: Page, index: number) =>
  page.getByRole("combobox", { name: t.nameLabel, exact: true }).nth(index);
const amountField = (page: Page, index: number) =>
  page.getByLabel(t.amountLabel, { exact: true }).nth(index);
const result = (page: Page) => page.getByRole("region", { name: t.resultHeading, exact: true });
const chip = (page: Page, group: string, name: string) =>
  page.getByRole("group", { name: group, exact: true }).getByRole("button", { name, exact: true });

// Presses and releases the mouse in two steps. Between them, focus must still
// be in the name field and the list still open: Safari never focuses a button
// on click, so a pick that relied on the button taking focus would lose the
// list to the blur before the click lands (AC-3).
async function pickFromCatalog(page: Page, index: number, name: string): Promise<void> {
  const field = nameField(page, index);
  await field.fill(name);
  const listbox = page.getByRole("listbox", { name: t.nameLabel, exact: true });
  const suggestion = listbox.getByRole("option", { name, exact: true }).getByRole("button");
  await suggestion.hover();
  await page.mouse.down();
  await expect(field).toBeFocused();
  await expect(suggestion).toBeVisible();
  await page.mouse.up();
  await expect(field).toHaveValue(name);
  await expect(listbox).toHaveCount(0);
}

test("batch calculator: build, copy, and restore a draft", async ({ page }) => {
  await seedOverlaysDismissed(page);
  await gotoOk(page, localizedPath("en", "/pantry"));
  await expectOverlaysHidden(page);

  // AC-1: the pantry dropdown's fourth entry opens the calculator.
  // A click before hydration does nothing, so retry opening until the menu shows.
  const switcher = page.getByRole("main").getByRole("button", { name: m.nav.pantry, exact: true });
  await expect(async () => {
    if ((await switcher.getAttribute("aria-expanded")) !== "true") await switcher.click();
    await expect(page.getByRole("menuitem").first()).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expect(page.getByRole("menuitem")).toHaveText([
    m.nav.pantry,
    m.nav.shoppingList,
    m.nav.partyPlans,
    m.nav.batchCalculator,
  ]);
  await clickToOk(page, page.getByRole("menuitem", { name: m.nav.batchCalculator }), batchPath);
  await expect(page.getByRole("heading", { level: 1, name: t.title })).toBeVisible();

  // AC-2, AC-7: one empty row and the first blocked hint, never a zero total.
  await expect(nameField(page, 0)).toHaveValue("");
  await expect(result(page)).toContainText(t.hintServings);
  await expect(page.getByRole("button", { name: t.copy, exact: true })).toBeDisabled();

  // AC-3: a catalog pick, a custom name (trimmed on blur), and a citrus pick.
  await pickFromCatalog(page, 0, campari);
  await expect(page.getByText(t.catalogBadge, { exact: true })).toBeVisible();
  await amountField(page, 0).fill("1");

  await page.getByRole("button", { name: t.addIngredient, exact: true }).click();
  await nameField(page, 1).fill("  House syrup  ");
  await amountField(page, 1).click();
  await expect(nameField(page, 1)).toHaveValue("House syrup");
  await amountField(page, 1).fill("1/2");

  await page.getByRole("button", { name: t.addIngredient, exact: true }).click();
  await pickFromCatalog(page, 2, lime);
  await amountField(page, 2).fill("3/4");

  // AC-5: a bad amount shows the inline error and is left out.
  await amountField(page, 1).fill("abc");
  await expect(page.getByText(t.amountError, { exact: true })).toBeVisible();
  await amountField(page, 1).fill("1/2");
  await expect(page.getByText(t.amountError, { exact: true })).toHaveCount(0);

  // AC-6, AC-7: servings and a stirred drink (20% by default) give a live result.
  await page.getByLabel(m.batch.servings, { exact: true }).fill("10");
  await chip(page, t.method, m.methods.stir).click();
  await expect(page.getByText(m.batch.methodHintStir, { exact: true })).toBeVisible();
  const batch = result(page);
  await expect(batch).toContainText(`${campari}10 oz`);
  await expect(batch).toContainText("House syrup5 oz");
  await expect(batch).toContainText(`${lime}7.5 oz`);
  await expect(batch).toContainText(`${m.batch.water}4.5 oz`);
  await expect(batch).toContainText(`${m.batch.total}27 oz`);

  // AC-8: the citrus catalog row drops out by its DB category; the untyped
  // custom row is flagged under alcohol only.
  await chip(page, m.batch.scope, m.batch.scopeExceptCitrus).click();
  await expect(batch).not.toContainText(lime);
  await chip(page, m.batch.scope, m.batch.scopeAlcoholOnly).click();
  await expect(batch).toContainText(m.batch.uncategorized);
  await chip(page, m.batch.scope, m.batch.scopeEverything).click();

  // AC-12: copy matches the screen.
  await page.getByRole("button", { name: t.copy, exact: true }).click();
  await expect(page.getByText(t.copied, { exact: true })).toBeVisible();
  const copied = (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, "\n");
  expect(copied.split("\n")).toEqual([
    "Batch for 10 servings, 20% dilution",
    `${campari}: 10 oz`,
    "House syrup: 5 oz",
    `${lime}: 7.5 oz`,
    `${m.batch.water}: 4.5 oz`,
    `${m.batch.total}: 27 oz`,
  ]);

  // AC-10: the draft comes back after a reload (saved 300 ms after the last change).
  await expect
    .poll(() => page.evaluate(() => window.localStorage.getItem("batch-calculator-draft")))
    .toContain('"servings":"10"');
  await reloadOk(page);
  await expect(nameField(page, 0)).toHaveValue(campari);
  await expect(nameField(page, 1)).toHaveValue("House syrup");
  await expect(nameField(page, 2)).toHaveValue(lime);
  await expect(result(page)).toContainText(`${m.batch.total}27 oz`);

  // AC-2: Clear all asks first, then resets to one empty row.
  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: t.clearAll, exact: true }).click();
  await expect(page.getByRole("combobox", { name: t.nameLabel, exact: true })).toHaveCount(1);
  await expect(nameField(page, 0)).toHaveValue("");
  await expect(result(page)).toContainText(t.hintServings);
});

test("batch calculator: editing a picked name unlinks it and searches again at once", async ({
  page,
}) => {
  await seedOverlaysDismissed(page);
  await gotoOk(page, batchPath);
  await expect(nameField(page, 0)).toBeEditable();

  await pickFromCatalog(page, 0, campari);
  await expect(page.getByText(t.catalogBadge, { exact: true })).toBeVisible();

  // Focus is still in the field after the pick, so typing needs no refocus.
  await page.keyboard.press("Backspace");

  await expect(nameField(page, 0)).toHaveValue(campari.slice(0, -1));
  await expect(page.getByText(t.catalogBadge, { exact: true })).toHaveCount(0);
  await expect(
    page
      .getByRole("listbox", { name: t.nameLabel, exact: true })
      .getByRole("option", { name: campari, exact: true }),
  ).toBeVisible();
});

test("batch calculator: a corrupt draft opens an empty calculator", async ({ page }) => {
  await seedOverlaysDismissed(page);
  await page.addInitScript(() =>
    window.localStorage.setItem("batch-calculator-draft", "{not json"),
  );

  await gotoOk(page, batchPath);

  await expect(page.getByRole("combobox", { name: t.nameLabel, exact: true })).toHaveCount(1);
  await expect(nameField(page, 0)).toHaveValue("");
  await expect(result(page)).toContainText(t.hintServings);
});
