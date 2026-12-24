import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { buildRecipeSlugPath, fetchSharedPartyPlan, type Locale } from "@bartendingapp/shared";
import { SharedPartyPlanPageClient } from "@/party/shared-party-plan-page-client";
import {
  buildOpenGraph,
  OG_CARD_SIZE,
  recipeCardImagePath,
  recipeCardName,
} from "@/lib/open-graph";
import { supabasePublic } from "@/lib/supabase-public";

// Spec 0089 AC-2, AC-6, AC-7: a party plan shared read only, without an
// account. The server render uses the anon role to decide 404 versus page,
// to build the metadata, and to render the plan header at once; the client
// refetches with the viewer's session. Every request renders fresh, so
// turning sharing off or resetting the link shows on the next load.

export const dynamic = "force-dynamic";

interface SharedPartyPlanParams {
  token: string;
}

/** One lookup per request: generateMetadata and the page share it (an RPC POST isn't memoized). */
const getSharedPartyPlan = cache((token: string) => fetchSharedPartyPlan(supabasePublic, token));

/** AC-6: every failure reason (unknown, reset, unshared, deleted, malformed) is the same 404. */
async function resolveSharedPartyPlan(token: string) {
  const shared = await getSharedPartyPlan(token);
  if (!shared) {
    notFound();
  }
  return shared;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<SharedPartyPlanParams>;
}): Promise<Metadata> {
  const { token } = await params;
  const locale = (await getLocale()) as Locale;
  const shared = await resolveSharedPartyPlan(token);

  // AC-7: the first available drink's recipe card, else the site's default card.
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

  // No description: totals depend on the viewer's unit and mocktails mode.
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

export default async function SharedPartyPlanPage({
  params,
}: {
  params: Promise<SharedPartyPlanParams>;
}) {
  const { token } = await params;
  const shared = await resolveSharedPartyPlan(token);
  return (
    <main className="flex flex-1 flex-col print:p-0">
      <SharedPartyPlanPageClient token={token} initialPlan={shared} />
    </main>
  );
}
