"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import {
  buildSyrupRemovedFromWarningEvent,
  pastWindowSyrups,
  type PantryItem,
  type PastWindowSyrup,
} from "@bartendingapp/shared";
import { track } from "@/analytics/posthog-client";
import { Button } from "@/components/button";
import { Text } from "@/components/text";
import { SyrupStateIcon } from "./homemade-syrup-tracker";
import { useSetHomemadeBatch } from "./use-homemade-batch";
import { useRemovePantryItem } from "./use-pantry-mutations";
import { useOfflineLock } from "@/offline/use-is-offline";

type BannerAction = "fresh_batch" | "remove";

export interface SyrupWarningBannerProps {
  /** The same fetched list the rows render, so it never names a hidden row (AC-15). */
  items: readonly PantryItem[];
  today: string;
}

/**
 * Spec 0082 AC-5 to AC-7: names each tracked syrup past its safe window, most
 * overdue first, with a fresh batch and a remove action. Renders nothing when
 * no syrup is past its window; Use soon stays on the rows.
 *
 * Both actions are optimistic, so the entry leaves at once and comes back on a
 * rollback. The mutations and the per syrup failures live here, not in the
 * entry, so the error survives the entry unmounting and shows beside it when
 * it returns. mutateAsync gives each tap its own outcome.
 */
export function SyrupWarningBanner({ items, today }: SyrupWarningBannerProps) {
  const t = useTranslations("homemadeSyrup.banner");
  const headingId = useId();
  const setBatch = useSetHomemadeBatch();
  const removePantryItem = useRemovePantryItem();
  const [failures, setFailures] = useState<Readonly<Record<string, BannerAction>>>({});
  const [inFlight, setInFlight] = useState<ReadonlySet<string>>(new Set());
  const entries = pastWindowSyrups(items, today);

  const run = (ingredientId: string, action: BannerAction, write: () => Promise<unknown>) => {
    setFailures((current) =>
      Object.fromEntries(Object.entries(current).filter(([id]) => id !== ingredientId)),
    );
    setInFlight((current) => new Set([...current, ingredientId]));
    write()
      .catch(() => setFailures((current) => ({ ...current, [ingredientId]: action })))
      .finally(() =>
        setInFlight((current) => new Set([...current].filter((id) => id !== ingredientId))),
      );
  };

  const freshBatch = ({ item, kind, batch }: PastWindowSyrup<PantryItem>) =>
    run(item.ingredientId, "fresh_batch", () =>
      setBatch.mutateAsync({
        ingredientId: item.ingredientId,
        kind,
        madeOn: today,
        variant: batch.variant,
        action: "fresh_batch",
        surface: "banner",
      }),
    );

  const remove = ({ item, kind }: PastWindowSyrup<PantryItem>) =>
    run(item.ingredientId, "remove", () =>
      removePantryItem.mutateAsync({ ingredientId: item.ingredientId }).then(() => {
        // Spec 0082 AC-16: the banner fires this itself; the remove hook is unchanged.
        const event = buildSyrupRemovedFromWarningEvent({ kind, platform: "web" });
        track(event.name, event.properties);
      }),
    );

  if (entries.length === 0) return null;

  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-two rounded-medium border-2 border-danger bg-surface p-three"
    >
      <Text variant="subheading" as="h2" id={headingId} className="flex items-center gap-one">
        <span className="text-danger">
          <SyrupStateIcon state="past" />
        </span>
        {t("title")}
      </Text>
      <ul className="flex flex-col gap-three">
        {entries.map((entry) => (
          <BannerEntry
            key={entry.item.ingredientId}
            entry={entry}
            pending={inFlight.has(entry.item.ingredientId)}
            failure={failures[entry.item.ingredientId]}
            onFreshBatch={() => freshBatch(entry)}
            onRemove={() => remove(entry)}
          />
        ))}
      </ul>
    </section>
  );
}

interface BannerEntryProps {
  entry: PastWindowSyrup<PantryItem>;
  pending: boolean;
  failure: BannerAction | undefined;
  onFreshBatch: () => void;
  onRemove: () => void;
}

function BannerEntry({ entry, pending, failure, onFreshBatch, onRemove }: BannerEntryProps) {
  const t = useTranslations("homemadeSyrup.banner");
  const tCommon = useTranslations("common");
  const offline = useOfflineLock();
  const { item, freshness } = entry;

  return (
    <li className="flex flex-col gap-one">
      <Text variant="body" className="break-words">
        {t("entry", {
          name: item.name,
          ageDays: freshness.ageDays,
          windowDays: freshness.windowDays,
        })}
      </Text>
      <div className="flex flex-wrap gap-two">
        <Button
          variant="primary"
          disabled={pending || offline.locked}
          aria-label={offline.label ?? t("freshBatchLabel", { name: item.name })}
          onClick={onFreshBatch}
        >
          {t("freshBatch")}
        </Button>
        <Button
          variant="secondary"
          disabled={pending || offline.locked}
          aria-label={offline.label ?? t("removeLabel", { name: item.name })}
          onClick={onRemove}
        >
          {tCommon("remove")}
        </Button>
      </div>
      {failure && (
        <Text variant="bodySmall" className="text-danger" role="alert">
          {failure === "fresh_batch" ? t("freshBatchFailed") : t("removeFailed")}
        </Text>
      )}
    </li>
  );
}
