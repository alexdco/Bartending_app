import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import {
  extractIdFromRecipeSlug,
  parseGuidedParams,
  type GuidedRawParams,
} from "@bartendingapp/shared";
import { RecipeGuidedMode } from "@/guided-mode/guided-mode-screen";

// Spec 0103: guided make it mode for a catalog recipe. The recipe loads on the
// client through TanStack Query, so this route stays thin; it is never
// indexed and never in the sitemap (AC-3).

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("guidedMode");
  return { title: t("pageTitle"), robots: { index: false } };
}

export default async function GuidedModePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<GuidedRawParams>;
}) {
  const { slug } = await params;
  return (
    <RecipeGuidedMode
      recipeId={extractIdFromRecipeSlug(slug)}
      slug={slug}
      params={parseGuidedParams(await searchParams)}
    />
  );
}
