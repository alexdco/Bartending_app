import { Platform, Share } from "react-native";
import { useTranslation } from "react-i18next";
import {
  buildNativeSharePayload,
  creatorPagePath,
  resolveMobileSiteUrl,
} from "@bartendingapp/shared";

import { Button } from "@/components/button";
import { useActiveLocale } from "@/i18n";

// Spec 0110 AC-15: the native share sheet, the recipe share pattern. Read
// with the literal expression, because Expo only inlines literal
// EXPO_PUBLIC_ references.
const SITE_URL = resolveMobileSiteUrl(process.env.EXPO_PUBLIC_SITE_URL);

export function CreatorShareButton({ publicId, title }: { publicId: string; title: string }) {
  const { t } = useTranslation();
  const locale = useActiveLocale();

  // With no site URL there's nothing to link to, so no button.
  if (SITE_URL === null) return null;
  const url = `${SITE_URL}${creatorPagePath(locale, publicId)}`;

  const handleShare = async () => {
    try {
      await Share.share(buildNativeSharePayload(Platform.OS, title, url));
    } catch (error) {
      // No UI for a failed sheet, as on the recipe page.
      console.warn("creator page share failed", error);
    }
  };

  return (
    <Button variant="secondary" onPress={handleShare}>
      {t("creators.shareLabel")}
    </Button>
  );
}
