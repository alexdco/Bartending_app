import { useTranslations } from "next-intl";
import { EmptyState } from "@/components/empty-state";
import { LinkButton } from "@/components/link-button";

/** Spec 0089 AC-6: the same message for the 404 and for a link that died after the page loaded. */
export function SharedPartyPlanUnavailable() {
  const t = useTranslations("party");
  return (
    <EmptyState
      title={t("sharedUnavailable")}
      action={<LinkButton href="/search">{t("browseDrinks")}</LinkButton>}
    />
  );
}
