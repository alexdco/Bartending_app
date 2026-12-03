import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { MadeItPageClient } from "@/recipe-journal/made-it-page-client";

// Spec 0079 AC-7: the Made it history is owner private, so it is never
// indexed and stays out of the sitemap.
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("recipeJournal");
  return { title: t("historyTitle"), robots: { index: false } };
}

export default function MadeItPage() {
  return (
    <main className="flex flex-1 flex-col">
      <MadeItPageClient />
    </main>
  );
}
