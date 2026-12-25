import { Suspense } from "react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { StarterKitPageClient } from "@/starter-kit/starter-kit-page-client";

// Spec 0077 AC-16: localized title and description, never indexed, not in the
// sitemap; the kit renders on the client from the user's own pantry.
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("starterKit");
  return {
    title: t("metaTitle"),
    description: t("metaDescription"),
    robots: { index: false },
  };
}

export default function StarterKitPage() {
  return (
    <main className="flex flex-1 flex-col">
      {/* useSearchParams reads ?size on the client. */}
      <Suspense fallback={null}>
        <StarterKitPageClient />
      </Suspense>
    </main>
  );
}
