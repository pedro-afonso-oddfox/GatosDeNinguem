// Back office as an installed app. Keeps only the app itself (page, scripts, styles, icons) so it opens
// without network; never stores anything from the API, which holds people's data.
const CACHE = "gestao-v1";
const SHELL = ["/", "/manifest.webmanifest", "/icon-192.png", "/logo.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return; // the API and fonts go straight to the network

  if (req.mode === "navigate") {
    // Always the newest version when online; the last one seen when not.
    event.respondWith(fetch(req).then((res) => {
      if (res.ok) event.waitUntil(keepPage(res.clone()));
      return res;
    }).catch(() => caches.match("/")));
    return;
  }

  // Built files have their content in the name (/assets/index-3f9a.js), so a stored copy is never stale.
  event.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
    if (res.ok && url.pathname.startsWith("/assets/")) {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy));
    }
    return res;
  })));
});

/** Stores the newest page and drops the built files that the previous versions used. */
async function keepPage(res) {
  const html = await res.clone().text();
  const cache = await caches.open(CACHE);
  await cache.put("/", res);
  const used = new Set(html.match(/\/assets\/[^"' )]+/g) || []);
  for (const req of await cache.keys()) {
    const path = new URL(req.url).pathname;
    if (path.startsWith("/assets/") && !used.has(path)) await cache.delete(req);
  }
}
