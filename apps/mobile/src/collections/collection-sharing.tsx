import { useTranslation } from "react-i18next";
import { buildCollectionShareUrl } from "@bartendingapp/shared";

import { useActiveLocale } from "@/i18n";
import { ShareLinkControl } from "@/share/share-link-control";
import { useSetCollectionSharing } from "./use-collections";

// Spec 0073 AC-7: the owner's "Share link" switch, Reset link, and Share,
// through the shared control (spec 0089 moved the body there unchanged).

export interface CollectionSharingProps {
  id: string;
  name: string;
  shareToken: string | null;
}

export function CollectionSharing({ id, name, shareToken }: CollectionSharingProps) {
  const { t } = useTranslation();
  // AC-7: the link carries the sharer's current locale.
  const locale = useActiveLocale();
  const sharing = useSetCollectionSharing(id);

  return (
    <ShareLinkControl
      title={name}
      shareToken={shareToken}
      buildUrl={(siteUrl, token) => buildCollectionShareUrl(siteUrl, locale, token)}
      change={(action) => sharing.mutateAsync(action)}
      saving={sharing.isPending}
      messages={{
        shareLink: t("saved.shareLink"),
        share: t("saved.share"),
        resetLink: t("saved.resetLink"),
        confirmUnshare: t("saved.confirmUnshare"),
        confirmReset: t("saved.confirmReset"),
        turnOff: t("saved.turnOff"),
        cancel: t("common.cancel"),
        sharingFailed: t("saved.sharingFailed"),
        signInToShare: t("saved.signInToShare"),
      }}
    />
  );
}
