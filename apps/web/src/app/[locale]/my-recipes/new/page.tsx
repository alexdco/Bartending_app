import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SubmitRecipePageClient } from "@/submissions/submit-recipe-page-client";
import { parseVersionQuery } from "@/recipe-versions/version-query";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("submissions");
  return { title: t("submitMetaTitle"), robots: { index: false } };
}

// Spec 0083 AC-15: `?fromVersion=<id>` prefills the form from a saved version.
export default async function SubmitRecipePage({
  searchParams,
}: {
  searchParams: Promise<{ fromVersion?: string | string[] }>;
}) {
  const { fromVersion } = await searchParams;
  return (
    <main className="flex flex-1 flex-col">
      <SubmitRecipePageClient fromVersionId={parseVersionQuery(fromVersion)} />
    </main>
  );
}
