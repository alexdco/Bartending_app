import { buildDrinkIdeaOpenedEvent, type DrinkIdeaVersion } from "@bartendingapp/shared";
import { track } from "@/analytics/posthog-client";

/** Spec 0097 AC-17: a matched drink idea card was opened. */
export function openDrinkIdea(recipeId: string, version: DrinkIdeaVersion): void {
  const event = buildDrinkIdeaOpenedEvent({ recipeId, version, platform: "mobile" });
  track(event.name, event.properties);
}
