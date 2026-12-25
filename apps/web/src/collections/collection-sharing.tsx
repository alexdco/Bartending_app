"use client";

import { useLocale, useTranslations } from "next-intl";
import { buildCollectionShareUrl, type Locale } from "@bartendingapp/shared";
import { Link } from "@/i18n/navigation";
import { ShareLinkControl } from "@/share/share-link-control";
import { useSetCollectionSharing } from "./use-collections";

// Spec 0073 AC-7: the owner's "Share link" switch, Reset link, and Share,
// through the shared control (spec 0089 moved the body there unchanged).

export interface CollectionSharingProps {
  id: string;
  name: string;
  shareToken: string | null;
  /** The site origin, resolved on the server like the recipe share URL (spec 0071). */
  siteOrigin: string;
}

export function CollectionSharing({ id, name, shareToken, siteOrigin }: CollectionSharingProps) {
  const t = useTranslations("saved");
  // AC-7: the link carries the sharer's current locale.
  const locale = useLocale() as Locale;
  const sharing = useSetCollectionSharing(id);

  return (
    <ShareLinkControl
      id={id}
      title={name}
      shareToken={shareToken}
      buildUrl={(token) => buildCollectionShareUrl(siteOrigin, locale, token)}
      change={(action) => sharing.mutateAsync(action)}
      saving={sharing.isPending}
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
