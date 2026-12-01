import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SavedPageClient } from "@/collections/saved-page-client";

// Spec 0073 AC-1: the Saved screen is owner private, so it is never indexed.
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("saved");
  return { title: t("title"), robots: { index: false } };
}

export default function SavedPage() {
  return (
    <main className="flex flex-1 flex-col">
      <SavedPageClient />
    </main>
  );
}
