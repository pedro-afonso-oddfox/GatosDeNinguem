/** Used by vite.config.ts when the back office is built for gatosdeninguem.pt/admin (VITE_BASE=/admin/). */

/** The app's home without the final slash ("/admin"): the site never adds one, so the installed app opens there. */
export const appHome = (b: string) => (b === "/" ? "/" : b.replace(/\/$/, ""));

/** Rewrites the manifest's addresses for the base the app is built for (public files are copied as they are). */
export function manifestForBase(manifest: string, b: string): string {
  if (b === "/") return manifest;
  const home = appHome(b);
  const m = JSON.parse(manifest);
  const at = (path: string) => (path === "/" ? home : `${home}${path}`);
  m.id = at(m.id); m.start_url = at(m.start_url); m.scope = home;
  const icon = (i: { src: string }) => ({ ...i, src: at(i.src) });
  m.icons = m.icons.map(icon);
  m.shortcuts = (m.shortcuts ?? []).map((s: { url: string; icons?: { src: string }[] }) => ({ ...s, url: at(s.url), icons: s.icons?.map(icon) }));
  if (m.share_target?.action) m.share_target = { ...m.share_target, action: at(m.share_target.action) };
  return `${JSON.stringify(m, null, 2)}\n`;
}
