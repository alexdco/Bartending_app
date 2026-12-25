import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { CollectionPageClient } from "@/collections/collection-page-client";
import { SITE_URL } from "@/lib/site-url";

// Spec 0073 AC-5: a collection is owner private, so the page is never indexed.
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("saved");
  return { title: t("collectionMetaTitle"), robots: { index: false } };
}

export default async function CollectionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <main className="flex flex-1 flex-col">
      <CollectionPageClient id={id} siteOrigin={SITE_URL} />
    </main>
  );
}
