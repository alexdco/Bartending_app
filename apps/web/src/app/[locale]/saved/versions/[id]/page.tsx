import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { StandaloneVersionPageClient } from "@/recipe-versions/standalone-version-page-client";
import { parseVersionQuery } from "@/recipe-versions/version-query";

// Spec 0083 AC-9: one version on its own, client rendered and never indexed.
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("recipeVersion");
  return { title: t("versionMetaTitle"), robots: { index: false } };
}

export default async function StandaloneVersionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const id = parseVersionQuery((await params).id);
  if (!id) {
    notFound();
  }
  return (
    <main className="flex flex-1 flex-col">
      <StandaloneVersionPageClient id={id} />
    </main>
  );
}
