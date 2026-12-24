import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SharedPartyPlanUnavailable } from "@/party/shared-party-plan-unavailable";

// Spec 0089 AC-6: the one 404 for every dead or unknown plan link, so the
// response never tells a visitor why.
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("party");
  return { title: t("sharedNotAvailable"), robots: { index: false } };
}

export default function SharedPartyPlanNotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center px-four py-six">
      <SharedPartyPlanUnavailable />
    </main>
  );
}
