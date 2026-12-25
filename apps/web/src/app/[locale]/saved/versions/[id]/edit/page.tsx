import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { VersionEditorPageClient } from "@/recipe-versions/version-editor-page-client";
import { parseVersionQuery, RECIPE_START } from "@/recipe-versions/version-query";

// Spec 0083 AC-5, AC-9: Edit from My versions or the standalone view, which
// also works once the original is gone. Client rendered, never indexed.
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("recipeVersion");
  return { title: t("editMetaTitle"), robots: { index: false } };
}

export default async function EditVersionPage({ params }: { params: Promise<{ id: string }> }) {
  const id = parseVersionQuery((await params).id);
  if (!id) {
    notFound();
  }
  return (
    <main className="flex flex-1 flex-col p-six">
      <VersionEditorPageClient slug={null} editId={id} start={RECIPE_START} />
    </main>
  );
}
