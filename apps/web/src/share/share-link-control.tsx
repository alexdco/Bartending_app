"use client";

import { useState, type ReactNode } from "react";
import { useSession } from "@/auth/use-session";
import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { Text } from "@/components/text";
import { ShareNoticeView, useShareLink } from "./use-share-link";

// The owner's "Share link" switch, Reset link, and Share, for anything with a
// read only link: collections (spec 0073 AC-7) and party plans (spec 0089
// AC-1). Strings, the current token, the URL, and the sharing change are
// passed in. Guests see a sign in prompt instead; the database rejects a
// guest anyway (sign_in_required), and that reply shows the same prompt.

export type ShareLinkAction = "enable" | "disable" | "reset";

/** Any explicit sharing result: collections and party plans both fit. */
export interface ShareLinkChangeResult {
  readonly ok: boolean;
  readonly error?: string;
}

export interface ShareLinkMessages {
  readonly shareLink: string;
  readonly shareLinkField: string;
  readonly share: string;
  readonly resetLink: string;
  readonly confirmUnshare: string;
  readonly confirmReset: string;
  readonly sharingFailed: string;
  /** The guest prompt, with its link to the account screen. */
  readonly signInPrompt: ReactNode;
}

export interface ShareLinkControlProps {
  /** Unique per page, for the switch's label id. */
  readonly id: string;
  /** The title handed to the system share sheet. */
  readonly title: string;
  readonly shareToken: string | null;
  readonly buildUrl: (token: string) => string;
  readonly change: (action: ShareLinkAction) => Promise<ShareLinkChangeResult>;
  readonly saving: boolean;
  readonly messages: ShareLinkMessages;
  /** Disables the switch and Reset link, e.g. while offline (spec 0089 AC-1). */
  readonly locked?: boolean;
  /** The accessible name for a locked control. */
  readonly lockedLabel?: string;
}

export function ShareLinkControl({
  id,
  title,
  shareToken,
  buildUrl,
  change,
  saving,
  messages,
  locked = false,
  lockedLabel,
}: ShareLinkControlProps) {
  const { isLinked, isLoading } = useSession();
  const [pendingOn, setPendingOn] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  const [signInRequired, setSignInRequired] = useState(false);

  if (isLoading) {
    return null;
  }

  if (!isLinked || signInRequired) {
    return (
      <Card>
        <Text variant="bodySmall">{messages.signInPrompt}</Text>
      </Card>
    );
  }

  const isOn = pendingOn ?? shareToken !== null;
  const disabled = saving || locked;

  const run = async (action: ShareLinkAction) => {
    setFailed(false);
    setPendingOn(action !== "disable");
    try {
      const result = await change(action);
      if (!result.ok) {
        if (result.error === "sign_in_required") {
          setSignInRequired(true);
        } else {
          setFailed(true);
        }
      }
    } catch (cause) {
      console.error("Sharing change failed", cause);
      setFailed(true);
    } finally {
      // Back to the cached token: the new one on success, the old one on failure.
      setPendingOn(null);
    }
  };

  const handleSwitch = () => {
    if (!isOn) {
      void run("enable");
    } else if (window.confirm(messages.confirmUnshare)) {
      void run("disable");
    }
  };

  const handleReset = () => {
    if (window.confirm(messages.confirmReset)) {
      void run("reset");
    }
  };

  const labelId = `share-switch-${id}`;

  return (
    <Card className="flex flex-col gap-three print:hidden">
      <div className="flex items-center justify-between gap-three">
        <Text variant="label" as="span" id={labelId}>
          {messages.shareLink}
        </Text>
        <button
          type="button"
          role="switch"
          aria-checked={isOn}
          aria-labelledby={locked && lockedLabel ? undefined : labelId}
          aria-label={locked ? lockedLabel : undefined}
          disabled={disabled}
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
          url={buildUrl(shareToken)}
          title={title}
          messages={messages}
          resetDisabled={disabled}
          resetLabel={locked ? lockedLabel : undefined}
          onReset={handleReset}
        />
      )}

      {failed && (
        <Text variant="bodySmall" className="text-danger" role="alert">
          {messages.sharingFailed}
        </Text>
      )}
    </Card>
  );
}

function SharedLink({
  url,
  title,
  messages,
  resetDisabled,
  resetLabel,
  onReset,
}: {
  url: string;
  title: string;
  messages: ShareLinkMessages;
  resetDisabled: boolean;
  resetLabel: string | undefined;
  onReset: () => void;
}) {
  const { notice, share } = useShareLink({ url, title });

  return (
    <div className="flex flex-col gap-two">
      <input
        type="text"
        readOnly
        value={url}
        aria-label={messages.shareLinkField}
        onFocus={(event) => event.currentTarget.select()}
        className="w-full rounded-small border border-border bg-bg px-two py-one text-body-small text-text"
      />
      <div className="flex flex-wrap gap-two">
        <Button onClick={share}>{messages.share}</Button>
        <Button
          variant="secondary"
          onClick={onReset}
          disabled={resetDisabled}
          aria-label={resetLabel}
        >
          {messages.resetLink}
        </Button>
      </div>
      <ShareNoticeView notice={notice} url={url} align="start" />
    </div>
  );
}
