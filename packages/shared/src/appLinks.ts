import { extractIdFromRecipeSlug } from "./seo";
import { isSupportedLocale, SUPPORTED_LOCALES, type Locale } from "./locale";

// Spec 0105: iOS universal links and Android App Links, so a shared recipe
// link opens the installed app. Pure helpers shared by the web route handlers
// that serve the two association files and the mobile `+native-intent` rewrite.

/**
 * Every host that serves the site and that the app claims (spec 0105 AC-1).
 * `apps/mobile/app.json` repeats these as literals; a drift test keeps the
 * two in step (AC-12).
 */
export const SHARED_LINK_HOSTS: readonly string[] = [
  "cocktailist.bar",
  "www.cocktailist.bar",
  "cocktailist-five.vercel.app",
];

/**
 * The 10 character Team ID from the Apple Developer Membership page. `null`
 * until it is pasted in; the Apple file serves 404 until then (AC-4). The
 * web redeploys to pick up a change (the route handler is static).
 */
export const APPLE_TEAM_ID: string | null = null;

/**
 * SHA-256 signing certificate fingerprints, uppercase hex pairs joined by
 * colons: the Play App Signing key (Play Console, App integrity) and the EAS
 * upload keystore (`eas credentials -p android`), which also signs the
 * development and preview APKs. Empty until pasted in; the Android file
 * serves 404 until then (AC-4).
 */
export const ANDROID_CERT_FINGERPRINTS: readonly string[] = [];

export const APPLE_TEAM_ID_PATTERN = /^[A-Z0-9]{10}$/;

export const ANDROID_CERT_FINGERPRINT_PATTERN = /^[0-9A-F]{2}(?::[0-9A-F]{2}){31}$/;

/**
 * One exact `/<locale>/recipes/` prefix per locale (AC-5). Never a wildcard
 * first segment: Apple's `*` and Android's `.*` both cross slashes, so
 * `/*\/recipes/*` would also claim `/en/learn/recipes/x`.
 */
export function sharedRecipePathPrefixes(
  locales: readonly Locale[] = SUPPORTED_LOCALES,
): readonly string[] {
  return locales.map((locale) => `/${locale}/recipes/`);
}

export interface AppleAppSiteAssociation {
  readonly applinks: {
    readonly details: readonly {
      readonly appIDs: readonly string[];
      readonly components: readonly { readonly "/": string }[];
    }[];
  };
}

/** The `apple-app-site-association` body, or `null` while the Team ID is unset (AC-4). */
export function buildAppleAppSiteAssociation(
  teamId: string | null,
  bundleId: string,
  prefixes: readonly string[],
): AppleAppSiteAssociation | null {
  if (teamId === null) {
    return null;
  }
  return {
    applinks: {
      details: [
        {
          appIDs: [`${teamId}.${bundleId}`],
          components: prefixes.map((prefix) => ({ "/": `${prefix}*` })),
        },
      ],
    },
  };
}

export interface AssetLinkStatement {
  readonly relation: readonly string[];
  readonly target: {
    readonly namespace: "android_app";
    readonly package_name: string;
    readonly sha256_cert_fingerprints: readonly string[];
  };
}

/** The `assetlinks.json` body, or `null` while no fingerprint is set (AC-4). */
export function buildAssetLinks(
  packageName: string,
  fingerprints: readonly string[],
): readonly AssetLinkStatement[] | null {
  if (fingerprints.length === 0) {
    return null;
  }
  return [
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: {
        namespace: "android_app",
        package_name: packageName,
        sha256_cert_fingerprints: [...fingerprints],
      },
    },
  ];
}

export type SharedLinkTarget =
  | { readonly kind: "home" }
  | { readonly kind: "recipe"; readonly id: string; readonly mocktail: boolean };

type RecipePathMatch =
  { readonly matched: false } | { readonly matched: true; readonly target: SharedLinkTarget };

const URL_PATTERN = /^([a-z][a-z0-9+.-]*):\/\/([^/?#]*)([^?#]*)(\?[^#]*)?/i;

/** `mocktail=1` in a raw query string (`?a=b&mocktail=1`), and nothing else counts (AC-7). */
function hasMocktailParam(query: string | undefined): boolean {
  return (query ?? "")
    .replace(/^\?/, "")
    .split("&")
    .some((pair) => pair === "mocktail=1");
}

/**
 * `[locale, "recipes", slug]` with a supported locale and a trailing uuid →
 * the recipe; the right shape with a bad locale or no uuid → Home (AC-8);
 * any other shape → not matched. The locale is checked, never returned (AC-6).
 */
function matchRecipePath(path: string, query: string | undefined): RecipePathMatch {
  const segments = path.split("/").filter((segment) => segment.length > 0);
  if (segments.length !== 3 || segments[1] !== "recipes") {
    return { matched: false };
  }
  const [locale, , slug] = segments;
  const id = isSupportedLocale(locale) ? extractIdFromRecipeSlug(slug.toLowerCase()) : null;
  return {
    matched: true,
    target: id ? { kind: "recipe", id, mocktail: hasMocktailParam(query) } : { kind: "home" },
  };
}

/**
 * Where an incoming system URL should go in the app (spec 0105). Total: it
 * never throws. React Native's `URL` is partial, so the string is split by
 * hand.
 *
 * - `null`: not a shared link, so the caller leaves it alone. That covers
 *   `cocktailist://`, `exp://`, `http://`, any other host, and any bare path
 *   that isn't a recipe path, such as `/auth/callback` (AC-10).
 * - `{ kind: "home" }`: a link on one of our hosts the app can't place (AC-8).
 * - `{ kind: "recipe" }`: the lowercased uuid and the mocktail flag (AC-7, AC-8).
 */
export function parseSharedRecipeLink(
  url: string,
  hosts: readonly string[],
): SharedLinkTarget | null {
  if (url.startsWith("/")) {
    const [beforeHash] = url.split("#");
    const [path, query] = beforeHash.split("?");
    const match = matchRecipePath(path, query === undefined ? undefined : `?${query}`);
    return match.matched && match.target.kind === "recipe" ? match.target : null;
  }

  const parts = URL_PATTERN.exec(url);
  if (!parts || parts[1].toLowerCase() !== "https") {
    return null;
  }
  const authority = parts[2].toLowerCase();
  const host = authority.slice(authority.lastIndexOf("@") + 1).replace(/:\d*$/, "");
  if (!hosts.includes(host)) {
    return null;
  }
  const match = matchRecipePath(parts[3], parts[4]);
  return match.matched ? match.target : { kind: "home" };
}

/** The app route for a parsed link: `/`, or `/recipe/{id}` with `?mocktail=1` when set. */
export function toAppPath(target: SharedLinkTarget): string {
  if (target.kind === "home") {
    return "/";
  }
  return target.mocktail ? `/recipe/${target.id}?mocktail=1` : `/recipe/${target.id}`;
}
