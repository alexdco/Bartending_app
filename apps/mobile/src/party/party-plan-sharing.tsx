import { useTranslation } from "react-i18next";
import { buildPartyPlanShareUrl } from "@bartendingapp/shared";

import { useActiveLocale } from "@/i18n";
import { ShareLinkControl } from "@/share/share-link-control";
import { useSetPartyPlanSharing } from "./use-party-plans";

// Spec 0089 AC-1: the owner's "Share link" switch on a party plan, through
// the same control collections use, with the native share sheet and the web
// URL. The Share action is hidden when EXPO_PUBLIC_SITE_URL is unset.

export interface PartyPlanSharingProps {
  planId: string;
  name: string;
  shareToken: string | null;
}

export function PartyPlanSharing({ planId, name, shareToken }: PartyPlanSharingProps) {
  const { t } = useTranslation();
  // The link carries the sharer's current locale.
  const locale = useActiveLocale();
  const sharing = useSetPartyPlanSharing(planId);

  return (
    <ShareLinkControl
      title={name}
      shareToken={shareToken}
      buildUrl={(siteUrl, token) => buildPartyPlanShareUrl(siteUrl, locale, token)}
      change={(action) => sharing.mutateAsync(action)}
      saving={sharing.isPending}
      messages={{
        shareLink: t("party.shareLink"),
        share: t("party.share"),
        resetLink: t("party.resetLink"),
        confirmUnshare: t("party.confirmUnshare"),
        confirmReset: t("party.confirmReset"),
        turnOff: t("party.turnOff"),
        cancel: t("common.cancel"),
        sharingFailed: t("party.sharingFailed"),
        signInToShare: t("party.signInToShare"),
      }}
    />
  );
}
