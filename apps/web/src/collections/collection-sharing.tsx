"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { buildCollectionShareUrl, type Locale, type SharingAction } from "@bartendingapp/shared";
import { useSession } from "@/auth/use-session";
import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { Text } from "@/components/text";
import { Link } from "@/i18n/navigation";
import { ShareNoticeView, useShareLink } from "@/share/use-share-link";
import { useSetCollectionSharing } from "./use-collections";

// Spec 0073 AC-7: the owner's "Share link" switch, Reset link, and Share.
// Guests see a sign in prompt instead; the database rejects a guest anyway
// (sign_in_required), and that reply shows the same prompt.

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
  const { isLinked, isLoading } = useSession();
  const sharing = useSetCollectionSharing(id);
  const [pendingOn, setPendingOn] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  const [signInRequired, setSignInRequired] = useState(false);

  if (isLoading) {
    return null;
  }

  if (!isLinked || signInRequired) {
    return (
      <Card>
        <Text variant="bodySmall">
          {t.rich("signInToShare", {
            link: (chunks) => (
              <Link href="/account" className="underline">
                {chunks}
              </Link>
            ),
          })}
        </Text>
      </Card>
    );
  }

  const saving = sharing.isPending;
  const isOn = pendingOn ?? shareToken !== null;

  const change = async (action: SharingAction) => {
    setFailed(false);
    setPendingOn(action !== "disable");
    try {
      const result = await sharing.mutateAsync(action);
      if (!result.ok) {
        if (result.error === "sign_in_required") {
          setSignInRequired(true);
        } else {
          setFailed(true);
        }
      }
    } catch (cause) {
      console.error("Collection sharing change failed", cause);
      setFailed(true);
    } finally {
      // Back to the cached token: the new one on success, the old one on failure.
      setPendingOn(null);
    }
  };

  const handleSwitch = () => {
    if (!isOn) {
      void change("enable");
    } else if (window.confirm(t("confirmUnshare"))) {
      void change("disable");
    }
  };

  const handleReset = () => {
    if (window.confirm(t("confirmReset"))) {
      void change("reset");
    }
  };

  return (
    <Card className="flex flex-col gap-three">
      <div className="flex items-center justify-between gap-three">
        <Text variant="label" as="span" id={`share-switch-${id}`}>
          {t("shareLink")}
        </Text>
        <button
          type="button"
          role="switch"
          aria-checked={isOn}
          aria-labelledby={`share-switch-${id}`}
          disabled={saving}
          onClick={handleSwitch}
          className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
            isOn ? "bg-accent" : "bg-border"
          }`}
        >
          <span
            aria-hidden="true"
            className={`inline-block h-5 w-5 rounded-full bg-surface shadow transition-transform ${
              isOn ? "translate-x-6" : "translate-x-1"
            }`}
          />
        </button>
      </div>

      {isOn && shareToken !== null && (
        <SharedLink
          url={buildCollectionShareUrl(siteOrigin, locale, shareToken)}
          name={name}
          resetDisabled={saving}
          onReset={handleReset}
        />
      )}

      {failed && (
        <Text variant="bodySmall" className="text-danger" role="alert">
          {t("sharingFailed")}
        </Text>
      )}
    </Card>
  );
}

function SharedLink({
  url,
  name,
  resetDisabled,
  onReset,
}: {
  url: string;
  name: string;
  resetDisabled: boolean;
  onReset: () => void;
}) {
  const t = useTranslations("saved");
  const { notice, share } = useShareLink({ url, title: name });

  return (
    <div className="flex flex-col gap-two">
      <input
        type="text"
        readOnly
        value={url}
        aria-label={t("shareLinkField")}
        onFocus={(event) => event.currentTarget.select()}
        className="w-full rounded-small border border-border bg-bg px-two py-one text-body-small text-text"
      />
      <div className="flex flex-wrap gap-two">
        <Button onClick={share}>{t("share")}</Button>
        <Button variant="secondary" onClick={onReset} disabled={resetDisabled}>
          {t("resetLink")}
        </Button>
      </div>
      <ShareNoticeView notice={notice} url={url} align="start" />
    </div>
  );
}
