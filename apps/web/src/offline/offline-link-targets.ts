// What the offline page links to beyond Favorites and Pantry (spec 0086
// AC-7): recently viewed recipes whose detail this browser saved, and, with
// Bartender Mode on, each saved Quick Build recipe. Pure, so the page only
// gathers the inputs from storage and the restored query cache.
import { buildRecipeSlugPath, type Locale } from "@bartendingapp/shared";

export interface OfflineLinkTarget {
  readonly href: string;
  readonly name: string;
}

export interface SavedRecipeName {
  readonly name: string;
  readonly baseName: string;
}

export interface SavedQuickBuild {
  /** The query key `["quick-build-recipe", kind, id]`. */
  readonly queryKey: readonly unknown[];
  /** The saved detail; null when the recipe was not found, undefined when never fetched. */
  readonly data: { readonly name: string } | null | undefined;
}

export interface OfflineLinkInputs {
  readonly locale: Locale;
  readonly recentlyViewedIds: readonly string[];
  /** The persisted `["recipes","detail",id,locale]` for the page's locale, if saved. */
  readonly savedRecipe: (id: string) => SavedRecipeName | undefined;
  /** `bartender_mode_enabled` on the persisted profile; undefined when no profile is saved. */
  readonly bartenderModeEnabled: boolean | undefined;
  readonly quickBuilds: readonly SavedQuickBuild[];
}

export interface OfflineLinkSections {
  readonly recentRecipes: readonly OfflineLinkTarget[];
  /** Null hides the Bartender Mode section. */
  readonly quickBuilds: readonly OfflineLinkTarget[] | null;
}

const QUICK_BUILD_KINDS: readonly string[] = ["recipe", "bar_recipe"];

/** IDs with no saved data are left out (AC-7). */
function recentRecipeTargets(inputs: OfflineLinkInputs): readonly OfflineLinkTarget[] {
  return inputs.recentlyViewedIds.flatMap((id) => {
    const saved = inputs.savedRecipe(id);
    return saved
      ? [
          {
            href: `/${inputs.locale}/recipes/${buildRecipeSlugPath(id, saved.name, saved.baseName)}`,
            name: saved.name,
          },
        ]
      : [];
  });
}

function quickBuildTargets(inputs: OfflineLinkInputs): readonly OfflineLinkTarget[] {
  return inputs.quickBuilds.flatMap(({ queryKey, data }) => {
    const [, kind, id] = queryKey;
    if (!data || typeof kind !== "string" || typeof id !== "string") return [];
    if (!QUICK_BUILD_KINDS.includes(kind)) return [];
    return [{ href: `/${inputs.locale}/service/build/${kind}/${id}`, name: data.name }];
  });
}

export function offlineLinkSections(inputs: OfflineLinkInputs): OfflineLinkSections {
  return {
    recentRecipes: recentRecipeTargets(inputs),
    quickBuilds: inputs.bartenderModeEnabled === true ? quickBuildTargets(inputs) : null,
  };
}
