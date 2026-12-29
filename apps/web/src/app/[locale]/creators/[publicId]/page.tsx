import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import {
  fetchCreatorPage,
  fetchCreatorRecipes,
  isCreatorPublicId,
  type CreatorPage,
  type Locale,
} from "@bartendingapp/shared";
import { CreatorPageClient } from "@/creators/creator-page-client";
import { createSupabaseServerClient } from "@/lib/supabase-server";

// Spec 0110 AC-1 to AC-3, AC-18: a creator's public page. Rendered per
// request with the viewer's cookie session, so a viewer who blocked the
// creator gets the same 404 as an unknown id, and the owner can open their
// own page in any status. No creator RPC is cached across requests.

export const dynamic = "force-dynamic";

interface CreatorPageParams {
  publicId: string;
}

type ServerLoad =
  | { readonly kind: "page"; readonly page: CreatorPage }
  | { readonly kind: "not_found" }
  | { readonly kind: "failed" };

/** One lookup per request: generateMetadata and the page share it (an RPC POST isn't memoized). */
const loadCreatorPage = cache(async (publicId: string): Promise<ServerLoad> => {
  if (!isCreatorPublicId(publicId)) return { kind: "not_found" };
  const client = await createSupabaseServerClient();
  const result = await fetchCreatorPage(client, publicId);
  if (result.ok) return { kind: "page", page: result.value };
  return result.error === "not_found" ? { kind: "not_found" } : { kind: "failed" };
});

export async function generateMetadata({
  params,
}: {
  params: Promise<CreatorPageParams>;
}): Promise<Metadata> {
  const { publicId } = await params;
  const load = await loadCreatorPage(publicId);
  if (load.kind === "not_found") notFound();
  if (load.kind === "failed") return { robots: { index: false } };
  const { page } = load;
  const t = await getTranslations("creators");
  // AC-6: the owner's preview of a page that isn't public is never indexed.
  const isOwnerPreview = page.isOwner && page.ownerStatus !== "live";
  return {
    title: page.displayName ?? t("nameNotApproved"),
    ...(isOwnerPreview ? { robots: { index: false } } : {}),
  };
}

export default async function CreatorPageRoute({ params }: { params: Promise<CreatorPageParams> }) {
  const { publicId } = await params;
  const locale = (await getLocale()) as Locale;
  const load = await loadCreatorPage(publicId);
  if (load.kind === "not_found") notFound();

  // AC-18: a failed load renders the page shell, and the client shows the
  // error state with Retry (never the 404).
  const recipes =
    load.kind === "page"
      ? await fetchCreatorRecipes(await createSupabaseServerClient(), {
          publicId,
          locale,
          offset: 0,
        })
      : null;

  return (
    <main className="flex flex-1 flex-col">
      <CreatorPageClient
        publicId={publicId}
        initialPage={load.kind === "page" ? load.page : undefined}
        initialRecipes={recipes?.ok ? recipes.value : undefined}
      />
    </main>
  );
}
