// Minimal service worker: makes Augur installable as an app. Network-first; never caches API calls.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
