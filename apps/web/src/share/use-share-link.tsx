"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { isShareAbort, pickShareMethod, type RecipeShareMethod } from "@bartendingapp/shared";

// Spec 0071 AC-2 to AC-4, reused by spec 0073 AC-7: share a link through the
// system share sheet where navigator.share exists, else copy it. Nothing is
// awaited before navigator.share or the clipboard write, because browsers
// allow both only during the click's user gesture.

const COPIED_VISIBLE_MS = 3000;

export type ShareNotice = "none" | "copied" | "manual";

export interface UseShareLinkOptions {
  url: string;
  title: string;
  /** Called once the link was shared or copied. */
  onShared?: (method: RecipeShareMethod) => void;
}

export function useShareLink({ url, title, onShared }: UseShareLinkOptions) {
  const [notice, setNotice] = useState<ShareNotice>("none");
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearHideTimer = () => {
    if (hideTimer.current !== null) {
      clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
  };

  useEffect(() => clearHideTimer, []);

  const copyLink = () => {
    const write = navigator.clipboard?.writeText(url) ?? Promise.reject(new Error("no clipboard"));
    write.then(
      () => {
        clearHideTimer();
        setNotice("copied");
        hideTimer.current = setTimeout(() => setNotice("none"), COPIED_VISIBLE_MS);
        onShared?.("copy_link");
      },
      () => {
        clearHideTimer();
        setNotice("manual");
      },
    );
  };

  const share = () => {
    clearHideTimer();
    setNotice("none");

    if (pickShareMethod(typeof navigator.share === "function") === "copy_link") {
      copyLink();
      return;
    }

    navigator.share({ title, url }).then(
      () => onShared?.("native_sheet"),
      (error: unknown) => {
        // AC-4: a dismissed sheet is silent; anything else falls back to copying.
        if (!isShareAbort(error)) {
          copyLink();
        }
      },
    );
  };

  return { notice, share };
}

/** "Link copied", or the manual copy field with its text selected (spec 0071 AC-2, AC-3). */
export function ShareNoticeView({
  notice,
  url,
  align = "end",
}: {
  notice: ShareNotice;
  url: string;
  align?: "start" | "end";
}) {
  const t = useTranslations("recipe");
  const manualField = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (notice === "manual") {
      manualField.current?.select();
    }
  }, [notice]);

  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex max-w-80 flex-col ${align === "end" ? "items-end" : "items-start"}`}
    >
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
            value={url}
            aria-label={t("shareLinkField")}
            onFocus={(event) => event.currentTarget.select()}
            className="w-full rounded-small border border-border bg-bg px-two py-one text-body-small text-text"
          />
        </div>
      )}
    </div>
  );
}
