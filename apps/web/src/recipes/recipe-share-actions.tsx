"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import {
  buildRecipePrintedEvent,
  buildRecipeSharedEvent,
  isShareAbort,
  pickShareMethod,
  type RecipeShareMethod,
} from "@bartendingapp/shared";
import { track } from "@/analytics/posthog-client";

// Spec 0071: the Share and Print icons on the recipe hero (AC-1 to AC-4,
// AC-6, AC-12). The share URL arrives as a prop, built on the server, so
// nothing is awaited before navigator.share or the clipboard write: browsers
// allow both only during the click's user gesture.

const COPIED_VISIBLE_MS = 3000;

type Notice = "none" | "copied" | "manual";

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
  const [notice, setNotice] = useState<Notice>("none");
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const manualField = useRef<HTMLInputElement>(null);

  const clearHideTimer = () => {
    if (hideTimer.current !== null) {
      clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
  };

  useEffect(() => clearHideTimer, []);

  // AC-3: the manual copy field arrives with its text already selected.
  useEffect(() => {
    if (notice === "manual") {
      manualField.current?.select();
    }
  }, [notice]);

  const showCopied = () => {
    clearHideTimer();
    setNotice("copied");
    hideTimer.current = setTimeout(() => setNotice("none"), COPIED_VISIBLE_MS);
  };

  const copyLink = () => {
    // Called with nothing awaited before it, so it still counts as the click.
    const write =
      navigator.clipboard?.writeText(shareUrl) ?? Promise.reject(new Error("no clipboard"));
    write.then(
      () => {
        showCopied();
        trackShared(recipeId, "copy_link");
      },
      () => {
        clearHideTimer();
        setNotice("manual");
      },
    );
  };

  const handleShare = () => {
    clearHideTimer();
    setNotice("none");

    const method = pickShareMethod(typeof navigator.share === "function");
    if (method === "copy_link") {
      copyLink();
      return;
    }

    navigator.share({ title: recipeName, url: shareUrl }).then(
      () => trackShared(recipeId, "native_sheet"),
      (error: unknown) => {
        // AC-4: a dismissed sheet is silent; anything else falls back to copying.
        if (!isShareAbort(error)) {
          copyLink();
        }
      },
    );
  };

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
      <div role="status" aria-live="polite" className="flex max-w-80 flex-col items-end">
        {notice === "copied" && (
          <p className="rounded-small bg-surface px-three py-two text-body-small text-text">
            {t("linkCopied")}
          </p>
        )}
        {notice === "manual" && (
          <div className="flex w-80 max-w-full flex-col gap-one rounded-small bg-surface p-three">
            <p className="text-body-small text-text">{t("copyFailed")}</p>
            <input
              ref={manualField}
              type="text"
              readOnly
              value={shareUrl}
              aria-label={t("shareLinkField")}
              onFocus={(event) => event.currentTarget.select()}
              className="w-full rounded-small border border-border bg-bg px-two py-one text-body-small text-text"
            />
          </div>
        )}
      </div>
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
