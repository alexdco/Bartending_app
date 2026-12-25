import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { MyVersionsPageClient } from "@/recipe-versions/my-versions-page-client";

// Spec 0083 AC-10: My versions is owner private, never indexed, never in the sitemap.
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("recipeVersion");
  return { title: t("myVersionsTitle"), robots: { index: false } };
}

export default function MyVersionsPage() {
  return (
    <main className="flex flex-1 flex-col">
      <MyVersionsPageClient />
    </main>
  );
}
