import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Notice, runsInstalled } from "@gn/ui";
import { errorMessage, useApi } from "./api";
import { useTeam } from "./equipa";

type State = "a-ver" | "sem-suporte" | "instalar-primeiro" | "bloqueado" | "desligado" | "ligado";

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

function keyBytes(base64url: string) {
  const b64 = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

async function currentSubscription() {
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}

/**
 * "Receber alertas neste telemóvel": a cat that looks ill, a dose nobody can give, and the like reach every volunteer
 * as a notification, even with the app closed. One button; the phone asks for permission once.
 */
export function PhoneAlerts() {
  const api = useApi();
  const qc = useQueryClient();
  const { session } = useTeam();
  const status = useQuery({ queryKey: ["phone-alerts"], queryFn: () => api.phoneAlerts(), enabled: !!session?.accountId });
  const [state, setState] = useState<State>("a-ver");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      // An iPhone only shows notifications for apps added to the home screen.
      setState(isIos() && !runsInstalled() ? "instalar-primeiro" : "sem-suporte");
      return;
    }
    if (Notification.permission === "denied") { setState("bloqueado"); return; }
    currentSubscription().then((s) => setState(s && Notification.permission === "granted" ? "ligado" : "desligado")).catch(() => setState("desligado"));
  }, []);

  if (!session?.accountId || !status.data?.on || state === "a-ver" || state === "sem-suporte") return null;

  async function turnOn() {
    setBusy(true);
    setError(undefined);
    try {
      if ((await Notification.requestPermission()) !== "granted") { setState("bloqueado"); return; }
      const reg = await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(status.data!.publicKey!) }));
      await api.addAlertPhone(sub.toJSON());
      setState("ligado");
      void qc.invalidateQueries({ queryKey: ["phone-alerts"] });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    setBusy(true);
    try {
      const sub = await currentSubscription();
      if (sub) { await api.removeAlertPhone(sub.endpoint).catch(() => undefined); await sub.unsubscribe(); }
      setState("desligado");
    } finally {
      setBusy(false);
    }
  }

  if (state === "ligado") {
    return (
      <p className="small muted alertas-ok">
        🔔 Este telemóvel recebe os alertas do gatil. <Button variant="quiet" onClick={() => void turnOff()} disabled={busy}>Desligar</Button>
      </p>
    );
  }
  return (
    <section className="bo-card alertas-cartao gn-stack gn-stack--s" aria-labelledby="alertas-titulo">
      <h2 id="alertas-titulo">🔔 Receber alertas do gatil neste telemóvel</h2>
      <p>Quando alguém sinaliza um gato doente ou uma medicação que ninguém consegue dar, recebe logo um aviso, mesmo com a app fechada.</p>
      {state === "instalar-primeiro" ? (
        <p><strong>No iPhone, primeiro instale a app</strong> (Partilhar → Adicionar ao ecrã principal) e abra-a a partir do ícone.</p>
      ) : state === "bloqueado" ? (
        <Notice tone="warning" title="Os avisos estão bloqueados neste telemóvel">
          <p>Abra as definições do telemóvel, procure esta app (ou o navegador) e permita as notificações. Depois volte aqui.</p>
        </Notice>
      ) : (
        <div><Button onClick={() => void turnOn()} disabled={busy}>{busy ? "A ligar…" : "Receber alertas"}</Button></div>
      )}
      {error ? <Notice tone="error" title="Não foi possível ligar os alertas">{error}</Notice> : null}
    </section>
  );
}
