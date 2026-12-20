import type { CatAlertSent, CatAlertSubscriber, ConfirmationKind, ConfirmationLang, ConfirmationTemplates } from "@gn/domain";

/** A sign-up as managers see it: no device keys, preferences already in words. */
export type AlertSubscriberView = Omit<CatAlertSubscriber, "push" | "pendingFilters" | "confirmationSentAt"> & { device?: string; preferences: string };
export type AlertsOverview = { setup: { email: boolean; push: boolean }; subscribers: AlertSubscriberView[]; sent: CatAlertSent[] };

/** "Avisem-me quando chegarem gatos": who asked, and what went out. */
export interface AlertasApi {
  alertsOverview(): Promise<AlertsOverview>;
  removeAlertSubscriber(id: string): Promise<void>;
  resendCatAlert(catId: string): Promise<CatAlertSent>;
  /** Whether the site can send email, and where its messages (contact form, requests) go. */
  emailStatus(): Promise<EmailStatus>;
  /** Sends one test email to the association's inbox. Fails with Resend's own reason. */
  sendTestEmail(): Promise<{ ok: true; to: string; cc: string[] }>;
  /** The automatic "recebemos o seu pedido" emails, and who translates them (null: nobody, other languages are edited by hand). */
  confirmationTemplates(): Promise<{ templates: ConfirmationTemplates; translator: string | null }>;
  saveConfirmationTemplates(t: ConfirmationTemplates): Promise<ConfirmationTemplates>;
  /** Sends one confirmation, with made-up details, to the association's inbox. */
  sendConfirmationExample(kind: ConfirmationKind, lang: ConfirmationLang): Promise<{ ok: true; to: string }>;
}

export type EmailStatus = { on: boolean; from: string | null; to: string; cc: string[] };

type Call = <T>(method: string, path: string, body?: unknown) => Promise<T>;

export const alertasHttp = (call: Call): AlertasApi => ({
  alertsOverview: () => call("GET", "/alertas/gestao"),
  removeAlertSubscriber: (id) => call("DELETE", `/alertas/gestao/${id}`),
  resendCatAlert: (catId) => call("POST", `/alertas/gestao/gatos/${catId}/enviar`),
  emailStatus: () => call("GET", "/contacto/estado"),
  sendTestEmail: () => call("POST", "/contacto/teste"),
  confirmationTemplates: () => call("GET", "/contacto/confirmacoes"),
  saveConfirmationTemplates: (t) => call("PUT", "/contacto/confirmacoes", t),
  sendConfirmationExample: (kind, lang) => call("POST", `/contacto/confirmacoes/${kind}/exemplo`, { lang }),
});
