/**
 * What another app shared to "Gestão GN" (Android: Partilhar › Gestão GN). The service worker receives it
 * (public/sw.js) and keeps it in this cache until the page has read it.
 */
export const SHARE_CACHE = "gestao-partilha";

export type Shared = { text: string; files: File[] };

const base = () => import.meta.env.BASE_URL;

export async function readShared(): Promise<Shared | null> {
  if (typeof caches === "undefined") return null;
  const cache = await caches.open(SHARE_CACHE);
  const metaRes = await cache.match(`${base()}partilha/meta`);
  if (!metaRes) return null;
  const meta = (await metaRes.json()) as { title?: string; text?: string; url?: string; files: { key: string; name: string; type: string }[] };
  const files: File[] = [];
  for (const f of meta.files) {
    const res = await cache.match(f.key);
    if (res) files.push(new File([await res.blob()], f.name, { type: f.type }));
  }
  const text = [meta.title, meta.text, meta.url].filter((x): x is string => !!x && x.trim().length > 0).join("\n").trim();
  return { text, files };
}

export async function forgetShared() {
  if (typeof caches !== "undefined") await caches.delete(SHARE_CACHE);
}
