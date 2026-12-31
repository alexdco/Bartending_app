import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { BatchCalculatorPageClient } from "@/batch-calculator/batch-calculator-page-client";

// Spec 0113: a device local tool with no content of its own, so, like the
// party planner, the page is not indexed.
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("batchCalculator");
  return { title: t("title"), robots: { index: false } };
}

export default function BatchCalculatorPage() {
  return (
    <main className="flex flex-1 flex-col">
      <BatchCalculatorPageClient />
    </main>
  );
}
