import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { buildRecipeSlugPath, fetchSharedCollection, type Locale } from "@bartendingapp/shared";
import { SharedCollectionPageClient } from "@/collections/shared-collection-page-client";
import {
  buildOpenGraph,
  OG_CARD_SIZE,
  recipeCardImagePath,
  recipeCardName,
} from "@/lib/open-graph";
import { supabasePublic } from "@/lib/supabase-public";

// Spec 0073 AC-8 and AC-9: a shared collection, readable without an account.
// The server render uses the anon role only to decide 404 versus page and to
// build the metadata; the list and the owner check run client side with the
// viewer's session. Every request renders fresh, so turning sharing off or
// resetting the link shows on the next load.

export const dynamic = "force-dynamic";

interface SharedCollectionParams {
  token: string;
}

/** One lookup per request: generateMetadata and the page share it (an RPC POST isn't memoized). */
const getSharedCollection = cache((token: string) => fetchSharedCollection(supabasePublic, token));

/** AC-9: every failure reason (unknown, reset, unshared, deleted, malformed) is the same 404. */
async function resolveSharedCollection(token: string) {
  const shared = await getSharedCollection(token);
  if (!shared) {
    notFound();
  }
  return shared;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<SharedCollectionParams>;
}): Promise<Metadata> {
  const { token } = await params;
  const locale = (await getLocale()) as Locale;
  const shared = await resolveSharedCollection(token);

  // AC-8: the newest stored drink's recipe card, else the site's default card.
  const images = shared.cover
    ? [
        {
          url: recipeCardImagePath(
            locale,
            buildRecipeSlugPath(shared.cover.id, shared.cover.name, shared.cover.baseName),
          ),
          ...OG_CARD_SIZE,
          alt: recipeCardName(shared.cover, locale),
        },
      ]
    : undefined;

  // No description: drink counts depend on the viewer's mocktails mode.
  return {
    title: shared.name,
    robots: { index: false },
    openGraph: await buildOpenGraph(locale, {
      title: shared.name,
      ...(images ? { images } : {}),
    }),
    twitter: { card: "summary_large_image", title: shared.name },
  };
}

export default async function SharedCollectionPage({
  params,
}: {
  params: Promise<SharedCollectionParams>;
}) {
  const { token } = await params;
  const shared = await resolveSharedCollection(token);
  return (
    <main className="flex flex-1 flex-col">
      <SharedCollectionPageClient
        token={token}
        initialName={shared.name}
        initialOwnerDisplayName={shared.ownerDisplayName}
      />
    </main>
  );
}
