// Read only smoke test of the live web app in a Browserbase cloud browser.
// Searches "margarita", checks the exact name match comes first (spec 0081,
// AC-10), opens it, and checks the recipe page shows that drink.
// Run: pnpm --filter @bartendingapp/e2e smoke  (needs packages/e2e/.env)

import { browserbase, Stagehand, type Page } from "@browserbasehq/stagehand";
import { z } from "zod/v4";

type Check = { readonly label: string; readonly ok: boolean; readonly detail: string };

const QUERY = "margarita";

const requireEnv = (name: string): string => {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing ${name}; copy packages/e2e/.env.example to .env`);
  return value;
};

const firstResultSchema = z.object({
  firstResultName: z.string().describe("the drink name on the first recipe card in the results"),
  resultCount: z.number().describe("how many recipe cards are visible in the results"),
});

const recipeSchema = z.object({
  drinkName: z.string().describe("the main heading of the recipe page"),
  ingredients: z.array(z.string()).describe("the ingredient names listed on the page"),
});

const report = (checks: readonly Check[]): boolean => {
  checks.forEach((c) => console.log(`${c.ok ? "PASS" : "FAIL"} ${c.label} (${c.detail})`));
  return checks.every((c) => c.ok);
};

const run = async (
  stagehand: Stagehand,
  page: Page,
  baseUrl: string,
): Promise<readonly Check[]> => {
  await page.goto(`${baseUrl}/search?q=${encodeURIComponent(QUERY)}`, {
    waitUntil: "domcontentloaded",
  });
  // A fresh browser meets the age gate first, as every new visitor does.
  await page.waitForSelector('[role="dialog"]', { state: "visible", timeout: 20_000 });
  await stagehand.act('click the "Yes, I am" button in the age check dialog');
  await page.waitForSelector('[role="dialog"]', { state: "hidden", timeout: 10_000 });
  // Results render client side after the first paint: wait for a card link.
  await page.waitForSelector('main a[href*="/recipes/"]', { state: "visible", timeout: 20_000 });
  const { data: results } = await stagehand.extract(
    "the recipe results listed for this search",
    firstResultSchema,
  );

  await stagehand.act("click the first recipe card in the search results");
  // Client side navigation: wait until the recipe route has its heading.
  await page.waitForFunction(
    () => location.pathname.includes("/recipes/") && document.querySelector("main h1") !== null,
    undefined,
    { timeout: 20_000 },
  );
  const { data: recipe } = await stagehand.extract(
    "the drink name and its ingredients",
    recipeSchema,
  );

  const hasTequila = recipe.ingredients.some((i) => /tequila/i.test(i));
  return [
    {
      label: "search returns results",
      ok: results.resultCount > 0,
      detail: `${results.resultCount} cards`,
    },
    {
      label: "exact name match comes first",
      ok: results.firstResultName.toLowerCase().includes(QUERY),
      detail: results.firstResultName,
    },
    {
      label: "recipe page opens on that drink",
      ok: recipe.drinkName.toLowerCase() === results.firstResultName.toLowerCase(),
      detail: recipe.drinkName,
    },
    { label: "recipe lists tequila", ok: hasTequila, detail: recipe.ingredients.join(", ") },
  ];
};

const main = async (): Promise<number> => {
  const apiKey = requireEnv("BROWSERBASE_API_KEY");
  const baseUrl = requireEnv("E2E_BASE_URL").replace(/\/+$/, "");

  const browser = await browserbase.launch({ apiKey });
  console.log(`Session: https://www.browserbase.com/sessions/${browser.sessionId ?? "(unknown)"}`);
  try {
    const stagehand = await Stagehand.create({ browser });
    try {
      const [page] = await browser.context.pages();
      if (!page) throw new Error("Browserbase browser opened with no page");
      return report(await run(stagehand, page, baseUrl)) ? 0 : 1;
    } finally {
      await stagehand.close();
    }
  } finally {
    await browser.close();
  }
};

main().then(
  (code) => process.exit(code),
  (err: unknown) => {
    console.error(err);
    process.exit(1);
  },
);
