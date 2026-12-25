// The kill switch worker (spec 0086 AC-19). scripts/build-sw.mjs bundles this
// into public/sw.js instead of sw.ts whenever NEXT_PUBLIC_OFFLINE_ENABLED is
// not "true". A browser that still has the offline worker checks /sw.js on
// its next visit (it is never HTTP cached), installs this, and loses every
// offline cache and the worker itself, even if the page can't load. It has
// no fetch handler, so every request goes straight to the network.
import { offlineCacheNames } from "./cache-names";

declare const self: ServiceWorkerGlobalScope;

async function deleteOfflineCaches(): Promise<void> {
  const names = await caches.keys();
  await Promise.all(offlineCacheNames(names).map((name) => caches.delete(name)));
}

self.addEventListener("install", (event) => {
  event.waitUntil(deleteOfflineCaches().finally(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    deleteOfflineCaches()
      .finally(() => self.registration.unregister())
      .then(() => undefined),
  );
});
