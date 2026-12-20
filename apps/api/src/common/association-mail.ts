import { designedEmailHtml, confirmationCatFallback, confirmationEmail, confirmationHtml, confirmationPlainText, confirmationLang, firstName, type ConfirmationKind, type ConfirmationValues } from "@gn/domain";
import type { ApiOptions, ContactRecipients, OutgoingEmail } from "./options";

/** Where messages for the association go when CONTACT_EMAIL_TO is not set. */
export const DEFAULT_CONTACT_RECIPIENTS: ContactRecipients = { to: "gatosninguem@gmail.com", cc: ["gatosdeninguemvc@gmail.com"] };

/** Sender used when no *_EMAIL_FROM setting is usable. The domain must be verified in Resend. */
export const DEFAULT_EMAIL_FROM = "Gatos de Ninguém <nao-responder@gatosdeninguem.pt>";

/** Webmail domains Resend can never send from: a sender there is always refused, so it is ignored. */
const MAILBOX_DOMAINS = /@(gmail|googlemail|hotmail|outlook|live|msn|yahoo|icloud|me|sapo|aol|proton|protonmail)\.[a-z.]+>?\s*$/i;

/**
 * The sender for one kind of email: the first setting that is filled in and usable, otherwise the default.
 * A blank setting (Render keeps empty values) or a Gmail-style address would make Resend refuse every email.
 */
export function emailFrom(env: Record<string, string | undefined>, ...names: string[]): string {
  for (const name of names) {
    const value = env[name]?.trim();
    if (!value) continue;
    if (MAILBOX_DOMAINS.test(value)) {
      console.warn(`[email] ${name}=${value} ignorado: o Resend só envia de um domínio verificado (por exemplo @gatosdeninguem.pt).`);
      continue;
    }
    return value;
  }
  return DEFAULT_EMAIL_FROM;
}

/** Resend's error, as short readable text for logs and the back office test. */
export async function resendError(res: Response): Promise<string> {
  const body = await res.text().catch(() => "");
  try {
    const parsed = JSON.parse(body) as { message?: string; name?: string };
    if (parsed.message) return `Resend ${res.status}: ${parsed.message}`;
  } catch { /* not JSON */ }
  return `Resend ${res.status}: ${body.slice(0, 300)}`;
}

/**
 * Tells the association by email that a form arrived on the site (adoption, sponsorship, foster home, partner, donated items).
 * The request is already saved in the back office, so a failed email is only logged and never fails the form.
 */
export async function notifyAssociation(options: ApiOptions, form: string, fields: [label: string, value: unknown][], replyTo?: string) {
  const recipients = options.contactRecipients ?? DEFAULT_CONTACT_RECIPIENTS;
  const managementUrl = (options.managementUrl ?? "https://gatosdeninguem.pt/admin").replace(/\/$/, "");
  const lines = fields
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([label, v]) => `${label}: ${typeof v === "boolean" ? (v ? "sim" : "não") : String(v)}`);
  const email: OutgoingEmail = {
    to: recipients.to,
    cc: recipients.cc?.length ? recipients.cc : undefined,
    replyTo: replyTo || undefined,
    subject: `[Site · ${form}] ${String(fields[0]?.[1] ?? "").slice(0, 120)}`.trim(),
    text: [
      `Chegou um pedido pelo site: ${form}.`,
      ``,
      ...lines,
      ``,
      `—`,
      `Está guardado na app de gestão: ${managementUrl}`,
      replyTo ? `Para responder, basta carregar em «Responder»: a resposta vai para ${replyTo}.` : `Esta pessoa não deixou email: contacte-a pelo telefone.`,
    ].join("\n"),
    html: designedEmailHtml({
      siteUrl: options.siteUrl, heading: `Novo pedido: ${form}`,
      body: lines.join("\n"),
      button: { label: "Abrir na app de gestão", url: managementUrl },
      note: replyTo ? `Para responder, basta carregar em «Responder»: a resposta vai para ${replyTo}.` : "Esta pessoa não deixou email: contacte-a pelo telefone.",
    }),
  };
  if (!options.sendEmail) {
    console.warn(`[email] Não configurado (RESEND_API_KEY). Pedido "${form}" só ficou na app de gestão.`);
    return;
  }
  try {
    await options.sendEmail([email]);
  } catch (err) {
    console.error(`[email] Falhou o aviso de "${form}" para ${recipients.to}: ${(err as Error).message}`);
  }
}

/**
 * Sends the person who used a site form the automatic "recebemos o seu pedido" email, in the language of the page
 * they were on (the site adds `lang` to every form). Replies go to the association's inbox. Never fails the form.
 */
export async function confirmRequester(options: ApiOptions, kind: ConfirmationKind, body: unknown, to: string | undefined, values: ConfirmationValues) {
  if (!to) return;
  const lang = confirmationLang(body && typeof body === "object" ? (body as Record<string, unknown>).lang : undefined);
  try {
    const templates = await options.repository.getConfirmationTemplates();
    const text = confirmationEmail(templates, kind, lang, {
      ...values,
      nome: values.nome ? firstName(values.nome) : undefined,
      gato: kind === "adocao" && !values.gato ? confirmationCatFallback[lang] : values.gato,
    });
    if (!text) return;
    if (!options.sendEmail) {
      console.warn(`[email] Não configurado (RESEND_API_KEY). Confirmação "${kind}" para ${to} não enviada.`);
      return;
    }
    const recipients = options.contactRecipients ?? DEFAULT_CONTACT_RECIPIENTS;
    await options.sendEmail([{ to, replyTo: recipients.to, subject: text.subject, text: confirmationPlainText(text, lang, options.siteUrl), html: confirmationHtml(text, lang, options.siteUrl) }]);
  } catch (err) {
    console.error(`[email] Falhou a confirmação "${kind}" para ${to}: ${(err as Error).message}`);
  }
}
