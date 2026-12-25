import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ForYouLockedPageClient } from "@/taste-profile/for-you-locked-page-client";

// Not a content page: noindex, like the taste profile itself.
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("forYouLocked");
  return { title: t("metaTitle"), robots: { index: false } };
}

export default function ForYouLockedPage() {
  return (
    <main className="flex flex-1 flex-col">
      <ForYouLockedPageClient />
    </main>
  );
}
