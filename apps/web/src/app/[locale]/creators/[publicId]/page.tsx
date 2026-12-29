import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import {
  creatorPagePath,
  fetchCreatorPage,
  fetchCreatorRecipes,
  isCreatorPublicId,
  isLaunchedLocale,
  LAUNCHED_LOCALES,
  LOCALE_HREFLANG,
  type CreatorPage,
  type Locale,
} from "@bartendingapp/shared";
import { CreatorPageClient } from "@/creators/creator-page-client";
import { buildCreatorJsonLd } from "@/creators/creator-json-ld";
import { buildOpenGraph, OG_CARD_ID, OG_CARD_SIZE } from "@/lib/open-graph";
import { siteAbsoluteUrl } from "@/lib/site-url";
import { createSupabaseServerClient } from "@/lib/supabase-server";

// Spec 0110 AC-1 to AC-3, AC-14, AC-18: a creator's public page. Rendered
// per request with the viewer's cookie session, so a viewer who blocked the
// creator gets the same 404 as an unknown id, and the owner can open their
// own page in any status. No creator RPC is cached across requests. The
// server HTML and JSON-LD are always unfiltered (AC-10).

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

/** AC-6: the owner's preview of a page that isn't public. */
const isOwnerPreview = (page: CreatorPage) => page.isOwner && page.ownerStatus !== "live";

export async function generateMetadata({
  params,
}: {
  params: Promise<CreatorPageParams>;
}): Promise<Metadata> {
  const { publicId } = await params;
  const locale = (await getLocale()) as Locale;
  const load = await loadCreatorPage(publicId);
  if (load.kind === "not_found") notFound();
  if (load.kind === "failed") return { robots: { index: false } };

  const { page } = load;
  const t = await getTranslations("creators");
  const title = page.displayName ?? t("nameNotApproved");
  if (isOwnerPreview(page)) {
    return { title, robots: { index: false } };
  }

  // AC-14: the same path in every launched locale (the id has no slug).
  const canonicalPath = creatorPagePath(locale, page.publicId);
  const languages: Record<string, string> = isLaunchedLocale(locale)
    ? Object.fromEntries(
        LAUNCHED_LOCALES.map((candidate) => [
          LOCALE_HREFLANG[candidate],
          creatorPagePath(candidate, page.publicId),
        ]),
      )
    : {};
  const description = t("metaDescription", { name: title });

  return {
    title,
    description,
    alternates: { canonical: canonicalPath, languages },
    openGraph: await buildOpenGraph(locale, {
      type: "profile",
      title,
      description,
      url: canonicalPath,
      images: [
        {
          url: `${canonicalPath}/opengraph-image/${OG_CARD_ID}`,
          ...OG_CARD_SIZE,
          alt: title,
        },
      ],
    }),
    twitter: { card: "summary_large_image", title, description },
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

  const shareUrl = siteAbsoluteUrl(creatorPagePath(locale, publicId));
  const jsonLd =
    load.kind === "page" && !isOwnerPreview(load.page) && load.page.displayName
      ? buildCreatorJsonLd(load.page, shareUrl)
      : null;

  return (
    <main className="flex flex-1 flex-col">
      {jsonLd ? (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
        />
      ) : null}
      <CreatorPageClient
        publicId={publicId}
        initialPage={load.kind === "page" ? load.page : undefined}
        initialRecipes={recipes?.ok ? recipes.value : undefined}
        shareUrl={shareUrl}
      />
    </main>
  );
}
