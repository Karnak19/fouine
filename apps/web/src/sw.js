// fouine service worker — offline access to the dashboard shell and past reviews.
// Runtime caching only: no build-time precache manifest, so it works identically
// whether Bun serves public/ (dev) or Vite serves dist/ (prod) with hashed names.
// ponytail: hand-rolled instead of vite-plugin-pwa — a few lines beat a new dep +
// Workbox, and runtime caching needs no knowledge of hashed filenames.

// Bump on any caching-strategy change: activate drops every other cache, which
// is how browsers shed entries stored under the old rules. v2 (#192): v1 served
// /api/* stale-while-revalidate, so pages showed the previous visit's JSON.
const CACHE = "fouine-v2";

// Take over open clients as soon as a new SW activates, and drop old caches.
// Precache the app shell so the dashboard opens offline from the first visit.
// Elysia serves index.html at "/" (indexHTML: true), so that's the cache key.
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.add("/")));
  self.skipWaiting();
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function staleWhileRevalidate(req) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(req);
  const network = fetch(req)
    .then((res) => {
      if (res.ok) cache.put(req, res.clone());
      return res;
    })
    .catch(() => cached);
  return cached || network;
}

// Network-first: always the live answer, and a copy kept for when there is no
// network. Only a failed fetch (offline) falls back to the cache; an error
// status from the server is passed through, never swapped for an older copy.
async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch (err) {
    const cached = await cache.match(req);
    if (cached) return cached;
    throw err;
  }
}

self.addEventListener("fetch", (e) => {
  const { request } = e;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Navigations: network-first, refreshing the cached shell, falling back to it
  // offline. SPA routes all resolve to the same shell, so cache it under "/".
  if (request.mode === "navigate") {
    e.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) caches.open(CACHE).then((c) => c.put("/", res.clone()));
          return res;
        })
        .catch(() => caches.match("/")),
    );
    return;
  }

  // Streams are never ours to answer: the /api/events SSE connection stays open
  // for the page's lifetime and caching it would be meaningless. Returning
  // without respondWith lets the browser handle it as if there were no SW.
  if (url.pathname === "/api/events") return;
  if ((request.headers.get("accept") || "").includes("text/event-stream")) return;
  if (request.cache === "no-store") return;

  // API: network-first so pages always show current data; the cached copy only
  // answers offline, which keeps past reviews readable without a connection.
  if (url.pathname.startsWith("/api/")) {
    e.respondWith(networkFirst(request));
    return;
  }

  // Assets: hashed filenames never change content, so stale-while-revalidate is safe.
  e.respondWith(staleWhileRevalidate(request));
});
