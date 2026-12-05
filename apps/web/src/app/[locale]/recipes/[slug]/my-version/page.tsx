import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { VersionEditorPageClient } from "@/recipe-versions/version-editor-page-client";
import { parseVersionQuery } from "@/recipe-versions/version-query";

// Spec 0083 AC-1: the version editor is client rendered, never indexed, and
// never in the sitemap (the sitemap lists recipe pages only).

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("recipeVersion");
  return { title: t("editorMetaTitle"), robots: { index: false } };
}

export default async function RecipeVersionEditorPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ edit?: string | string[] }>;
}) {
  const { slug } = await params;
  const editId = parseVersionQuery((await searchParams).edit);
  return (
    <main className="flex flex-1 flex-col p-six">
      <VersionEditorPageClient slug={slug} editId={editId} />
    </main>
  );
}
