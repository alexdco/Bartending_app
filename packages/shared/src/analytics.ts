import type { SearchSort } from "./recipes";
import type { SyrupKind, SyrupVariant } from "./homemadeSyrup";
import type { RecipeShareMethod } from "./recipeShare";
import type { UserGear } from "./gear";
import { mocktailCounts, type MocktailVersion } from "./mocktailVersion";
import type { StrengthState } from "./strength";
import type { RecipeVersionOrigin, SaveRecipeVersionInput } from "./recipeVersions";
import type { Locale } from "./locale";
import type { DrinkIdeaVersion } from "./drinkIdeas";
import type { GuidedSource, GuidedTimer } from "./guidedMode";
import type { StarterKitBudget } from "./priceTier";

export const ANALYTICS_EVENT_NAMES = {
  searchPerformed: "search_performed",
  pantryItemAdded: "pantry_item_added",
  drinkIdeaGenerated: "drink_idea_generated",
  recipeFavorited: "recipe_favorited",
  quizSourceLinkClicked: "quiz_source_link_clicked",
  searchSortChanged: "search_sort_changed",
  recipeSubmissionSaved: "recipe_submission_saved",
  recipeSubmissionWithdrawn: "recipe_submission_withdrawn",
  recipeSubmissionFormOpened: "recipe_submission_form_opened",
  substitutesShown: "substitutes_shown",
  homeSwapsShown: "home_swaps_shown",
  homeSwapsOpened: "home_swaps_opened",
  unlockIngredientAddedToList: "unlock_ingredient_added_to_list",
  unlockIngredientMarkedOwned: "unlock_ingredient_marked_owned",
  unlockIngredientDismissed: "unlock_ingredient_dismissed",
  unlockIngredientRestored: "unlock_ingredient_restored",
  recipeShared: "recipe_shared",
  recipePrinted: "recipe_printed",
  recipeLinkOpened: "recipe_link_opened",
  partyPlanCreated: "party_plan_created",
  partyPlanDrinkAdded: "party_plan_drink_added",
  partyListSent: "party_list_sent",
  partyPlanPrinted: "party_plan_printed",
  partyPlanShared: "party_plan_shared",
  collectionCreated: "collection_created",
  collectionRecipeAdded: "collection_recipe_added",
  collectionShared: "collection_shared",
  collectionCopied: "collection_copied",
  collectionReordered: "collection_reordered",
  shelfScanCompleted: "shelf_scan_completed",
  shelfScanItemsAdded: "shelf_scan_items_added",
  shelfScanFailed: "shelf_scan_failed",
  gearUpdated: "gear_updated",
  onlyMyGearToggled: "only_my_gear_toggled",
  mocktailToggled: "mocktail_toggled",
  mocktailAlternativePicked: "mocktail_alternative_picked",
  mocktailVersionFilterToggled: "mocktail_version_filter_toggled",
  partyDrinkMocktailToggled: "party_drink_mocktail_toggled",
  drinkIdeaOpened: "drink_idea_opened",
  starterKitViewed: "starter_kit_viewed",
  starterKitSizeChanged: "starter_kit_size_changed",
  starterKitAddedToList: "starter_kit_added_to_list",
  starterKitBudgetChanged: "starter_kit_budget_changed",
  starterBottlesCtaClicked: "starter_bottles_cta_clicked",
  strengthInfoOpened: "strength_info_opened",
  recipeNoteSaved: "recipe_note_saved",
  drinkLogged: "drink_logged",
  drinkOfTheDayOpened: "drink_of_the_day_opened",
  seasonalCollectionOpened: "seasonal_collection_opened",
  homemadeBatchSaved: "homemade_batch_saved",
  homemadeBatchUntracked: "homemade_batch_untracked",
  syrupWindowWarningShown: "syrup_window_warning_shown",
  syrupRemovedFromWarning: "syrup_removed_from_warning",
  syrupStorageLinkOpened: "syrup_storage_link_opened",
  recipeVersionSaved: "recipe_version_saved",
  recipeVersionDeleted: "recipe_version_deleted",
  recipeVersionSubmitOpened: "recipe_version_submit_opened",
  glossaryTermOpened: "glossary_term_opened",
  glossaryReadMoreClicked: "glossary_read_more_clicked",
  guidedModeOpened: "guided_mode_opened",
  guidedModeCompleted: "guided_mode_completed",
  guidedTimerStarted: "guided_timer_started",
  offlineRecipeOpened: "offline_recipe_opened",
  accountLinked: "account_linked",
  signedIn: "signed_in",
} as const;

export interface SearchPerformedProperties {
  query: string;
  result_count: number;
  /** Spec 0061 AC-13: the sort used for the page this event reports. */
  sort: SearchSort;
}

// Spec 0061 AC-13: a user (never a restore) changed the search sort.
export interface SearchSortChangedProperties {
  from: SearchSort;
  to: SearchSort;
  has_query: boolean;
}

export interface PantryItemAddedProperties {
  ingredient_id: string;
}

/** Spec 0070 AC-11: a catalog ingredient id and two integers, nothing about the user. */
export interface UnlockIngredientEventProperties {
  ingredient_id: string;
  unlock_count: number;
  /** 1 based position in the full ordered list of up to 20. */
  rank: number;
}

/** Spec 0093 AC-14: which control brought a hidden ingredient back. */
export type UnlockIngredientRestoredSource = "undo" | "hidden_list";

/** Spec 0093 AC-14: the count shown at tap time, null when none was shown. */
export interface UnlockIngredientRestoredProperties {
  ingredient_id: string;
  unlock_count: number | null;
  source: UnlockIngredientRestoredSource;
}

export type DrinkIdeaGeneratedSource = "matched" | "ai";

export interface DrinkIdeaGeneratedProperties {
  source: DrinkIdeaGeneratedSource;
  pantry_size: number;
  match_count?: number;
}

export interface RecipeFavoritedProperties {
  recipe_id: string;
  is_favorited: boolean;
}

// Spec 0042 AC-9: a quiz result screen source link (inline or "Read more").
export interface QuizSourceLinkClickedProperties {
  quiz_id: string;
  question_id: string;
  target_kind: "article" | "recipe";
  was_correct: boolean;
}

// Spec 0064: ids and flags only, never recipe text or names (invariant 8).
export interface RecipeSubmissionSavedProperties {
  is_resubmit: boolean;
  has_photo: boolean;
  locale: string;
}

export type RecipeSubmissionWithdrawnProperties = Record<string, never>;

export type RecipeSubmissionFormEntry = "menu" | "search";

export interface RecipeSubmissionFormOpenedProperties {
  entry: RecipeSubmissionFormEntry;
}

/** The submit form's `from` param: `search` from the search prompt, anything else counts as `menu`. */
export function parseRecipeSubmissionFormEntry(
  from: string | null | undefined,
): RecipeSubmissionFormEntry {
  return from === "search" ? "search" : "menu";
}

export function buildRecipeSubmissionSavedEvent(
  properties: RecipeSubmissionSavedProperties,
): AnalyticsEvent<RecipeSubmissionSavedProperties> {
  return { name: ANALYTICS_EVENT_NAMES.recipeSubmissionSaved, properties };
}

export function buildRecipeSubmissionWithdrawnEvent(): AnalyticsEvent<RecipeSubmissionWithdrawnProperties> {
  return { name: ANALYTICS_EVENT_NAMES.recipeSubmissionWithdrawn, properties: {} };
}

export function buildRecipeSubmissionFormOpenedEvent(
  properties: RecipeSubmissionFormOpenedProperties,
): AnalyticsEvent<RecipeSubmissionFormOpenedProperties> {
  return { name: ANALYTICS_EVENT_NAMES.recipeSubmissionFormOpened, properties };
}

export interface AnalyticsEvent<Properties> {
  name: string;
  properties: Properties;
}

export function buildSearchPerformedEvent(
  properties: SearchPerformedProperties,
): AnalyticsEvent<SearchPerformedProperties> {
  return { name: ANALYTICS_EVENT_NAMES.searchPerformed, properties };
}

export function buildSearchSortChangedEvent(
  properties: SearchSortChangedProperties,
): AnalyticsEvent<SearchSortChangedProperties> {
  return { name: ANALYTICS_EVENT_NAMES.searchSortChanged, properties };
}

export function buildPantryItemAddedEvent(
  properties: PantryItemAddedProperties,
): AnalyticsEvent<PantryItemAddedProperties> {
  return { name: ANALYTICS_EVENT_NAMES.pantryItemAdded, properties };
}

// Picks the three fields explicitly so a wider object can never leak extra properties.
const unlockEventProperties = ({
  ingredient_id,
  unlock_count,
  rank,
}: UnlockIngredientEventProperties): UnlockIngredientEventProperties => ({
  ingredient_id,
  unlock_count,
  rank,
});

export function buildUnlockIngredientAddedToListEvent(
  properties: UnlockIngredientEventProperties,
): AnalyticsEvent<UnlockIngredientEventProperties> {
  return {
    name: ANALYTICS_EVENT_NAMES.unlockIngredientAddedToList,
    properties: unlockEventProperties(properties),
  };
}

export function buildUnlockIngredientMarkedOwnedEvent(
  properties: UnlockIngredientEventProperties,
): AnalyticsEvent<UnlockIngredientEventProperties> {
  return {
    name: ANALYTICS_EVENT_NAMES.unlockIngredientMarkedOwned,
    properties: unlockEventProperties(properties),
  };
}

/** Spec 0093 AC-14: the same three fields as the 0070 events. */
export function buildUnlockIngredientDismissedEvent(
  properties: UnlockIngredientEventProperties,
): AnalyticsEvent<UnlockIngredientEventProperties> {
  return {
    name: ANALYTICS_EVENT_NAMES.unlockIngredientDismissed,
    properties: unlockEventProperties(properties),
  };
}

// Picks the three fields explicitly so a wider object can never leak extra properties.
export function buildUnlockIngredientRestoredEvent({
  ingredient_id,
  unlock_count,
  source,
}: UnlockIngredientRestoredProperties): AnalyticsEvent<UnlockIngredientRestoredProperties> {
  return {
    name: ANALYTICS_EVENT_NAMES.unlockIngredientRestored,
    properties: { ingredient_id, unlock_count, source },
  };
}

export function buildDrinkIdeaGeneratedEvent(
  properties: DrinkIdeaGeneratedProperties,
): AnalyticsEvent<DrinkIdeaGeneratedProperties> {
  return { name: ANALYTICS_EVENT_NAMES.drinkIdeaGenerated, properties };
}

export function buildRecipeFavoritedEvent(
  properties: RecipeFavoritedProperties,
): AnalyticsEvent<RecipeFavoritedProperties> {
  return { name: ANALYTICS_EVENT_NAMES.recipeFavorited, properties };
}

export function buildQuizSourceLinkClickedEvent(
  properties: QuizSourceLinkClickedProperties,
): AnalyticsEvent<QuizSourceLinkClickedProperties> {
  return { name: ANALYTICS_EVENT_NAMES.quizSourceLinkClicked, properties };
}

// Spec 0065 AC-12: one event per 86'd ingredient block the Quick Build banner shows.
export interface SubstitutesShownProperties {
  ingredient_id: string;
  shown_count: number;
  outcome: "shown" | "none_known" | "none_in_stock" | "not_reviewed";
  recipe_kind: "catalog" | "house";
  platform: string;
}

export function buildSubstitutesShownEvent(
  properties: SubstitutesShownProperties,
): AnalyticsEvent<SubstitutesShownProperties> {
  return { name: ANALYTICS_EVENT_NAMES.substitutesShown, properties };
}

// Spec 0111 AC-11: counts and an ingredient id only, nothing about the user or their pantry.
export interface HomeSwapsShownProperties {
  /** Lines rendering an open swap block when the event fires. */
  lines_with_swaps: number;
  /** Of those, lines listing at least one swap in the pantry. */
  owned_swap_lines: number;
  mocktail_mode: boolean;
  /** The same value each app sends with substitutes_shown. */
  platform: string;
}

export interface HomeSwapsOpenedProperties {
  ingredient_id: string;
  platform: string;
}

/**
 * `home_swaps_shown` for the lines as rendered, or null when no open swap
 * block renders yet. The caller sends it once per mounted recipe page.
 */
export function homeSwapsShownEventFor({
  lines,
  mocktailMode,
  platform,
}: {
  readonly lines: readonly {
    readonly display: string;
    readonly picked: readonly { readonly owned: boolean }[];
  }[];
  readonly mocktailMode: boolean;
  readonly platform: string;
}): AnalyticsEvent<HomeSwapsShownProperties> | null {
  const open = lines.filter((line) => line.display === "open");
  if (open.length === 0) {
    return null;
  }
  return {
    name: ANALYTICS_EVENT_NAMES.homeSwapsShown,
    properties: {
      lines_with_swaps: open.length,
      owned_swap_lines: open.filter((line) => line.picked.some((swap) => swap.owned)).length,
      mocktail_mode: mocktailMode,
      platform,
    },
  };
}

export function buildHomeSwapsOpenedEvent({
  ingredientId,
  platform,
}: {
  readonly ingredientId: string;
  readonly platform: string;
}): AnalyticsEvent<HomeSwapsOpenedProperties> {
  return {
    name: ANALYTICS_EVENT_NAMES.homeSwapsOpened,
    properties: { ingredient_id: ingredientId, platform },
  };
}

// Spec 0071 AC-12: a recipe id, how it was shared, and the platform; nothing personal.
export interface RecipeSharedProperties {
  recipe_id: string;
  method: RecipeShareMethod;
  platform: "web" | "ios" | "android";
}

export interface RecipePrintedProperties {
  recipe_id: string;
}

// Both pick their fields explicitly so a wider object can never leak extra properties.
export function buildRecipeSharedEvent({
  recipe_id,
  method,
  platform,
}: RecipeSharedProperties): AnalyticsEvent<RecipeSharedProperties> {
  return { name: ANALYTICS_EVENT_NAMES.recipeShared, properties: { recipe_id, method, platform } };
}

export function buildRecipePrintedEvent({
  recipe_id,
}: RecipePrintedProperties): AnalyticsEvent<RecipePrintedProperties> {
  return { name: ANALYTICS_EVENT_NAMES.recipePrinted, properties: { recipe_id } };
}

// Spec 0105 AC-11: a shared recipe link opened the mobile app. The link's
// recipe id and the platform; nothing personal.
export interface RecipeLinkOpenedProperties {
  recipe_id: string;
  platform: "ios" | "android";
}

export function buildRecipeLinkOpenedEvent({
  recipe_id,
  platform,
}: RecipeLinkOpenedProperties): AnalyticsEvent<RecipeLinkOpenedProperties> {
  return { name: ANALYTICS_EVENT_NAMES.recipeLinkOpened, properties: { recipe_id, platform } };
}

// Spec 0072 AC-18: party plan events never carry a plan name or any free
// text. Created and printed carry no properties; the others pick their one
// field explicitly so a wider object can never leak extra properties.
export type NoProperties = Record<string, never>;

export type PartyPlanDrinkAddedSource = "recipe_page" | "plan_search";

export interface PartyPlanDrinkAddedProperties {
  source: PartyPlanDrinkAddedSource;
}

export interface PartyListSentProperties {
  line_count: number;
}

export function buildPartyPlanCreatedEvent(): AnalyticsEvent<NoProperties> {
  return { name: ANALYTICS_EVENT_NAMES.partyPlanCreated, properties: {} };
}

export function buildPartyPlanDrinkAddedEvent({
  source,
}: PartyPlanDrinkAddedProperties): AnalyticsEvent<PartyPlanDrinkAddedProperties> {
  return { name: ANALYTICS_EVENT_NAMES.partyPlanDrinkAdded, properties: { source } };
}

export function buildPartyListSentEvent({
  line_count,
}: PartyListSentProperties): AnalyticsEvent<PartyListSentProperties> {
  return { name: ANALYTICS_EVENT_NAMES.partyListSent, properties: { line_count } };
}

// Spec 0089 AC-12: sharing events carry fixed values only, never a plan name,
// a share token, or any free text.

export type PartyPlanPrintedSource = "owner" | "shared";

export interface PartyPlanPrintedProperties {
  source: PartyPlanPrintedSource;
}

export interface PartyPlanSharedProperties {
  action: "enable" | "reset";
}

export function buildPartyPlanPrintedEvent({
  source,
}: PartyPlanPrintedProperties): AnalyticsEvent<PartyPlanPrintedProperties> {
  return { name: ANALYTICS_EVENT_NAMES.partyPlanPrinted, properties: { source } };
}

export function buildPartyPlanSharedEvent({
  action,
}: PartyPlanSharedProperties): AnalyticsEvent<PartyPlanSharedProperties> {
  return { name: ANALYTICS_EVENT_NAMES.partyPlanShared, properties: { action } };
}

// Spec 0073 AC-14: collection events never carry a collection name, a share
// token, or any free text. Each builder picks its one field explicitly.

export type CollectionRecipeAddedSource = "recipe_page" | "new_in_chooser";

export interface CollectionRecipeAddedProperties {
  source: CollectionRecipeAddedSource;
}

export interface CollectionSharedProperties {
  action: "enable" | "reset";
}

export interface CollectionCopiedProperties {
  recipe_count: number;
}

export function buildCollectionCreatedEvent(): AnalyticsEvent<NoProperties> {
  return { name: ANALYTICS_EVENT_NAMES.collectionCreated, properties: {} };
}

export function buildCollectionRecipeAddedEvent({
  source,
}: CollectionRecipeAddedProperties): AnalyticsEvent<CollectionRecipeAddedProperties> {
  return { name: ANALYTICS_EVENT_NAMES.collectionRecipeAdded, properties: { source } };
}

export function buildCollectionSharedEvent({
  action,
}: CollectionSharedProperties): AnalyticsEvent<CollectionSharedProperties> {
  return { name: ANALYTICS_EVENT_NAMES.collectionShared, properties: { action } };
}

export function buildCollectionCopiedEvent({
  recipe_count,
}: CollectionCopiedProperties): AnalyticsEvent<CollectionCopiedProperties> {
  return { name: ANALYTICS_EVENT_NAMES.collectionCopied, properties: { recipe_count } };
}

// Spec 0112 AC-11: one event when Done ends a Reorder session that saved at
// least one move. Counts and a method only, never a collection name, id, or
// drink names. A web keyboard drop counts as a drag; Move buttons and mobile
// screen reader actions count as buttons.

export type CollectionReorderMethod = "drag" | "buttons" | "mixed";

export interface CollectionReorderedProperties {
  move_count: number;
  method: CollectionReorderMethod;
}

export interface CollectionReorderMoves {
  readonly drag: number;
  readonly buttons: number;
}

/** Null when the session saved no move, so Done with nothing moved sends nothing. */
export function buildCollectionReorderedEvent({
  drag,
  buttons,
}: CollectionReorderMoves): AnalyticsEvent<CollectionReorderedProperties> | null {
  const move_count = drag + buttons;
  if (move_count <= 0) {
    return null;
  }
  const method: CollectionReorderMethod = buttons === 0 ? "drag" : drag === 0 ? "buttons" : "mixed";
  return { name: ANALYTICS_EVENT_NAMES.collectionReordered, properties: { move_count, method } };
}

// Spec 0074 AC-14: shelf scan events carry counts and a fixed reason only,
// never label text, ingredient names, or anything from the photo.

export interface ShelfScanCompletedProperties {
  matched: number;
  unmatched: number;
  in_pantry: number;
  hidden: number;
}

export interface ShelfScanItemsAddedProperties {
  added: number;
  mapped_from_unmatched: number;
}

export type ShelfScanFailedReason = "limit" | "error" | "bad_image" | "process_failed";

export interface ShelfScanFailedProperties {
  reason: ShelfScanFailedReason;
}

export function buildShelfScanCompletedEvent({
  matched,
  unmatched,
  in_pantry,
  hidden,
}: ShelfScanCompletedProperties): AnalyticsEvent<ShelfScanCompletedProperties> {
  return {
    name: ANALYTICS_EVENT_NAMES.shelfScanCompleted,
    properties: { matched, unmatched, in_pantry, hidden },
  };
}

export function buildShelfScanItemsAddedEvent({
  added,
  mapped_from_unmatched,
}: ShelfScanItemsAddedProperties): AnalyticsEvent<ShelfScanItemsAddedProperties> {
  return {
    name: ANALYTICS_EVENT_NAMES.shelfScanItemsAdded,
    properties: { added, mapped_from_unmatched },
  };
}

export function buildShelfScanFailedEvent({
  reason,
}: ShelfScanFailedProperties): AnalyticsEvent<ShelfScanFailedProperties> {
  return { name: ANALYTICS_EVENT_NAMES.shelfScanFailed, properties: { reason } };
}

// Spec 0075 AC-16: gear events carry counts and a fixed surface only, never
// which tools or glasses the user owns.

export interface GearUpdatedProperties {
  /** null when the tools group is unset (owns everything). */
  tools_count: number | null;
  /** null when the glassware group is unset (owns everything). */
  glass_families_count: number | null;
}

export type OnlyMyGearSurface = "search" | "drink_ideas" | "my_gear" | "empty_state";

export interface OnlyMyGearToggledProperties {
  enabled: boolean;
  surface: OnlyMyGearSurface;
}

type GearGroups = Pick<UserGear, "tools" | "glassFamilies">;

const sameGroup = (a: readonly string[] | null, b: readonly string[] | null): boolean =>
  a === null || b === null ? a === b : a.length === b.length && a.every((item) => b.includes(item));

export function buildGearUpdatedEvent({
  tools,
  glassFamilies,
}: GearGroups): AnalyticsEvent<GearUpdatedProperties> {
  return {
    name: ANALYTICS_EVENT_NAMES.gearUpdated,
    properties: {
      tools_count: tools === null ? null : tools.length,
      glass_families_count: glassFamilies === null ? null : glassFamilies.length,
    },
  };
}

/**
 * The `gear_updated` event for one settled save, or null when the save only
 * changed `only_my_gear` (that has its own event) or changed nothing.
 */
export function gearUpdatedEventFor(
  previous: GearGroups,
  saved: GearGroups,
): AnalyticsEvent<GearUpdatedProperties> | null {
  const changed =
    !sameGroup(previous.tools, saved.tools) ||
    !sameGroup(previous.glassFamilies, saved.glassFamilies);
  return changed ? buildGearUpdatedEvent(saved) : null;
}

export function buildOnlyMyGearToggledEvent({
  enabled,
  surface,
}: OnlyMyGearToggledProperties): AnalyticsEvent<OnlyMyGearToggledProperties> {
  return { name: ANALYTICS_EVENT_NAMES.onlyMyGearToggled, properties: { enabled, surface } };
}

// Spec 0076 AC-15: catalog ids, counts, and the app only, nothing about the user.

export type MocktailPlatform = "web" | "mobile";

export interface MocktailToggledProperties {
  recipe_id: string;
  enabled: boolean;
  fully_alcohol_free: boolean;
  swapped_count: number;
  /** Lines left alcoholic: "No good swap" and "Not checked yet" together. */
  no_swap_count: number;
  platform: MocktailPlatform;
}

export interface MocktailAlternativePickedProperties {
  recipe_id: string;
  /** The original line's ingredient. */
  ingredient_id: string;
  substitute_ingredient_id: string;
  platform: MocktailPlatform;
}

/**
 * `mocktail_toggled` for a flip of the switch. `version` is the mocktail
 * version with the picks in place at the flip, also when turning it off, so
 * the counts always describe the mocktail version (AC-15).
 */
export function buildMocktailToggledEvent({
  recipeId,
  enabled,
  version,
  platform,
}: {
  readonly recipeId: string;
  readonly enabled: boolean;
  readonly version: MocktailVersion;
  readonly platform: MocktailPlatform;
}): AnalyticsEvent<MocktailToggledProperties> {
  const counts = mocktailCounts(version);
  return {
    name: ANALYTICS_EVENT_NAMES.mocktailToggled,
    properties: {
      recipe_id: recipeId,
      enabled,
      fully_alcohol_free: counts.fullyAlcoholFree,
      swapped_count: counts.swappedCount,
      no_swap_count: counts.noSwapCount,
      platform,
    },
  };
}

/**
 * `mocktail_alternative_picked` when a pick changes a line's swap (AC-5,
 * AC-15). Null when the line is not swapped, the substitute is not one of its
 * options, or it is already the selected one, so re-picking sends nothing.
 */
export function mocktailAlternativePickedEventFor({
  recipeId,
  version,
  lineKey,
  substituteIngredientId,
  platform,
}: {
  readonly recipeId: string;
  readonly version: MocktailVersion;
  readonly lineKey: string;
  readonly substituteIngredientId: string;
  readonly platform: MocktailPlatform;
}): AnalyticsEvent<MocktailAlternativePickedProperties> | null {
  const line = version.lines.find((candidate) => candidate.lineKey === lineKey);
  if (
    !line ||
    line.kind !== "swapped" ||
    line.ingredientId === substituteIngredientId ||
    !line.alternatives.some((option) => option.substituteIngredientId === substituteIngredientId)
  ) {
    return null;
  }
  return {
    name: ANALYTICS_EVENT_NAMES.mocktailAlternativePicked,
    properties: {
      recipe_id: recipeId,
      ingredient_id: line.originalIngredientId,
      substitute_ingredient_id: substituteIngredientId,
      platform,
    },
  };
}

// Spec 0097 AC-17: the mocktail version events. Catalog ids, flags, and the
// app only, nothing about the user.

export interface MocktailVersionFilterToggledProperties {
  enabled: boolean;
  platform: MocktailPlatform;
}

/** `mocktail_version_filter_toggled` when the search chip is flipped. */
export function buildMocktailVersionFilterToggledEvent({
  enabled,
  platform,
}: MocktailVersionFilterToggledProperties): AnalyticsEvent<MocktailVersionFilterToggledProperties> {
  return {
    name: ANALYTICS_EVENT_NAMES.mocktailVersionFilterToggled,
    properties: { enabled, platform },
  };
}

/** Which control changed a party drink's `as_mocktail`. */
export type PartyDrinkMocktailSource = "card" | "add_to_party";

export interface PartyDrinkMocktailToggledProperties {
  recipe_id: string;
  enabled: boolean;
  source: PartyDrinkMocktailSource;
  platform: MocktailPlatform;
}

/**
 * `party_drink_mocktail_toggled` when `as_mocktail` changes: the card switch
 * and "Serve the original" (`card`), or an add to party that inserted the
 * mocktail version (`add_to_party`).
 */
export function buildPartyDrinkMocktailToggledEvent({
  recipeId,
  enabled,
  source,
  platform,
}: {
  readonly recipeId: string;
  readonly enabled: boolean;
  readonly source: PartyDrinkMocktailSource;
  readonly platform: MocktailPlatform;
}): AnalyticsEvent<PartyDrinkMocktailToggledProperties> {
  return {
    name: ANALYTICS_EVENT_NAMES.partyDrinkMocktailToggled,
    properties: { recipe_id: recipeId, enabled, source, platform },
  };
}

export interface DrinkIdeaOpenedProperties {
  recipe_id: string;
  version: DrinkIdeaVersion;
  platform: MocktailPlatform;
}

/** `drink_idea_opened` when a matched drink idea card is opened. */
export function buildDrinkIdeaOpenedEvent({
  recipeId,
  version,
  platform,
}: {
  readonly recipeId: string;
  readonly version: DrinkIdeaVersion;
  readonly platform: MocktailPlatform;
}): AnalyticsEvent<DrinkIdeaOpenedProperties> {
  return {
    name: ANALYTICS_EVENT_NAMES.drinkIdeaOpened,
    properties: { recipe_id: recipeId, version, platform },
  };
}

// Spec 0078 AC-12: the strength info panel opened. A recipe id, the state, and the platform.
export type StrengthInfoState = "full" | "drinks_only" | "insufficient" | "no_estimate";

export interface StrengthInfoOpenedProperties {
  recipe_id: string;
  state: StrengthInfoState;
  platform: "web" | "ios" | "android";
}

const STRENGTH_INFO_STATES: Readonly<Record<Exclude<StrengthState, "none">, StrengthInfoState>> = {
  full: "full",
  drinksOnly: "drinks_only",
  insufficient: "insufficient",
  noEstimate: "no_estimate",
};

/**
 * `strength_info_opened` when the panel opens (never on close). Null for the
 * `none` state, which renders no line and so no button.
 */
export function buildStrengthInfoOpenedEvent({
  recipeId,
  state,
  platform,
}: {
  readonly recipeId: string;
  readonly state: StrengthState;
  readonly platform: StrengthInfoOpenedProperties["platform"];
}): AnalyticsEvent<StrengthInfoOpenedProperties> | null {
  if (state === "none") {
    return null;
  }
  return {
    name: ANALYTICS_EVENT_NAMES.strengthInfoOpened,
    properties: { recipe_id: recipeId, state: STRENGTH_INFO_STATES[state], platform },
  };
}

// Spec 0077 AC-14: the starter kit events. Nothing about the user beyond these.
export type StarterKitMode = "bar" | "mocktail";
export type StarterKitPlatform = "web" | "mobile";

export interface StarterKitViewedProperties {
  kit_size: number;
  mode: StarterKitMode;
  owned_count: number;
  /** Rows shown; 0 in the "every drink" and "no drinks" states. */
  row_count: number;
  /** Spec 0107 AC-15: the price range choice; always `any` in the mocktail kit. */
  budget: StarterKitBudget;
  platform: StarterKitPlatform;
}

export interface StarterKitSizeChangedProperties {
  from_size: number;
  to_size: number;
  mode: StarterKitMode;
  budget: StarterKitBudget;
  platform: StarterKitPlatform;
}

export interface StarterKitAddedToListProperties {
  scope: "one" | "all";
  /** Set for "one", null for "all". */
  ingredient_id: string | null;
  rank: number | null;
  /** Ingredient ids sent. */
  count: number;
  mode: StarterKitMode;
  budget: StarterKitBudget;
  platform: StarterKitPlatform;
}

export function buildStarterKitViewedEvent({
  kit_size,
  mode,
  owned_count,
  row_count,
  budget,
  platform,
}: StarterKitViewedProperties): AnalyticsEvent<StarterKitViewedProperties> {
  return {
    name: ANALYTICS_EVENT_NAMES.starterKitViewed,
    properties: { kit_size, mode, owned_count, row_count, budget, platform },
  };
}

export function buildStarterKitSizeChangedEvent({
  from_size,
  to_size,
  mode,
  budget,
  platform,
}: StarterKitSizeChangedProperties): AnalyticsEvent<StarterKitSizeChangedProperties> {
  return {
    name: ANALYTICS_EVENT_NAMES.starterKitSizeChanged,
    properties: { from_size, to_size, mode, budget, platform },
  };
}

export function buildStarterKitAddedToListEvent({
  scope,
  ingredient_id,
  rank,
  count,
  mode,
  budget,
  platform,
}: StarterKitAddedToListProperties): AnalyticsEvent<StarterKitAddedToListProperties> {
  return {
    name: ANALYTICS_EVENT_NAMES.starterKitAddedToList,
    properties: {
      scope,
      ingredient_id: scope === "one" ? ingredient_id : null,
      rank: scope === "one" ? rank : null,
      count,
      mode,
      budget,
      platform,
    },
  };
}

// Spec 0107 AC-15: a press of the price range choice or the raise button only,
// never a hand edited URL. The choice exists only in the bar kit.
export interface StarterKitBudgetChangedProperties {
  from_budget: StarterKitBudget;
  to_budget: StarterKitBudget;
  source: "control" | "raise";
  mode: "bar";
  platform: StarterKitPlatform;
}

export function buildStarterKitBudgetChangedEvent({
  from_budget,
  to_budget,
  source,
  platform,
}: Omit<
  StarterKitBudgetChangedProperties,
  "mode"
>): AnalyticsEvent<StarterKitBudgetChangedProperties> {
  return {
    name: ANALYTICS_EVENT_NAMES.starterKitBudgetChanged,
    properties: { from_budget, to_budget, source, mode: "bar", platform },
  };
}

// Spec 0095 AC-6: a "Build yours from your bar" link on the public
// /best-starter-bottles page. Where on the page, and the platform; nothing else.
export interface StarterBottlesCtaClickedProperties {
  position: "top" | "bottom";
  platform: StarterKitPlatform;
}

export function buildStarterBottlesCtaClickedEvent({
  position,
  platform,
}: StarterBottlesCtaClickedProperties): AnalyticsEvent<StarterBottlesCtaClickedProperties> {
  return {
    name: ANALYTICS_EVENT_NAMES.starterBottlesCtaClicked,
    properties: { position, platform },
  };
}

// Spec 0079 AC-12: sent after the write succeeds. A recipe id and a fixed
// action or source only; never note text or a comment.

export interface RecipeNoteSavedProperties {
  action: "created" | "updated" | "deleted";
  recipe_id: string;
}

export function buildRecipeNoteSavedEvent({
  action,
  recipe_id,
}: RecipeNoteSavedProperties): AnalyticsEvent<RecipeNoteSavedProperties> {
  return { name: ANALYTICS_EVENT_NAMES.recipeNoteSaved, properties: { action, recipe_id } };
}

/** Where a make was logged from; `guided_mode` is the guided finish screen (spec 0103 AC-17). */
export type DrinkLoggedSource = "recipe_page" | "guided_mode";

export interface DrinkLoggedProperties {
  recipe_id: string;
  source: DrinkLoggedSource;
}

export function buildDrinkLoggedEvent({
  recipe_id,
  source,
}: DrinkLoggedProperties): AnalyticsEvent<DrinkLoggedProperties> {
  return { name: ANALYTICS_EVENT_NAMES.drinkLogged, properties: { recipe_id, source } };
}

// Spec 0080 AC-16: the daily card was tapped. Only the recipe id.
export interface DrinkOfTheDayOpenedProperties {
  recipe_id: string;
}

export function buildDrinkOfTheDayOpenedEvent({
  recipe_id,
}: DrinkOfTheDayOpenedProperties): AnalyticsEvent<DrinkOfTheDayOpenedProperties> {
  return { name: ANALYTICS_EVENT_NAMES.drinkOfTheDayOpened, properties: { recipe_id } };
}

/**
 * Spec 0080 AC-16: where a seasonal collection was opened from. The homepage
 * row's title (both apps) or a link on the web `/seasonal` index. Drink card
 * taps inside a row or page are ordinary recipe opens and send nothing here.
 */
export type SeasonalCollectionSource = "home_row" | "index";

export interface SeasonalCollectionOpenedProperties {
  slug: string;
  source: SeasonalCollectionSource;
}

export function buildSeasonalCollectionOpenedEvent({
  slug,
  source,
}: SeasonalCollectionOpenedProperties): AnalyticsEvent<SeasonalCollectionOpenedProperties> {
  return { name: ANALYTICS_EVENT_NAMES.seasonalCollectionOpened, properties: { slug, source } };
}

// Spec 0082 AC-16: homemade syrup tracker events. Kinds, variants, counts, and
// where the action came from; never an ingredient name or a date.
export type SyrupPlatform = "web" | "mobile";

export interface HomemadeBatchSavedProperties {
  kind: SyrupKind;
  variant: SyrupVariant;
  action: "set" | "edit" | "fresh_batch";
  surface: "row" | "banner";
  platform: SyrupPlatform;
}

export function buildHomemadeBatchSavedEvent({
  kind,
  variant,
  action,
  surface,
  platform,
}: HomemadeBatchSavedProperties): AnalyticsEvent<HomemadeBatchSavedProperties> {
  return {
    name: ANALYTICS_EVENT_NAMES.homemadeBatchSaved,
    properties: { kind, variant, action, surface, platform },
  };
}

export interface SyrupKindEventProperties {
  kind: SyrupKind;
  platform: SyrupPlatform;
}

export function buildHomemadeBatchUntrackedEvent({
  kind,
  platform,
}: SyrupKindEventProperties): AnalyticsEvent<SyrupKindEventProperties> {
  return { name: ANALYTICS_EVENT_NAMES.homemadeBatchUntracked, properties: { kind, platform } };
}

export function buildSyrupRemovedFromWarningEvent({
  kind,
  platform,
}: SyrupKindEventProperties): AnalyticsEvent<SyrupKindEventProperties> {
  return { name: ANALYTICS_EVENT_NAMES.syrupRemovedFromWarning, properties: { kind, platform } };
}

/** Spec 0098 AC-11: the date editor's "How long syrups keep" link was tapped. */
export function buildSyrupStorageLinkOpenedEvent({
  kind,
  platform,
}: SyrupKindEventProperties): AnalyticsEvent<SyrupKindEventProperties> {
  return { name: ANALYTICS_EVENT_NAMES.syrupStorageLinkOpened, properties: { kind, platform } };
}

export interface SyrupWindowWarningShownProperties {
  past_count: number;
  soon_count: number;
  platform: SyrupPlatform;
}

export function buildSyrupWindowWarningShownEvent({
  past_count,
  soon_count,
  platform,
}: SyrupWindowWarningShownProperties): AnalyticsEvent<SyrupWindowWarningShownProperties> {
  return {
    name: ANALYTICS_EVENT_NAMES.syrupWindowWarningShown,
    properties: { past_count, soon_count, platform },
  };
}

// Spec 0083 AC-22: recipe version events, sent after the write succeeds (the
// submit one when the user opens the submission form from a version). The
// original's id (null once it is gone), the origin, and counts; never the
// version name, a line's text, or the instructions.

export interface RecipeVersionSavedProperties {
  action: "created" | "updated";
  origin: RecipeVersionOrigin;
  recipe_id: string | null;
  line_count: number;
  free_text_line_count: number;
}

export function buildRecipeVersionSavedEvent({
  action,
  origin,
  recipe_id,
  line_count,
  free_text_line_count,
}: RecipeVersionSavedProperties): AnalyticsEvent<RecipeVersionSavedProperties> {
  return {
    name: ANALYTICS_EVENT_NAMES.recipeVersionSaved,
    properties: { action, origin, recipe_id, line_count, free_text_line_count },
  };
}

/**
 * The saved event for one successful save: a create sends no expected
 * `updatedAt`; a line with no picked ingredient is free text. The editor
 * sends an empty `recipeId` on an update whose original is gone.
 */
export function recipeVersionSavedEventFor(
  input: SaveRecipeVersionInput,
): AnalyticsEvent<RecipeVersionSavedProperties> {
  const lines = input.draft.lines;
  return buildRecipeVersionSavedEvent({
    action: input.expectedUpdatedAt === null ? "created" : "updated",
    origin: input.origin,
    recipe_id: input.recipeId === "" ? null : input.recipeId,
    line_count: lines.length,
    free_text_line_count: lines.filter((line) => line.ingredientId === null).length,
  });
}

export interface RecipeVersionDeletedProperties {
  recipe_id: string | null;
}

export function buildRecipeVersionDeletedEvent({
  recipe_id,
}: RecipeVersionDeletedProperties): AnalyticsEvent<RecipeVersionDeletedProperties> {
  return { name: ANALYTICS_EVENT_NAMES.recipeVersionDeleted, properties: { recipe_id } };
}

export interface RecipeVersionSubmitOpenedProperties {
  recipe_id: string | null;
  resubmit: boolean;
}

export function buildRecipeVersionSubmitOpenedEvent({
  recipe_id,
  resubmit,
}: RecipeVersionSubmitOpenedProperties): AnalyticsEvent<RecipeVersionSubmitOpenedProperties> {
  return {
    name: ANALYTICS_EVENT_NAMES.recipeVersionSubmitOpened,
    properties: { recipe_id, resubmit },
  };
}

// Spec 0084 AC-14: glossary term events. The term's slug, the text's locale,
// and where it was read; never the definition or the instruction text.

/** Where a glossary term was read: recipe instructions or a Learn article. */
export type GlossarySurface = "recipe" | "learn";

export interface GlossaryTermOpenedProperties {
  term_slug: string;
  /** The language the text is written in (AC-4), not the UI locale. */
  locale: Locale;
  surface: GlossarySurface;
}

/** Sent every time a term opens, by tap, click, or keyboard. */
export function buildGlossaryTermOpenedEvent({
  term_slug,
  locale,
  surface,
}: GlossaryTermOpenedProperties): AnalyticsEvent<GlossaryTermOpenedProperties> {
  return {
    name: ANALYTICS_EVENT_NAMES.glossaryTermOpened,
    properties: { term_slug, locale, surface },
  };
}

export interface GlossaryReadMoreClickedProperties {
  term_slug: string;
  surface: GlossarySurface;
}

export function buildGlossaryReadMoreClickedEvent({
  term_slug,
  surface,
}: GlossaryReadMoreClickedProperties): AnalyticsEvent<GlossaryReadMoreClickedProperties> {
  return {
    name: ANALYTICS_EVENT_NAMES.glossaryReadMoreClicked,
    properties: { term_slug, surface },
  };
}

// Spec 0103 AC-17: guided make it mode. Kinds, counts, seconds, and the
// catalog recipe id only; never step text, an ingredient name, or anything
// from a submission.

export type GuidedModeKind = "recipe" | "version" | "submission";
export type GuidedModeVariant = "original" | "mocktail";

/** What kind of guided session a source opens: a submission, a version, or a catalog recipe. */
export function guidedModeKind(source: Pick<GuidedSource, "kind" | "versionId">): GuidedModeKind {
  if (source.kind === "submission") return "submission";
  return source.versionId === null ? "recipe" : "version";
}

/** Whole seconds from the first screen of the session to the finish screen, never negative. */
export function guidedSecondsTaken(startedAtMs: number, finishedAtMs: number): number {
  return Math.max(0, Math.round((finishedAtMs - startedAtMs) / 1000));
}

/**
 * `recipe_id` is the catalog recipe's id (a version's original). It is left
 * out, not sent as null, for a submission or a version whose original is gone.
 */
export interface GuidedModeOpenedProperties {
  kind: GuidedModeKind;
  variant: GuidedModeVariant;
  resumed: boolean;
  step_count: number;
  recipe_id?: string;
}

export interface GuidedModeOpenedInput extends Omit<GuidedModeOpenedProperties, "recipe_id"> {
  recipe_id: string | null;
}

export function buildGuidedModeOpenedEvent({
  kind,
  variant,
  resumed,
  step_count,
  recipe_id,
}: GuidedModeOpenedInput): AnalyticsEvent<GuidedModeOpenedProperties> {
  return {
    name: ANALYTICS_EVENT_NAMES.guidedModeOpened,
    properties: {
      kind,
      variant,
      resumed,
      step_count,
      ...(recipe_id === null ? {} : { recipe_id }),
    },
  };
}

export interface GuidedModeCompletedProperties {
  kind: GuidedModeKind;
  step_count: number;
  seconds_taken: number;
  recipe_id?: string;
}

export interface GuidedModeCompletedInput extends Omit<GuidedModeCompletedProperties, "recipe_id"> {
  recipe_id: string | null;
}

export function buildGuidedModeCompletedEvent({
  kind,
  step_count,
  seconds_taken,
  recipe_id,
}: GuidedModeCompletedInput): AnalyticsEvent<GuidedModeCompletedProperties> {
  return {
    name: ANALYTICS_EVENT_NAMES.guidedModeCompleted,
    properties: {
      kind,
      step_count,
      seconds_taken,
      ...(recipe_id === null ? {} : { recipe_id }),
    },
  };
}

export type GuidedTimerStartedProperties = GuidedTimer;

export function buildGuidedTimerStartedEvent({
  method,
  seconds,
}: GuidedTimerStartedProperties): AnalyticsEvent<GuidedTimerStartedProperties> {
  return { name: ANALYTICS_EVENT_NAMES.guidedTimerStarted, properties: { method, seconds } };
}

/** Spec 0044 AC-12: how the user authenticated. No email, name, or token. */
export type AuthMethod = "email" | "google" | "apple";

export interface AuthMethodProperties {
  method: AuthMethod;
}

/** A guest became a real account (same user id). */
export function buildAccountLinkedEvent({
  method,
}: AuthMethodProperties): AnalyticsEvent<AuthMethodProperties> {
  return { name: ANALYTICS_EVENT_NAMES.accountLinked, properties: { method } };
}

/** An existing account signed in on this device. */
export function buildSignedInEvent({
  method,
}: AuthMethodProperties): AnalyticsEvent<AuthMethodProperties> {
  return { name: ANALYTICS_EVENT_NAMES.signedIn, properties: { method } };
}

/** Spec 0114 AC-15: why an offline recipe was saved on the phone. */
export type OfflineRecipeSource = "recent" | "favorite";

/** `recent` when the recipe is in recently viewed, else `favorite` (the keep set's other half). */
export const offlineRecipeSource = (
  recipeId: string,
  recentIds: readonly string[],
): OfflineRecipeSource => (recentIds.includes(recipeId) ? "recent" : "favorite");

/** Spec 0114 AC-15: a recipe screen that first showed its recipe while offline. Ids and flags only. */
export interface OfflineRecipeOpenedProperties {
  recipe_id: string;
  source: OfflineRecipeSource;
  /** True when the copy shown is a saved one in another locale (AC-11). */
  locale_fallback: boolean;
  platform: "ios" | "android";
}

export function buildOfflineRecipeOpenedEvent({
  recipe_id,
  source,
  locale_fallback,
  platform,
}: OfflineRecipeOpenedProperties): AnalyticsEvent<OfflineRecipeOpenedProperties> {
  return {
    name: ANALYTICS_EVENT_NAMES.offlineRecipeOpened,
    properties: { recipe_id, source, locale_fallback, platform },
  };
}
