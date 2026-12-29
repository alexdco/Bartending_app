"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/button";
import { ShareNoticeView, useShareLink } from "@/share/use-share-link";

/**
 * Spec 0110 AC-15: Web Share with a copy link fallback, the recipe share
 * pattern. The URL arrives built on the server, so nothing is awaited inside
 * the click's user gesture.
 */
export function CreatorShareAction({ shareUrl, title }: { shareUrl: string; title: string }) {
  const t = useTranslations("creators");
  const { notice, share } = useShareLink({ url: shareUrl, title });

  return (
    <div className="flex flex-col items-end gap-two">
      <Button variant="secondary" onClick={share}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M12 15V3m0 0L7.5 7.5M12 3l4.5 4.5M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        {t("shareLabel")}
      </Button>
      <ShareNoticeView notice={notice} url={shareUrl} />
    </div>
  );
}
