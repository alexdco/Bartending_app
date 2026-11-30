import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PartyPlansPageClient } from "@/party/party-plans-page-client";

// Spec 0072 AC-19: plans are private, so the page is never indexed.
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("party");
  return { title: t("title"), robots: { index: false } };
}

export default function PartyPlansPage() {
  return (
    <main className="flex flex-1 flex-col">
      <PartyPlansPageClient />
    </main>
  );
}
