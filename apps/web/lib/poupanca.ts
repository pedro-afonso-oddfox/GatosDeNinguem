/**
 * Data and battery savings on phones.
 *
 * `savingData()` is true when the visitor asked their phone or browser to save data (Data Saver / "Poupança de
 * dados", which sends Save-Data), the connection is very slow (2G), or the browser reports prefers-reduced-data.
 * Optional extras (the strolling cat, preloading pages before a tap) then stay off; everything people came for
 * still works the same.
 */
export function savingData(): boolean {
  if (typeof window === "undefined") return false;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (connection?.saveData) return true;
  if (connection?.effectiveType && /(^|-)2g$/.test(connection.effectiveType)) return true;
  return !!window.matchMedia?.("(prefers-reduced-data: reduce)").matches;
}

/**
 * Runs `refresh` every `everyMs` while the page is on screen, and stops while it is in the background (another tab,
 * phone locked): no data or battery spent on a page nobody is looking at. Coming back refreshes at once if a refresh
 * was due meanwhile. Returns the function that stops it.
 */
export function whileVisible(refresh: () => void, everyMs: number): () => void {
  let timer: ReturnType<typeof setInterval> | undefined;
  let last = Date.now();
  const tick = () => { last = Date.now(); refresh(); };
  const start = () => { if (timer === undefined) timer = setInterval(tick, everyMs); };
  const stop = () => { if (timer !== undefined) { clearInterval(timer); timer = undefined; } };
  const onVisibility = () => {
    if (document.visibilityState !== "visible") { stop(); return; }
    if (Date.now() - last >= everyMs) tick();
    start();
  };
  if (document.visibilityState === "visible") start();
  document.addEventListener("visibilitychange", onVisibility);
  return () => { stop(); document.removeEventListener("visibilitychange", onVisibility); };
}
