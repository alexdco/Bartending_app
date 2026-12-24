import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { OfflinePageClient } from "@/offline/offline-page-client";

// Spec 0086 AC-21: never indexed, and left out of sitemap.ts. Rendered
// statically with no cookies, so the worker can keep it as a shell.
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("offline");
  return { title: t("title"), robots: { index: false, follow: false } };
}

export default function OfflinePage() {
  return (
    <main className="flex flex-1 flex-col gap-four p-six">
      <OfflinePageClient />
    </main>
  );
}
