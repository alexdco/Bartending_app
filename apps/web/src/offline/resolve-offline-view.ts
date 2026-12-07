// Which view the offline page shows for the URL in the address bar (spec
// 0086). The worker serves the /[locale]/offline shell at any URL it has no
// copy of, so the page decides from the pathname, never from its own route.
import { extractIdFromRecipeSlug, type Locale } from "@bartendingapp/shared";
import type { QuickBuildKind } from "@/service/use-quick-build-recipe";
import { localeFromPath } from "./sw-routes";

const isQuickBuildKind = (value: string): value is QuickBuildKind =>
  value === "recipe" || value === "bar_recipe";

export type OfflineView =
  | { readonly view: "recipe"; readonly id: string; readonly locale: Locale }
  | {
      readonly view: "quickBuild";
      readonly kind: QuickBuildKind;
      readonly id: string;
      readonly locale: Locale;
    }
  | { readonly view: "links"; readonly locale: Locale };

/** Unknown paths resolve to `links`. */
export function resolveOfflineView(pathname: string): OfflineView {
  const locale = localeFromPath(pathname);
  const [, section, first, second, third] = pathname.split("/").filter(Boolean);

  if (section === "recipes" && first && !second) {
    const id = extractIdFromRecipeSlug(first);
    if (id) return { view: "recipe", id, locale };
  }

  if (section === "service" && first === "build" && second && isQuickBuildKind(second) && third) {
    return { view: "quickBuild", kind: second, id: third, locale };
  }

  return { view: "links", locale };
}
