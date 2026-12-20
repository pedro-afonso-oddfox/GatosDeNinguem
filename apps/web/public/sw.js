// Notifications for "Avisem-me quando chegarem gatos". Only shows what the API sends; caches nothing.
self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { /* not JSON */ }
  const title = data.title || "Gatos de Ninguém";
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || "Há um gato novo para adoção.",
    icon: "/icon-192.png",
    image: data.image,
    lang: "pt-PT",
    data: { url: data.url || "/adotar" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/adotar";
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    for (const c of list) if (c.url === url && "focus" in c) return c.focus();
    return self.clients.openWindow(url);
  }));
});

// ----- The volunteers' app ("Gatil GN", /conta/gatil) opens without network -----
// Keeps only that page and the files it needs. Never stores answers from /api: the shift itself is kept
// by the page (lib/sincronizar.ts), and only for the person signed in.
const SHELL_CACHE = "gatil-v1";
const scope = new URL(self.registration.scope).pathname; // "/" or the demo's base path + "/"
const GATIL = `${scope}conta/gatil`;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  const path = url.pathname.replace(/\/$/, "");

  if (req.mode === "navigate" && path === GATIL) {
    event.respondWith(fetch(req).then((res) => {
      if (res.ok) event.waitUntil(keepGatil(res.clone()));
      return res;
    }).catch(async () => (await caches.match(GATIL)) || Response.error()));
    return;
  }

  // Built files have their content in the name, so a stored copy is never stale. Only the gatil's are stored.
  if (url.pathname.startsWith(`${scope}_next/static/`)) {
    event.respondWith(caches.match(req).then((hit) => hit || fetch(req)));
  }
});

/** Stores the newest gatil page and exactly the scripts, styles and fonts it names; drops older ones. */
async function keepGatil(res) {
  const html = await res.clone().text();
  const cache = await caches.open(SHELL_CACHE);
  await cache.put(GATIL, res);
  const files = [...new Set((html.match(/\/[^"'\s]*?_next\/static\/[^"'\s\\]+/g) || []).map((f) => f.replace(/&amp;/g, "&")))];
  const extra = [`${scope}icon-192.png`, `${scope}gatil.webmanifest`];
  await Promise.all([...files, ...extra].map((f) => cache.match(f).then((hit) => hit || cache.add(f).catch(() => undefined))));
  const keep = new Set([GATIL, ...files, ...extra].map((f) => new URL(f, self.location.origin).pathname));
  for (const r of await cache.keys()) if (!keep.has(new URL(r.url).pathname)) await cache.delete(r);
}
