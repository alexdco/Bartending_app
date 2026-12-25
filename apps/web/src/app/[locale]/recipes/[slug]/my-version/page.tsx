import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { VersionEditorPageClient } from "@/recipe-versions/version-editor-page-client";
import {
  parseEditorStart,
  parseVersionQuery,
  type EditorSearchParams,
} from "@/recipe-versions/version-query";

// Spec 0083 AC-1, AC-11, AC-12: the version editor is client rendered, never
// indexed, and never in the sitemap (the sitemap lists recipe pages only).

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("recipeVersion");
  return { title: t("editorMetaTitle"), robots: { index: false } };
}

export default async function RecipeVersionEditorPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<EditorSearchParams & { edit?: string | string[] }>;
}) {
  const { slug } = await params;
  const query = await searchParams;
  return (
    <main className="flex flex-1 flex-col p-six">
      <VersionEditorPageClient
        slug={slug}
        editId={parseVersionQuery(query.edit)}
        start={parseEditorStart(query)}
      />
    </main>
  );
}
