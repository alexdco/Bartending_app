import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SharedCollectionUnavailable } from "@/collections/shared-collection-unavailable";

// Spec 0073 AC-9: the one 404 for every dead or unknown share link, so the
// response never tells a visitor why.
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("saved");
  return { title: t("notAvailable"), robots: { index: false } };
}

export default function SharedCollectionNotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center px-four py-six">
      <SharedCollectionUnavailable />
    </main>
  );
}
