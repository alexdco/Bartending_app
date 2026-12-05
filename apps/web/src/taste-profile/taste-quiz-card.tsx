"use client";

import { useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { Card } from "@/components/card";
import { LinkButton } from "@/components/link-button";
import { Text } from "@/components/text";
import {
  readTasteQuizCardDismissed,
  subscribeTasteQuizCardDismissed,
  writeTasteQuizCardDismissed,
} from "./taste-quiz-card-storage";
import { useTasteEventContext, useTasteProfileState } from "./use-taste-profile";
import { track } from "@/analytics/posthog-client";
import { buildTasteQuizCardDismissedEvent } from "@bartendingapp/shared";

/**
 * Spec 0081 AC-7: "Tell us what you like", only for a user confirmed to have
 * no profile who has not dismissed it on this device. Never while the
 * profile loads or has failed, and never in the server render.
 */
export function TasteQuizCard() {
  const t = useTranslations("tasteProfile");
  const { status } = useTasteProfileState();
  const eventContext = useTasteEventContext();
  const dismissed = useSyncExternalStore(
    subscribeTasteQuizCardDismissed,
    readTasteQuizCardDismissed,
    () => true,
  );

  // AC-22: one event per dismissal. The flag flips at once, so a second tap
  // landing before the card unmounts finds it set and sends nothing.
  const dismiss = () => {
    if (readTasteQuizCardDismissed()) return;
    writeTasteQuizCardDismissed();
    const event = buildTasteQuizCardDismissedEvent(eventContext);
    track(event.name, event.properties);
  };

  if (status !== "none" || dismissed) {
    return null;
  }

  return (
    <section className="px-six" aria-labelledby="taste-quiz-card-title">
      <Card className="flex items-start justify-between gap-four">
        <div className="flex min-w-0 flex-col items-start gap-two">
          <Text variant="heading" as="h2" id="taste-quiz-card-title">
            {t("cardTitle")}
          </Text>
          <Text muted>{t("cardDescription")}</Text>
          <LinkButton href="/taste-profile">{t("cardAction")}</LinkButton>
        </div>
        <button
          type="button"
          aria-label={t("cardDismiss")}
          onClick={dismiss}
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-heading leading-none text-text-muted hover:bg-surface-selected focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          <span aria-hidden="true">×</span>
        </button>
      </Card>
    </section>
  );
}
