import type { Locale } from "./locale";
import { absoluteUrl, buildRecipeSlugPath, localizedPath } from "./seo";

// Spec 0071: pure helpers behind the recipe Share action on web and mobile.

export type RecipeShareMethod = "native_sheet" | "copy_link";

export interface ShareableRecipe {
  readonly id: string;
  readonly name: string;
  readonly baseName: string;
}

/**
 * The absolute, canonical URL of a recipe page in a locale (AC-1, AC-5):
 * always the canonical slug, never the URL the user happened to land on.
 */
export function buildRecipeShareUrl(
  siteUrl: string,
  locale: Locale,
  recipe: ShareableRecipe,
): string {
  const slug = buildRecipeSlugPath(recipe.id, recipe.name, recipe.baseName);
  return absoluteUrl(siteUrl, localizedPath(locale, `/recipes/${slug}`));
}

/**
 * The web origin the mobile app shares links to, from `EXPO_PUBLIC_SITE_URL`:
 * trimmed, trailing slashes removed, `null` when unset or empty (AC-5 hides
 * the Share icon then).
 */
export function resolveMobileSiteUrl(value: string | undefined): string | null {
  const trimmed = value?.trim().replace(/\/+$/, "");
  return trimmed ? trimmed : null;
}

/** The system share sheet where the browser has one, else a clipboard copy (AC-1, AC-2). */
export function pickShareMethod(hasNativeShare: boolean): RecipeShareMethod {
  return hasNativeShare ? "native_sheet" : "copy_link";
}

/** True for the rejection a share sheet gives when the user dismisses it (AC-4). */
export function isShareAbort(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { name: unknown }).name === "AbortError"
  );
}

/** Shaped like React Native's `ShareContent`: a `url` (iOS) or a `message` (Android). */
export type NativeSharePayload =
  | { readonly title: string; readonly url: string }
  | { readonly title: string; readonly message: string };

/**
 * React Native `Share.share` content per OS (spec 0071 Value sourcing). iOS
 * shares the link itself; Android ignores `url` and uses `title` only as the
 * dialog title, so the name and link travel in `message`.
 */
export function buildNativeSharePayload(os: string, name: string, url: string): NativeSharePayload {
  return os === "android" ? { title: name, message: `${name}\n${url}` } : { title: name, url };
}
