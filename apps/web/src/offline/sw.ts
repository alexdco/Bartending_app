// The offline service worker (spec 0086), bundled by scripts/build-sw.mjs
// into public/sw.js. Hand written, no build plugin. Every rule it applies is
// a pure function in sw-routes.ts; this file only wires them to the events.
import {
  classifyRequest,
  extractStaticAssetPaths,
  IMAGES_CACHE,
  imageSourceUrl,
  imagesToEvict,
  RECIPE_PLACEHOLDER_PATH,
  isCachedPagePath,
  localeFromPath,
  offlinePath,
  pageCacheKey,
  pagesCacheName,
  shellPathsFor,
  stalePageCaches,
  STATIC_CACHE,
} from "./sw-routes";
import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@bartendingapp/shared/locale";
import { isFallbackStatusMessage, SERVED_FALLBACK_MESSAGE } from "./offline-status";

declare const self: ServiceWorkerGlobalScope;
/** Injected by esbuild `define` at prebuild: the commit SHA, else a timestamp. */
declare const __SW_VERSION__: string;

const VERSION = __SW_VERSION__;
const PAGES_CACHE = pagesCacheName(VERSION);
const NAVIGATION_TIMEOUT_MS = 4000;

const sameOrigin = (path: string): string => new URL(path, self.location.origin).href;

/** A shell is stored only from a cookieless, non redirected 200 (AC-15). */
const isStorableShell = (response: Response): boolean =>
  response.status === 200 && !response.redirected && response.type === "basic";

async function cacheStaticAssets(paths: readonly string[]): Promise<void> {
  const cache = await caches.open(STATIC_CACHE);
  const results = await Promise.allSettled(
    paths.map(async (path) => {
      const url = sameOrigin(path);
      if (await cache.match(url)) return "";
      const response = await fetch(url);
      if (!response.ok) return "";
      await cache.put(url, response.clone());
      // CSS points at fonts and images under /_next/static/media.
      return path.endsWith(".css") ? response.text() : "";
    }),
  );
  const nested = results.flatMap((result) =>
    result.status === "fulfilled" ? extractStaticAssetPaths(result.value) : [],
  );
  const fresh = nested.filter((path) => !paths.includes(path));
  if (fresh.length > 0) await cacheStaticAssets(fresh);
}

/** Fetch one shell with no cookies and keep it, plus the static assets it needs. */
async function warmShell(path: string): Promise<void> {
  const url = sameOrigin(path);
  const response = await fetch(url, { credentials: "omit", cache: "no-store" });
  if (!isStorableShell(response)) return;
  const html = await response.clone().text();
  const cache = await caches.open(PAGES_CACHE);
  await cache.put(pageCacheKey(url), response);
  await cacheStaticAssets(extractStaticAssetPaths(html));
}

/**
 * A warm failure never fails install; the next online visit warms again.
 * The recipe placeholder rides along, since the offline recipe view shows it
 * for any photo the browser didn't keep.
 */
async function warmLocale(locale: Locale): Promise<void> {
  await Promise.allSettled([
    ...shellPathsFor(locale).map(warmShell),
    cacheStaticAssets([RECIPE_PLACEHOLDER_PATH]),
  ]);
}

async function registeringLocales(): Promise<readonly Locale[]> {
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const locales = windows.map((client) => localeFromPath(new URL(client.url).pathname));
  return locales.length > 0 ? [...new Set(locales)] : [DEFAULT_LOCALE];
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    registeringLocales()
      .then((locales) => Promise.all(locales.map(warmLocale)))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(stalePageCaches(names, VERSION).map((name) => caches.delete(name))),
      )
      .then(() => self.clients.claim()),
  );
});

/**
 * The pages this worker answered with a saved copy (AC-9), by the client ID
 * the navigation created. A page asks once it can listen, and its entry is
 * dropped when answered. Kept small: a page that never asks ages out.
 */
const fallbackClientIds = new Set<string>();
const MAX_FALLBACK_CLIENTS = 20;

function rememberFallbackClient(clientId: string): void {
  if (!clientId) return;
  fallbackClientIds.add(clientId);
  const overflow = [...fallbackClientIds].slice(0, -MAX_FALLBACK_CLIENTS);
  overflow.forEach((id) => fallbackClientIds.delete(id));
}

function answerFallbackStatus(source: ExtendableMessageEvent["source"]): void {
  if (!(source instanceof Client) || !fallbackClientIds.has(source.id)) return;
  fallbackClientIds.delete(source.id);
  source.postMessage({ type: SERVED_FALLBACK_MESSAGE });
}

self.addEventListener("message", (event) => {
  const data: unknown = event.data;
  if (isFallbackStatusMessage(data)) {
    answerFallbackStatus(event.source);
    return;
  }
  if (
    typeof data === "object" &&
    data !== null &&
    "type" in data &&
    data.type === "warm" &&
    "locale" in data &&
    typeof data.locale === "string" &&
    isSupportedLocale(data.locale) &&
    self.navigator.onLine
  ) {
    event.waitUntil(warmLocale(data.locale));
  }
});

async function fallbackFor(url: URL): Promise<Response> {
  const cache = await caches.open(PAGES_CACHE);
  const own = isCachedPagePath(url.pathname)
    ? await cache.match(pageCacheKey(url.href))
    : undefined;
  if (own) return own;
  const offline = await cache.match(
    pageCacheKey(sameOrigin(offlinePath(localeFromPath(url.pathname)))),
  );
  return offline ?? Response.error();
}

const timeout = (ms: number): Promise<"timeout"> =>
  new Promise((resolve) => setTimeout(() => resolve("timeout"), ms));

/**
 * Network first with a 4 s timeout (AC-2). The live response passes through
 * unchanged (AC-21). An allowlisted page is refreshed in the background with
 * a separate cookieless fetch, even when the fallback already answered.
 */
function handleNavigation(event: FetchEvent): void {
  const url = new URL(event.request.url);
  const live = fetch(event.request);

  if (isCachedPagePath(url.pathname)) {
    event.waitUntil(
      live.then(
        () => warmShell(url.pathname),
        () => undefined,
      ),
    );
  }

  const fallback = (): Promise<Response> =>
    fallbackFor(url).then((response) => {
      if (response.type !== "error") rememberFallbackClient(event.resultingClientId);
      return response;
    });

  event.respondWith(
    Promise.race([live, timeout(NAVIGATION_TIMEOUT_MS)]).then(
      (result) => (result === "timeout" ? fallback() : result),
      fallback,
    ),
  );
}

/** Cache first; content hashed assets never change under one URL. */
function handleStatic(event: FetchEvent): void {
  event.respondWith(
    caches.open(STATIC_CACHE).then(async (cache) => {
      const cached = await cache.match(event.request);
      if (cached) return cached;
      const response = await fetch(event.request);
      if (response.ok && response.type === "basic") {
        event.waitUntil(cache.put(event.request, response.clone()));
      }
      return response;
    }),
  );
}

/** Only a non opaque 200 photo is kept (AC-15). */
const isStorableImage = (response: Response): boolean =>
  response.ok && (response.type === "basic" || response.type === "cors");

/**
 * The live photo. A cross origin photo is asked for with CORS, so the host's
 * answer is readable and can be kept; a host that refuses CORS falls back to
 * the page's own request, whose opaque answer is passed through, not stored.
 */
async function fetchImage(request: Request): Promise<Response> {
  if (new URL(request.url).origin === self.location.origin) return fetch(request);
  try {
    return await fetch(request.url, { mode: "cors", credentials: "omit" });
  } catch {
    return fetch(request);
  }
}

async function storeImage(key: string, response: Response): Promise<void> {
  const cache = await caches.open(IMAGES_CACHE);
  await cache.put(key, response);
  const keys = await cache.keys();
  await Promise.all(imagesToEvict(keys).map((request) => cache.delete(request)));
}

/** Cache first by source URL, filled from the network, at most 100 entries (AC-13, AC-15). */
function handleImage(event: FetchEvent, key: string): void {
  event.respondWith(
    caches.open(IMAGES_CACHE).then(async (cache) => {
      const cached = await cache.match(key);
      if (cached) return cached;
      const response = await fetchImage(event.request);
      if (isStorableImage(response)) event.waitUntil(storeImage(key, response.clone()));
      return response;
    }),
  );
}

self.addEventListener("fetch", (event) => {
  const kind = classifyRequest(
    {
      method: event.request.method,
      url: event.request.url,
      mode: event.request.mode,
      rscHeader: event.request.headers.get("RSC"),
    },
    self.location.origin,
  );

  switch (kind) {
    case "navigation":
      handleNavigation(event);
      return;
    case "static":
      handleStatic(event);
      return;
    case "image": {
      const key = imageSourceUrl(event.request.url, self.location.origin);
      if (key) handleImage(event, key);
      return;
    }
    case "rsc":
      // Offline, fail at once so Next falls back to a full navigation, which
      // the navigation route answers. Online, the browser handles it.
      if (!self.navigator.onLine) event.respondWith(Response.error());
      return;
    case "other":
      return;
  }
});
