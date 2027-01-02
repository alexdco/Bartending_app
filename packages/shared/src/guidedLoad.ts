import {
  guidedSourceFromRecipe,
  guidedSourceFromSubmission,
  guidedSourceFromVersion,
  type GuidedParams,
  type GuidedSource,
} from "./guidedMode";
import type { Locale } from "./locale";
import {
  buildMocktailVersion,
  isMocktailEligible,
  type MocktailPicks,
  type MocktailVersion,
} from "./mocktailVersion";
import type { RecipeVersionDetail } from "./recipeVersions";
import type { RecipeDetail } from "./recipes";
import type { MyRecipeSubmission } from "./submissions";

/**
 * Spec 0103 AC-2, AC-14, AC-15: which state guided mode opens in, worked
 * out once from the reads each app already makes. Pure: the apps pass their
 * TanStack Query status and data in and attach Retry themselves, so the
 * access rules can't drift between web and mobile.
 */

/** One read as the app's query reports it (TanStack Query's own statuses). */
export interface GuidedQueryRead<T> {
  readonly status: "pending" | "error" | "success";
  readonly data: T | undefined;
}

export interface GuidedReadyState {
  readonly status: "ready";
  /** The catalog recipe; null for a submission, or a version whose original failed to load. */
  readonly recipe: RecipeDetail | null;
  /** The drink's name: the recipe's, the version's own, or the submission's. */
  readonly name: string;
  readonly source: GuidedSource;
  /** The catalog recipe Log it logs (a version logs its original); null hides Log it (AC-13). */
  readonly logRecipeId: string | null;
  /** The mocktail version on screen, or null (AC-14). */
  readonly mocktail: MocktailVersion | null;
  /** The picks behind `mocktail`; empty when it is off. */
  readonly picks: MocktailPicks;
}

/** Which read failed, so the app retries that one. */
export type GuidedFailedRead = "recipe" | "version" | "submission";

export type GuidedLoadState =
  | { readonly status: "loading" }
  | { readonly status: "not_found" }
  | { readonly status: "unavailable" }
  | { readonly status: "error"; readonly failed: GuidedFailedRead }
  | GuidedReadyState;

const NO_PICKS: MocktailPicks = {};

/**
 * Spec 0114 AC-3: a read that still holds data counts as loaded, even when a
 * refetch failed (an offline refetch flips a query holding data to "error"),
 * so a failed refetch never replaces a drink already on screen.
 */
const isFailed = <T>(read: GuidedQueryRead<T>): boolean =>
  read.status === "error" && read.data === undefined;

const isWaiting = <T>(read: GuidedQueryRead<T>): boolean =>
  read.status === "pending" && read.data === undefined;

export interface GuidedRecipeLoadInput {
  /** Null when the route's slug holds no recipe id. */
  readonly recipeId: string | null;
  readonly params: GuidedParams;
  readonly locale: Locale;
  /** `fetchRecipeDetail` for the recipe id: null data when it doesn't exist or isn't visible. */
  readonly recipe: GuidedQueryRead<RecipeDetail | null>;
  /** `fetchRecipeVersion` for `params.versionId`; ignored when there is none. */
  readonly version: GuidedQueryRead<RecipeVersionDetail | null>;
  /** Mocktails only mode (spec 0063); `unknown` until the app has read it. */
  readonly mocktailsOnly: boolean | "unknown";
}

/**
 * A catalog recipe, a version of one, or its mocktail. With a version id,
 * the version opens with its original's glass, method, and straining (none
 * when that read failed); an unknown, foreign, or hidden version reads as
 * null and is ignored, so the original shows (AC-14). A recipe that doesn't
 * exist is not found, and in mocktails only mode a recipe that isn't
 * mocktail safe is unavailable, as on the recipe page (AC-15).
 */
export function resolveGuidedRecipeLoad({
  recipeId,
  params,
  locale,
  recipe,
  version,
  mocktailsOnly,
}: GuidedRecipeLoadInput): GuidedLoadState {
  if (recipeId === null) return { status: "not_found" };

  if (params.versionId !== null) {
    if (isFailed(version)) return { status: "error", failed: "version" };
    if (isWaiting(version)) return { status: "loading" };
    const detail = version.data ?? null;
    if (detail !== null) {
      // Wait for the original's read, but open without it when it fails (AC-14).
      if (isWaiting(recipe)) return { status: "loading" };
      const original = recipe.data ?? null;
      return {
        status: "ready",
        recipe: original,
        name: detail.name,
        source: guidedSourceFromVersion(detail, original, locale),
        logRecipeId: detail.originalVisible ? detail.recipeId : null,
        mocktail: null,
        picks: NO_PICKS,
      };
    }
  }

  if (isFailed(recipe)) return { status: "error", failed: "recipe" };
  if (isWaiting(recipe)) return { status: "loading" };
  const detail = recipe.data ?? null;
  if (detail === null) return { status: "not_found" };
  if (!detail.mocktailSafe) {
    // Wait for the mode rather than flash a recipe the page would refuse.
    if (mocktailsOnly === "unknown") return { status: "loading" };
    if (mocktailsOnly) return { status: "unavailable" };
  }
  // A version (even an ignored one) hides the mocktail switch, so `mocktail`
  // is already off with one (parseGuidedParams); a recipe with no swaps ignores it.
  const mocktail =
    params.mocktail && isMocktailEligible(detail)
      ? buildMocktailVersion({ ingredients: detail.ingredients, picks: params.picks })
      : null;
  return {
    status: "ready",
    recipe: detail,
    name: detail.name,
    source: guidedSourceFromRecipe(detail, locale, mocktail),
    logRecipeId: detail.id,
    mocktail,
    picks: mocktail === null ? NO_PICKS : params.picks,
  };
}

export interface GuidedSubmissionLoadInput {
  /** The session is still starting. */
  readonly sessionLoading: boolean;
  /** A signed in, non anonymous account (only the author can read a submission). */
  readonly isLinked: boolean;
  /** `fetchMyRecipeSubmission`: null data for another user's id or one that no longer exists. */
  readonly submission: GuidedQueryRead<MyRecipeSubmission | null>;
}

/**
 * One of your own submissions (AC-2, AC-15). A guest, another user's id, or
 * a removed id is not found. A submission has no method (so no timer), no
 * servings, no mocktail, and no Log it.
 */
export function resolveGuidedSubmissionLoad({
  sessionLoading,
  isLinked,
  submission,
}: GuidedSubmissionLoadInput): GuidedLoadState {
  if (sessionLoading) return { status: "loading" };
  if (!isLinked) return { status: "not_found" };
  if (isFailed(submission)) return { status: "error", failed: "submission" };
  if (isWaiting(submission)) return { status: "loading" };
  const detail = submission.data ?? null;
  if (detail === null) return { status: "not_found" };
  return {
    status: "ready",
    recipe: null,
    name: detail.name,
    source: guidedSourceFromSubmission(detail),
    logRecipeId: null,
    mocktail: null,
    picks: NO_PICKS,
  };
}
