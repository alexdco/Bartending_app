import { expect, type Locator, type Page } from "@playwright/test";

// A name can appear in several places on one page (suggestion rows, other
// pantry sections), so row locators are scoped by the button the row owns,
// never a bare getByText (spec 0101).

/** The add ingredient suggestion row whose name is exactly `name`. */
export const suggestionRow = (page: Page, name: string, addLabel: string): Locator =>
  page
    .locator("main")
    .getByText(name, { exact: true })
    // The nearest wrapper that holds a button is the row (the shopping list
    // nests the name one level deeper than the pantry).
    .locator("xpath=ancestor::div[.//button][1]")
    .filter({ has: page.getByRole("button", { name: addLabel, exact: true }) });

/** The saved list item named exactly `name` that carries an `actionLabel` button. */
export const listRow = (page: Page, name: string, actionLabel: string): Locator =>
  page
    .locator("main")
    .getByRole("listitem")
    .filter({ has: page.getByText(name, { exact: true }) })
    .filter({ has: page.getByRole("button", { name: actionLabel, exact: true }) });

/** An empty state title, scoped to the page body. */
export const emptyState = (page: Page, title: string): Locator =>
  page.locator("main").getByText(title, { exact: true });

/**
 * Clicks a button that saves through Supabase and waits for that write
 * (`/rest/v1/<resource>`, any method but GET) to succeed. The lists update
 * optimistically, so without this a reload could cut the save off and the
 * persistence check would test nothing.
 */
export async function clickAndSave(page: Page, button: Locator, resource: string): Promise<void> {
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) => r.url().includes(`/rest/v1/${resource}`) && r.request().method() !== "GET",
    ),
    button.click(),
  ]);
  expect(response.ok(), `save to ${resource} returned ${response.status()}`).toBe(true);
}
