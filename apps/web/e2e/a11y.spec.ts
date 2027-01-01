import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { A11Y_EXCEPTIONS } from "./a11y-exceptions";
import { A11Y_PAGES, type A11yPage } from "./a11y-pages";
import { A11Y_TAGS, formatViolations, partitionViolations } from "./a11y-policy";
import { messagesFor } from "./support/messages";
import { seedAgeConfirmed, seedOverlaysDismissed } from "./support/overlays";

// Spec 0058: one test per fixture page, run in each of the four variant
// projects, all reusing the one anonymous session from auth.setup.ts. The
// suite only reads pages, so the shared user's lists stay empty.

const READY_TIMEOUT_MS = 15_000;
const NETWORK_IDLE_TIMEOUT_MS = 5_000;

const pathOf = (url: string): string => decodeURIComponent(new URL(url).pathname);

const notRendered = (page: A11yPage, detail: string): Error =>
  new Error(`page did not render: ${page.path} (${detail})`);

/** AC-6: a navigation error, missing response, non 200, or redirect never scans. */
async function openOrFail(page: Page, fixture: A11yPage): Promise<void> {
  const expectedPath = pathOf(new URL(fixture.path, "http://x").href);
  const response = await page.goto(fixture.path).catch((error: unknown) => {
    throw notRendered(fixture, `navigation failed: ${String(error)}`);
  });
  if (response === null) {
    throw notRendered(fixture, "no document response");
  }
  const finalPath = pathOf(page.url());
  if (response.status() !== 200 || finalPath !== expectedPath) {
    throw notRendered(fixture, `final path ${finalPath}, status ${response.status()}`);
  }
}

const readyLocator = (page: Page, fixture: A11yPage): Locator => {
  const ready = fixture.ready ?? { kind: "css", value: "h1" };
  // A css signal waits for its first visible match, so a hidden copy earlier
  // in the DOM (a print only heading, say) never stalls the check.
  return ready.kind === "css"
    ? page.locator(ready.value).filter({ visible: true }).first()
    : page.locator("main").getByText(ready.value, { exact: true });
};

async function waitUntilReady(page: Page, fixture: A11yPage): Promise<void> {
  await readyLocator(page, fixture)
    .waitFor({ state: "visible", timeout: READY_TIMEOUT_MS })
    .catch(() => {
      throw notRendered(fixture, `ready signal not visible, final path ${pathOf(page.url())}`);
    });
  // Best effort only: a page that keeps a connection open still gets scanned.
  await page.waitForLoadState("networkidle", { timeout: NETWORK_IDLE_TIMEOUT_MS }).catch(() => {});
}

/**
 * A first visit shows the age gate only; once the gate is confirmed the
 * consent banner shows (spec 0037 AC-15). Every other scan has both dismissed.
 */
async function seedOverlays(page: Page, fixture: A11yPage): Promise<void> {
  if (fixture.overlays === "dismissed") {
    await seedOverlaysDismissed(page);
  } else if (fixture.overlays === "consent") {
    await seedAgeConfirmed(page);
  }
}

/** AC-3: each overlay entry shows exactly its overlay; every other scan shows neither. */
async function expectOverlays(page: Page, fixture: A11yPage): Promise<void> {
  const en = messagesFor("en");
  const gate = page.getByRole("dialog");
  const banner = page.getByRole("button", { name: en.consent.accept, exact: true });
  if (fixture.overlays === "age-gate") {
    await expect(gate, "age gate should show").toBeVisible();
  } else {
    await expect(gate, "age gate should be dismissed").toHaveCount(0);
  }
  if (fixture.overlays === "consent") {
    await expect(banner, "consent banner should show").toBeVisible();
  } else {
    await expect(banner, "consent banner should be hidden").toHaveCount(0);
  }
}

for (const fixture of A11Y_PAGES) {
  test(fixture.id, async ({ page }, testInfo) => {
    await seedOverlays(page, fixture);
    await openOrFail(page, fixture);
    await waitUntilReady(page, fixture);
    await expectOverlays(page, fixture);

    const results = await new AxeBuilder({ page }).withTags([...A11Y_TAGS]).analyze();
    await testInfo.attach("axe-results", {
      body: JSON.stringify(results, null, 2),
      contentType: "application/json",
    });

    const { blocking, nonBlocking } = partitionViolations(
      results.violations,
      A11Y_EXCEPTIONS,
      fixture.id,
    );
    if (nonBlocking.length > 0) {
      console.log(
        `non blocking findings on ${fixture.path} [${testInfo.project.name}]: ` +
          nonBlocking
            .map((v) => `${v.id} (${v.impact ?? "unknown"}, ${v.nodes.length})`)
            .join(", "),
      );
    }
    expect(blocking, formatViolations(blocking, fixture.path, testInfo.project.name)).toEqual([]);
  });
}
