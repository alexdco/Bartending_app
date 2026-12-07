// Pure request rules for the offline service worker (spec 0086). Shared by
// the worker bundle (sw.ts) and vitest, so it uses only APIs both have (URL)
// and imports only dependency free modules.
import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@bartendingapp/shared/locale";
import { RECIPE_IMAGES_BUCKET } from "@bartendingapp/shared/recipe-images";
import { isAllowedRemoteImageUrl, REMOTE_IMAGE_PATTERNS } from "../lib/remote-image-patterns";

/** Every cache this feature owns starts with this, so the kill switch can find them (AC-19). */
export const CACHE_PREFIX = "cocktailist-";
export const PAGES_CACHE_PREFIX = `${CACHE_PREFIX}pages-`;
/** Not versioned: its entries are content hashed, so an old tab keeps finding its chunks (AC-17). */
export const STATIC_CACHE = `${CACHE_PREFIX}static`;

/** Recipe photos, keyed by source URL; capped, not versioned (AC-13, AC-15). */
export const IMAGES_CACHE = `${CACHE_PREFIX}images-v1`;
export const IMAGES_CACHE_LIMIT = 100;

export const pagesCacheName = (version: string): string => `${PAGES_CACHE_PREFIX}${version}`;

/** Page caches from other worker versions, deleted on activate (AC-17). */
export const stalePageCaches = (names: readonly string[], version: string): readonly string[] =>
  names.filter((name) => name.startsWith(PAGES_CACHE_PREFIX) && name !== pagesCacheName(version));

/** The page sections whose cookieless shell the worker keeps (AC-15). */
export const CACHED_PAGE_SECTIONS = ["offline", "favorites", "pantry"] as const;

const STATIC_PATH_PATTERN = /^\/(?:_next\/static|fonts|icons)\//;

/**
 * The offline recipe view's fallback photo. next/image serves an SVG as is,
 * never through /_next/image, so it is kept with the static assets.
 */
export const RECIPE_PLACEHOLDER_PATH = "/recipe-placeholder.svg";

const isStaticPath = (pathname: string): boolean =>
  STATIC_PATH_PATTERN.test(pathname) || pathname === RECIPE_PLACEHOLDER_PATH;

const RECIPE_IMAGE_BUCKET_PREFIX = `/storage/v1/object/public/${RECIPE_IMAGES_BUCKET}/`;

/**
 * The photo hosts the worker may keep (AC-15): TheCocktailDB and our public
 * `recipe-images` bucket, picked from the shared remote image list. Comment
 * photos and any other host are never stored.
 */
export const OFFLINE_IMAGE_PATTERNS = REMOTE_IMAGE_PATTERNS.filter(
  (pattern) =>
    pattern.hostname === "www.thecocktaildb.com" ||
    pattern.pathname?.startsWith(RECIPE_IMAGE_BUCKET_PREFIX) === true,
);

/**
 * The source URL an image request shows, or null when the worker must not
 * keep it (AC-15). `/_next/image` is keyed by its `url` parameter, ignoring
 * `w` and `q`, so one photo is stored once whatever size asked for it, and a
 * card photo saved by the prefetch also answers the optimizer's request.
 */
export function imageSourceUrl(url: string, origin: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.origin !== origin) {
    return isAllowedRemoteImageUrl(parsed.href, OFFLINE_IMAGE_PATTERNS) ? parsed.href : null;
  }
  if (parsed.pathname !== "/_next/image") return null;
  const inner = parsed.searchParams.get("url");
  if (!inner) return null;
  if (inner.startsWith("/") && !inner.startsWith("//")) return new URL(inner, origin).href;
  return isAllowedRemoteImageUrl(inner, OFFLINE_IMAGE_PATTERNS) ? new URL(inner).href : null;
}

/** The oldest image entries past the cap, removed first (AC-13). Keys come in insertion order. */
export const imagesToEvict = <T>(
  keys: readonly T[],
  limit: number = IMAGES_CACHE_LIMIT,
): readonly T[] => keys.slice(0, Math.max(0, keys.length - limit));

export type RequestKind = "navigation" | "rsc" | "static" | "image" | "other";

/** The parts of a Request the classifier reads, so tests need no Request polyfill. */
export interface RequestFacts {
  readonly method: string;
  readonly url: string;
  readonly mode: string;
  /** The `RSC` request header, null when absent. */
  readonly rscHeader: string | null;
}

/**
 * Which worker route handles a request (AC-15). Non GET requests and cross
 * origin requests other than allowlisted photos are never handled; RSC
 * requests are checked before navigations so a router fetch never gets an
 * HTML shell.
 */
export function classifyRequest(request: RequestFacts, origin: string): RequestKind {
  if (request.method !== "GET") return "other";
  const url = new URL(request.url);
  if (url.origin !== origin) return imageSourceUrl(url.href, origin) ? "image" : "other";
  if (request.rscHeader === "1" || url.searchParams.has("_rsc")) return "rsc";
  if (request.mode === "navigate") return "navigation";
  if (isStaticPath(url.pathname)) return "static";
  if (imageSourceUrl(url.href, origin)) return "image";
  return "other";
}

/** The first path segment when it is a supported locale, else the default (spec 0086 Value sourcing). */
export function localeFromPath(pathname: string): Locale {
  const first = pathname.split("/")[1]?.toLowerCase();
  return isSupportedLocale(first) ? first : DEFAULT_LOCALE;
}

/** A page's cache key: origin plus path, query string and trailing slash removed (AC-15). */
export function pageCacheKey(url: string): string {
  const parsed = new URL(url);
  const path = parsed.pathname.length > 1 ? parsed.pathname.replace(/\/+$/, "") : "/";
  return `${parsed.origin}${path}`;
}

/** True for `/<locale>/<section>` where the section's shell is kept (AC-15). */
export function isCachedPagePath(pathname: string): boolean {
  const segments = pathname.replace(/\/+$/, "").split("/");
  return (
    segments.length === 3 &&
    isSupportedLocale(segments[1]) &&
    (CACHED_PAGE_SECTIONS as readonly string[]).includes(segments[2] ?? "")
  );
}

export const offlinePath = (locale: Locale): string => `/${locale}/offline`;

/** The shells warmed for a locale, as same origin paths. */
export const shellPathsFor = (locale: Locale): readonly string[] =>
  CACHED_PAGE_SECTIONS.map((section) => `/${locale}/${section}`);

const STATIC_ASSET_PATTERN = /\/_next\/static\/[^"'\s)\\?#]+/g;

/**
 * Every `/_next/static/` asset a warmed shell's HTML (or one of its CSS
 * files) points at, so the shell can hydrate offline even if this browser
 * never loaded that page before.
 */
export function extractStaticAssetPaths(text: string): readonly string[] {
  return [...new Set(text.match(STATIC_ASSET_PATTERN) ?? [])];
}
