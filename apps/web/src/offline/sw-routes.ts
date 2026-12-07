// Pure request rules for the offline service worker (spec 0086). Shared by
// the worker bundle (sw.ts) and vitest, so it uses only APIs both have (URL)
// and imports only the dependency free locale module.
import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@bartendingapp/shared/locale";

/** Every cache this feature owns starts with this, so the kill switch can find them (AC-19). */
export const CACHE_PREFIX = "cocktailist-";
export const PAGES_CACHE_PREFIX = `${CACHE_PREFIX}pages-`;
/** Not versioned: its entries are content hashed, so an old tab keeps finding its chunks (AC-17). */
export const STATIC_CACHE = `${CACHE_PREFIX}static`;

export const pagesCacheName = (version: string): string => `${PAGES_CACHE_PREFIX}${version}`;

/** Page caches from other worker versions, deleted on activate (AC-17). */
export const stalePageCaches = (names: readonly string[], version: string): readonly string[] =>
  names.filter((name) => name.startsWith(PAGES_CACHE_PREFIX) && name !== pagesCacheName(version));

/** The page sections whose cookieless shell the worker keeps (AC-15). */
export const CACHED_PAGE_SECTIONS = ["offline", "favorites", "pantry"] as const;

const STATIC_PATH_PATTERN = /^\/(?:_next\/static|fonts|icons)\//;

export type RequestKind = "navigation" | "rsc" | "static" | "other";

/** The parts of a Request the classifier reads, so tests need no Request polyfill. */
export interface RequestFacts {
  readonly method: string;
  readonly url: string;
  readonly mode: string;
  /** The `RSC` request header, null when absent. */
  readonly rscHeader: string | null;
}

/**
 * Which worker route handles a request (AC-15). Non GET and cross origin
 * requests are never handled; RSC requests are checked before navigations
 * so a router fetch never gets an HTML shell.
 */
export function classifyRequest(request: RequestFacts, origin: string): RequestKind {
  if (request.method !== "GET") return "other";
  const url = new URL(request.url);
  if (url.origin !== origin) return "other";
  if (request.rscHeader === "1" || url.searchParams.has("_rsc")) return "rsc";
  if (request.mode === "navigate") return "navigation";
  if (STATIC_PATH_PATTERN.test(url.pathname)) return "static";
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
