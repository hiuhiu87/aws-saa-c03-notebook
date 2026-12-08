// Offline support. Versioned assets (?v=hash) never change, so they are served cache-first;
// pages are network-first with the cached copy as the offline fallback.
const CACHE = "saa-c03-v1";
const PAGES = ["/", "/en/"];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(PAGES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});

/** Stores a response and drops older versions of the same asset path. */
async function put(request, response) {
  const cache = await caches.open(CACHE);
  const url = new URL(request.url);
  if (url.search) {
    for (const old of await cache.keys()) {
      const oldUrl = new URL(old.url);
      if (oldUrl.pathname === url.pathname && oldUrl.search !== url.search) await cache.delete(old);
    }
  }
  await cache.put(request, response);
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) await put(request, response.clone());
  return response;
}

async function networkFirst(request) {
  try {
    const response = await fetch(request);
    if (response.ok) await put(request, response.clone());
    return response;
  } catch (error) {
    const cached = await caches.match(request, { ignoreSearch: true });
    if (cached) return cached;
    throw error;
  }
}

self.addEventListener("fetch", event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  if (request.mode === "navigate") event.respondWith(networkFirst(new Request(url.origin + url.pathname)));
  else if (url.pathname.startsWith("/assets/")) event.respondWith(cacheFirst(request));
});

// The page sends the assets it already loaded so the first visit is enough to work offline.
self.addEventListener("message", event => {
  if (event.data?.type !== "precache" || !Array.isArray(event.data.urls)) return;
  const urls = event.data.urls.filter(href => {
    try { const u = new URL(href); return u.origin === self.location.origin && u.pathname.startsWith("/assets/"); } catch { return false; }
  });
  event.waitUntil(Promise.all(urls.map(href => caches.match(href).then(hit => hit || fetch(href).then(r => (r.ok ? put(new Request(href), r) : null)).catch(() => null)))));
});
