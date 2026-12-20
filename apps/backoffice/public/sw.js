// Back office as an installed app. Keeps only the app itself (page, scripts, styles, icons) so it opens
// without network; never stores anything from the API, which holds people's data.
// Works wherever the app is served: "/" (its own address) or "/admin/" (on the site's domain).
const CACHE = "gestao-v1";
const BASE = new URL("./", self.location).pathname; // "/" or "/admin/"
const HOME = BASE === "/" ? "/" : BASE.slice(0, -1); // "/" or "/admin"
const ASSETS = `${BASE}assets/`;
const SHELL = [HOME, `${BASE}manifest.webmanifest`, `${BASE}icon-192.png`, `${BASE}logo.svg`];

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
  if (req.method === "POST" && url.origin === self.location.origin && url.pathname === `${BASE}partilhado`) {
    event.respondWith(receiveShare(req));
    return;
  }
  if (req.method !== "GET" || url.origin !== self.location.origin) return; // the API and fonts go straight to the network

  if (req.mode === "navigate") {
    // Always the newest version when online; the last one seen when not.
    event.respondWith(fetch(req).then((res) => {
      if (res.ok) event.waitUntil(keepPage(res.clone()));
      return res;
    }).catch(() => caches.match(HOME)));
    return;
  }

  // Built files have their content in the name (assets/index-3f9a.js), so a stored copy is never stale.
  event.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
    if (res.ok && url.pathname.startsWith(ASSETS)) {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy));
    }
    return res;
  })));
});

// ----- Something shared to the app from WhatsApp or the gallery (Android: Partilhar › Gestão GN) -----
// Kept in its own cache until the page (src/lib/partilha.ts) has read it; never sent anywhere by itself.
const SHARE_CACHE = "gestao-partilha";
async function receiveShare(req) {
  try {
    const form = await req.formData();
    await caches.delete(SHARE_CACHE);
    const cache = await caches.open(SHARE_CACHE);
    const files = [];
    let i = 0;
    for (const value of form.getAll("ficheiros")) {
      if (typeof value === "string") continue;
      const key = `${BASE}partilha/${i++}`;
      await cache.put(key, new Response(value, { headers: { "content-type": value.type || "application/octet-stream" } }));
      files.push({ key, name: value.name || `ficheiro-${i}`, type: value.type });
    }
    const meta = { title: form.get("title") || "", text: form.get("text") || "", url: form.get("url") || "", files };
    await cache.put(`${BASE}partilha/meta`, new Response(JSON.stringify(meta), { headers: { "content-type": "application/json" } }));
  } catch { /* the page then says nothing arrived */ }
  return Response.redirect(`${BASE}partilhado`, 303);
}

/** Stores the newest page and drops the built files that the previous versions used. */
async function keepPage(res) {
  const html = await res.clone().text();
  const cache = await caches.open(CACHE);
  await cache.put(HOME, res);
  const used = new Set(html.match(/\/[a-z/]*assets\/[^"' )]+/g) || []);
  for (const req of await cache.keys()) {
    const path = new URL(req.url).pathname;
    if (path.startsWith(ASSETS) && !used.has(path)) await cache.delete(req);
  }
}

// ----- Gatil alerts as notifications (a sick cat, a dose nobody can give) -----
self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { /* not JSON */ }
  event.waitUntil(self.registration.showNotification(data.title || "Gatil", {
    body: data.body || "",
    icon: `${BASE}icon-192.png`,
    badge: `${BASE}icon-192.png`,
    image: data.image,
    lang: "pt-PT",
    tag: data.url,
    renotify: true,
    requireInteraction: /Urgente/.test(data.title || ""),
    data: { url: data.url || `${BASE}cuidados` },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || `${BASE}cuidados`;
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    for (const c of list) if ("navigate" in c && "focus" in c) return c.navigate(url).then((w) => (w || c).focus());
    return self.clients.openWindow(url);
  }));
});
