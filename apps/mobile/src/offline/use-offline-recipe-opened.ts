// Spec 0114 AC-15: one `offline_recipe_opened` per recipe screen open, sent
// when the screen's first render with recipe data happens while offline.
// Going offline while a recipe is already open sends nothing. PostHog queues
// the event until the app is online.
import { useEffect, useRef } from "react";
import { Platform } from "react-native";
import { buildOfflineRecipeOpenedEvent, offlineRecipeSource } from "@bartendingapp/shared";

import { track } from "@/analytics/posthog-client";

import { keepSetRecentIds } from "./keep-set";

export interface OfflineRecipeOpenedInput {
  readonly recipeId: string;
  /** Whether the screen has a recipe to show now. */
  readonly hasRecipe: boolean;
  readonly online: boolean;
  /** The shown copy is a saved one in another locale (AC-11). */
  readonly localeFallback: boolean;
}

export function useOfflineRecipeOpened({
  recipeId,
  hasRecipe,
  online,
  localeFallback,
}: OfflineRecipeOpenedInput): void {
  // Decided once, at the first render with data, whichever way it goes.
  const decided = useRef(false);

  useEffect(() => {
    if (decided.current || !hasRecipe) return;
    decided.current = true;
    if (online || (Platform.OS !== "ios" && Platform.OS !== "android")) return;
    const event = buildOfflineRecipeOpenedEvent({
      recipe_id: recipeId,
      source: offlineRecipeSource(recipeId, keepSetRecentIds()),
      locale_fallback: localeFallback,
      platform: Platform.OS,
    });
    track(event.name, event.properties);
  }, [recipeId, hasRecipe, online, localeFallback]);
}
