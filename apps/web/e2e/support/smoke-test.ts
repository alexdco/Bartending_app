import {
  test as base,
  expect,
  type Locator,
  type Page,
  type PlaywrightTestOptions,
  type Response,
} from "@playwright/test";

export { waitForGuest } from "./guest";

// Spec 0101 AC-7 in one place. Every smoke file imports `test` and `expect`
// from here (never from @playwright/test) and navigates only through these
// helpers, so a page that throws, returns a non 200 document, or lands on
// another path can never pass. Console messages and failed subresource
// requests never fail a test on their own.

interface PageErrorRecord {
  readonly message: string;
  readonly url: string;
}

export const test = base.extend<{ failOnPageError: void }>({
  failOnPageError: [
    async ({ page }, use) => {
      const errors: PageErrorRecord[] = [];
      page.on("pageerror", (error) => {
        errors.push({ message: error.stack ?? error.message, url: page.url() });
      });
      await use();
      const report = errors.map((e) => `  at ${e.url}\n    ${e.message}`).join("\n");
      expect(errors, `the page threw:\n${report}`).toHaveLength(0);
    },
    { auto: true },
  ],
});

export { expect };

const currentPath = (page: Page): string => decodeURIComponent(new URL(page.url()).pathname);

function expectDocumentOk(response: Response | null, page: Page, path: string): void {
  if (response === null) {
    throw new Error(`no document response for ${path}`);
  }
  expect(response.status(), `document status for ${response.url()}`).toBe(200);
  expect(currentPath(page), `final path after loading ${response.url()}`).toBe(path);
}

/** Opens `path` and fails unless it ends on that path with a 200 document. */
export async function gotoOk(page: Page, path: string): Promise<void> {
  expectDocumentOk(await page.goto(path), page, path);
}

/** Reloads and applies the same status and path checks as `gotoOk`. */
export async function reloadOk(page: Page): Promise<void> {
  const path = currentPath(page);
  expectDocumentOk(await page.reload(), page, path);
}

/**
 * Clicks a link and fails unless the page ends on `path`. App Router links
 * usually navigate on the client (no new document); when the click does load
 * a document, its final status must be 200.
 */
export async function clickToOk(page: Page, locator: Locator, path: string): Promise<void> {
  const documents: Response[] = [];
  const onResponse = (response: Response) => {
    if (response.request().isNavigationRequest() && response.frame() === page.mainFrame()) {
      documents.push(response);
    }
  };
  page.on("response", onResponse);
  try {
    await locator.click();
    await page.waitForURL((url) => decodeURIComponent(url.pathname) === path);
  } finally {
    page.off("response", onResponse);
  }
  const lastDocument = documents.at(-1);
  if (lastDocument) {
    expectDocumentOk(lastDocument, page, path);
  }
  expect(currentPath(page), `final path after clicking to ${path}`).toBe(path);
}

/** A fresh browser context with no saved session, so the app mints its own guest (AC-8). */
export const FRESH_GUEST: Pick<PlaywrightTestOptions, "storageState"> = {
  storageState: { cookies: [], origins: [] },
};
