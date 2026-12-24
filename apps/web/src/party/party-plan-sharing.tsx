"use client";

import { useLocale, useTranslations } from "next-intl";
import { buildPartyPlanShareUrl, type Locale } from "@bartendingapp/shared";
import { Link } from "@/i18n/navigation";
import { useOfflineLock } from "@/offline/use-is-offline";
import { ShareLinkControl } from "@/share/share-link-control";
import { useSetPartyPlanSharing } from "./use-party-plans";

// Spec 0089 AC-1: the owner's "Share link" switch on a party plan, through
// the same control collections use. Offline (spec 0086) it is disabled like
// the plan's other edit controls.

export interface PartyPlanSharingProps {
  planId: string;
  name: string;
  shareToken: string | null;
  /** The site origin, resolved on the server (spec 0071's source). */
  siteOrigin: string;
}

export function PartyPlanSharing({ planId, name, shareToken, siteOrigin }: PartyPlanSharingProps) {
  const t = useTranslations("party");
  // The link carries the sharer's current locale.
  const locale = useLocale() as Locale;
  const sharing = useSetPartyPlanSharing(planId);
  const offline = useOfflineLock();

  return (
    <ShareLinkControl
      id={planId}
      title={name}
      shareToken={shareToken}
      buildUrl={(token) => buildPartyPlanShareUrl(siteOrigin, locale, token)}
      change={(action) => sharing.mutateAsync(action)}
      saving={sharing.isPending}
      locked={offline.locked}
      lockedLabel={offline.label}
      messages={{
        shareLink: t("shareLink"),
        shareLinkField: t("shareLinkField"),
        share: t("share"),
        resetLink: t("resetLink"),
        confirmUnshare: t("confirmUnshare"),
        confirmReset: t("confirmReset"),
        sharingFailed: t("sharingFailed"),
        signInPrompt: t.rich("signInToShare", {
          link: (chunks) => (
            <Link href="/account" className="underline">
              {chunks}
            </Link>
          ),
        }),
      }}
    />
  );
}
