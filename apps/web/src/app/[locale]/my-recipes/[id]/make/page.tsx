import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SubmissionGuidedMode } from "@/guided-mode/guided-mode-screen";

// Spec 0103 AC-2: guided make it mode for one of your own submissions. It
// loads on the client through the author only read, so this route stays
// thin; it is never indexed and never in the sitemap (AC-3).

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("guidedMode");
  return { title: t("submissionPageTitle"), robots: { index: false } };
}

export default async function SubmissionGuidedModePage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { id } = await params;
  return <SubmissionGuidedMode submissionId={id} />;
}
