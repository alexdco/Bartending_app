import { test as setup } from "@playwright/test";
import { waitForGuest } from "./support/guest";

// Spec 0058: one anonymous guest per run, minted by the app itself when /en
// loads, saved for every project that reuses the session. No overlay keys
// are saved here; each test seeds its own.
const STORAGE_STATE = "e2e/.auth/state.json";

setup("create the shared anonymous session", async ({ page }) => {
  await page.goto("/en");
  await waitForGuest(page);
  await page.context().storageState({ path: STORAGE_STATE });
});
