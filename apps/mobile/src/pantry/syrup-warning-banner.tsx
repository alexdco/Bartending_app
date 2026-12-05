import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  buildSyrupRemovedFromWarningEvent,
  pastWindowSyrups,
  type PantryItem,
  type PastWindowSyrup,
} from "@bartendingapp/shared";
import { track } from "@/analytics/posthog-client";

import { Button } from "@/components/button";
import { Text } from "@/components/text";
import { Radii, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { SyrupStateIcon } from "./homemade-syrup-tracker";
import { useSetHomemadeBatch } from "./use-homemade-batch";
import { useRemovePantryItem } from "./use-pantry-mutations";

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
 * entry, so the error survives the entry unmounting. mutateAsync gives each
 * tap its own outcome.
 */
export function SyrupWarningBanner({ items, today }: SyrupWarningBannerProps) {
  const { t } = useTranslation();
  const theme = useTheme();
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
        const event = buildSyrupRemovedFromWarningEvent({ kind, platform: "mobile" });
        track(event.name, event.properties);
      }),
    );

  if (entries.length === 0) return null;

  return (
    <View style={[styles.banner, { borderColor: theme.danger, backgroundColor: theme.surface }]}>
      <View style={styles.title}>
        <SyrupStateIcon state="past" color={theme.danger} />
        <Text variant="subheading" accessibilityRole="header">
          {t("homemadeSyrup.banner.title")}
        </Text>
      </View>
      {entries.map((entry) => {
        const { item, freshness } = entry;
        const pending = inFlight.has(item.ingredientId);
        const failure = failures[item.ingredientId];
        return (
          <View key={item.ingredientId} style={styles.entry}>
            <Text variant="body">
              {t("homemadeSyrup.banner.entry", {
                name: item.name,
                age: t("homemadeSyrup.madeAgo", { count: freshness.ageDays }),
                window: t("homemadeSyrup.window", { count: freshness.windowDays }),
              })}
            </Text>
            <View style={styles.actions}>
              <Button
                disabled={pending}
                accessibilityLabel={t("homemadeSyrup.banner.freshBatchLabel", { name: item.name })}
                onPress={() => freshBatch(entry)}
              >
                {t("homemadeSyrup.banner.freshBatch")}
              </Button>
              <Button
                variant="secondary"
                disabled={pending}
                accessibilityLabel={t("homemadeSyrup.banner.removeLabel", { name: item.name })}
                onPress={() => remove(entry)}
              >
                {t("common.remove")}
              </Button>
            </View>
            {failure && (
              <Text
                variant="bodySmall"
                accessibilityLiveRegion="polite"
                style={{ color: theme.danger }}
              >
                {failure === "fresh_batch"
                  ? t("homemadeSyrup.banner.freshBatchFailed")
                  : t("homemadeSyrup.banner.removeFailed")}
              </Text>
            )}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    gap: Spacing.three,
    borderWidth: 2,
    borderRadius: Radii.medium,
    padding: Spacing.three,
  },
  title: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.one,
  },
  entry: {
    gap: Spacing.one,
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.two,
  },
});
