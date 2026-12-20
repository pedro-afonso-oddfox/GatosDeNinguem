"use client";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "./Button";

/** Chrome/Edge/Samsung's install offer. Not in the DOM typings. */
type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

let saved: InstallPrompt | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

/**
 * Keeps the browser's install offer, which fires once per page load, often before the button is on screen.
 * Call it as early as possible (app start); the component also calls it.
 */
export function listenForInstallPrompt() {
  if (typeof window === "undefined" || (window as { __gnInstall?: boolean }).__gnInstall) return;
  (window as { __gnInstall?: boolean }).__gnInstall = true;
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); saved = e as InstallPrompt; notify(); });
  window.addEventListener("appinstalled", () => { saved = null; notify(); });
}

/** True when the page runs as an installed app (opened from the home screen). */
export function runsInstalled() {
  if (typeof window === "undefined") return false;
  return window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
}

export type InstallWay = "installed" | "prompt" | "ios" | "manual";

/** How this device can install the app. */
export function installWay(ua = typeof navigator === "undefined" ? "" : navigator.userAgent, hasPrompt = saved !== null): InstallWay {
  if (runsInstalled()) return "installed";
  if (hasPrompt) return "prompt";
  // iPhone/iPad (iPadOS says "Macintosh" but has touch). Safari has no install offer: only Share → Add to Home Screen.
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && typeof navigator !== "undefined" && navigator.maxTouchPoints > 1)) return "ios";
  return "manual";
}

/**
 * A card that offers to put a web app on the phone's home screen, with no app store: the browser's own
 * install button where there is one, otherwise the steps for iPhone or the browser menu. Hidden inside the installed app.
 */
export function InstallApp({ appName, icon, intro, className }: { appName: string; /** The app's icon, as an absolute address. */ icon: string; intro?: ReactNode; className?: string }) {
  const [way, setWay] = useState<InstallWay | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    listenForInstallPrompt();
    const update = () => setWay(installWay());
    update();
    listeners.add(update);
    return () => { listeners.delete(update); };
  }, []);

  if (way === null || way === "installed") return null;

  async function install() {
    const offer = saved;
    if (!offer) return;
    await offer.prompt();
    const { outcome } = await offer.userChoice;
    saved = null;
    if (outcome === "accepted") setDone(true);
    notify();
  }

  return (
    <section className={className ? `gn-install ${className}` : "gn-install"} aria-labelledby="gn-install-title">
      <img className="gn-install__icon" src={icon} alt="" width={48} height={48} onError={(e) => { e.currentTarget.style.display = "none"; }} />
      <div className="gn-install__body">
        <h2 id="gn-install-title" className="gn-install__title">Instalar «{appName}» no telemóvel</h2>
        {done ? (
          <p role="status">Pronto! Vai encontrar o ícone no ecrã principal.</p>
        ) : (
          <>
            <p className="gn-install__intro">{intro ?? "Abre com um toque a partir do ecrã principal, como qualquer app. Não precisa da Play Store nem da App Store."}</p>
            {way === "prompt" ? (
              <Button onClick={install}>Instalar app</Button>
            ) : way === "ios" ? (
              <ol className="gn-install__steps">
                <li>Abra esta página no <strong>Safari</strong>.</li>
                <li>Toque em <strong>Partilhar</strong> <span aria-hidden="true">(o quadrado com a seta para cima)</span>.</li>
                <li>Escolha <strong>Adicionar ao ecrã principal</strong> e depois <strong>Adicionar</strong>.</li>
              </ol>
            ) : (
              <ol className="gn-install__steps">
                <li>Abra o menu do navegador <span aria-hidden="true">⋮</span>.</li>
                <li>Escolha <strong>Instalar app</strong> ou <strong>Adicionar ao ecrã principal</strong>.</li>
              </ol>
            )}
          </>
        )}
      </div>
    </section>
  );
}
