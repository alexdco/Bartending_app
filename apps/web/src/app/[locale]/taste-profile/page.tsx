import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { TasteProfilePageClient } from "@/taste-profile/taste-profile-page-client";

// Spec 0081 AC-8: noindex, and not in the sitemap.
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("tasteProfile");
  return { title: t("metaTitle"), robots: { index: false } };
}

export default function TasteProfilePage() {
  return (
    <main className="flex flex-1 flex-col">
      <TasteProfilePageClient />
    </main>
  );
}
