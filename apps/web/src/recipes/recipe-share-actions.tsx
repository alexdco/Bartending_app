"use client";

import { useTranslations } from "next-intl";
import {
  buildRecipePrintedEvent,
  buildRecipeSharedEvent,
  type RecipeShareMethod,
} from "@bartendingapp/shared";
import { track } from "@/analytics/posthog-client";
import { ShareNoticeView, useShareLink } from "@/share/use-share-link";
import { useMocktail } from "./mocktail-context";
import { withMocktailQuery } from "./mocktail-query";

// Spec 0071: the Share and Print icons on the recipe hero (AC-1 to AC-4,
// AC-6, AC-12). The share URL arrives as a prop, built on the server, so
// nothing is awaited before navigator.share or the clipboard write: browsers
// allow both only during the click's user gesture.

export interface RecipeShareActionsProps {
  recipeId: string;
  recipeName: string;
  shareUrl: string;
}

const iconButtonClass =
  "flex h-11 w-11 items-center justify-center rounded-full bg-surface/90 text-text transition-colors hover:bg-surface";

function trackShared(recipeId: string, method: RecipeShareMethod) {
  const event = buildRecipeSharedEvent({ recipe_id: recipeId, method, platform: "web" });
  track(event.name, event.properties);
}

export function RecipeShareActions({ recipeId, recipeName, shareUrl }: RecipeShareActionsProps) {
  const t = useTranslations("recipe");
  const url = withMocktailQuery(shareUrl, useMocktail()?.enabled ?? false);
  const { notice, share: handleShare } = useShareLink({
    url,
    title: recipeName,
    onShared: (method) => trackShared(recipeId, method),
  });

  const handlePrint = () => {
    const event = buildRecipePrintedEvent({ recipe_id: recipeId });
    track(event.name, event.properties);
    window.print();
  };

  return (
    <div className="flex flex-col items-end gap-two print:hidden">
      <div className="flex items-center gap-two">
        <button
          type="button"
          aria-label={t("printLabel", { name: recipeName })}
          onClick={handlePrint}
          className={iconButtonClass}
        >
          <PrintIcon />
        </button>
        <button
          type="button"
          aria-label={t("shareLabel", { name: recipeName })}
          onClick={handleShare}
          className={iconButtonClass}
        >
          <ShareIcon />
        </button>
      </div>

      {/* One polite live region for both notices (AC-2, AC-3). */}
      <ShareNoticeView notice={notice} url={url} />
    </div>
  );
}

function ShareIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 15V3m0 0L7.5 7.5M12 3l4.5 4.5M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function PrintIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M7 9V3h10v6M7 18H5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M7 14h10v7H7v-7Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
