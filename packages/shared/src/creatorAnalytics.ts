import type { AnalyticsEvent } from "./analytics";

/**
 * Spec 0110 AC-17: the creator page events. Each carries only the page's
 * public id, a recipe id, counts, or flags; never a display name or a user
 * id. Every builder picks its fields explicitly so a wider object can never
 * leak extra properties.
 */
export const CREATOR_EVENT_NAMES = {
  pageViewed: "creator_page_viewed",
  creditTapped: "creator_credit_tapped",
  visibilityChanged: "creator_page_visibility_changed",
} as const;

export interface CreatorPageViewedProperties {
  public_id: string;
  is_owner: boolean;
  recipe_count: number;
}

export interface CreatorCreditTappedProperties {
  recipe_id: string;
  public_id: string;
}

export interface CreatorPageVisibilityChangedProperties {
  hidden: boolean;
}

export function buildCreatorPageViewedEvent({
  public_id,
  is_owner,
  recipe_count,
}: CreatorPageViewedProperties): AnalyticsEvent<CreatorPageViewedProperties> {
  return {
    name: CREATOR_EVENT_NAMES.pageViewed,
    properties: { public_id, is_owner, recipe_count },
  };
}

export function buildCreatorCreditTappedEvent({
  recipe_id,
  public_id,
}: CreatorCreditTappedProperties): AnalyticsEvent<CreatorCreditTappedProperties> {
  return { name: CREATOR_EVENT_NAMES.creditTapped, properties: { recipe_id, public_id } };
}

export function buildCreatorPageVisibilityChangedEvent({
  hidden,
}: CreatorPageVisibilityChangedProperties): AnalyticsEvent<CreatorPageVisibilityChangedProperties> {
  return { name: CREATOR_EVENT_NAMES.visibilityChanged, properties: { hidden } };
}
