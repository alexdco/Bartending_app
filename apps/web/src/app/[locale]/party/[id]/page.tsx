import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PartyPlanPageClient } from "@/party/party-plan-page-client";
import { SITE_URL } from "@/lib/site-url";

// Spec 0072 AC-19: a plan is owner private, so the page is never indexed.
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("party");
  return { title: t("planMetaTitle"), robots: { index: false } };
}

export default async function PartyPlanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <main className="flex flex-1 flex-col print:p-0">
      <PartyPlanPageClient id={id} siteOrigin={SITE_URL} />
    </main>
  );
}
