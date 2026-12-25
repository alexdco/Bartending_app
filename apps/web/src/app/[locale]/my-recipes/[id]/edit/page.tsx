import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SubmitRecipePageClient } from "@/submissions/submit-recipe-page-client";
import { parseVersionQuery } from "@/recipe-versions/version-query";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("submissions");
  return { title: t("editMetaTitle"), robots: { index: false } };
}

// Spec 0064 AC-6: edit and resubmit a pending or rejected submission.
// Spec 0083 AC-16: `?fromVersion=<id>` ("Submit again") refreshes the name,
// lines, and instructions from that version.
export default async function EditSubmissionPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<{ fromVersion?: string | string[] }>;
}) {
  const { id } = await params;
  const { fromVersion } = await searchParams;
  return (
    <main className="flex flex-1 flex-col">
      <SubmitRecipePageClient submissionId={id} fromVersionId={parseVersionQuery(fromVersion)} />
    </main>
  );
}
