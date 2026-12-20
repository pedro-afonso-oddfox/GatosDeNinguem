import { z } from "zod";
import { contactTopics, type ContactTopic } from "./content";

/**
 * Automatic "recebemos o seu pedido" emails: whoever sends something through the site gets a short, warm
 * confirmation at once, in the language of the page they used. One template per kind of request, which the
 * team can change in the management app (Avisos › Emails de confirmação).
 */

export const confirmationKinds = ["contacto", "adocao", "apadrinhar", "familia-temporaria", "parceiro", "doacao-loja"] as const;
export type ConfirmationKind = (typeof confirmationKinds)[number];

export const confirmationKindLabel: Record<ConfirmationKind, string> = {
  contacto: "Mensagem de contacto",
  adocao: "Quero conhecer (adoção)",
  apadrinhar: "Quero apadrinhar",
  "familia-temporaria": "Família temporária",
  parceiro: "Seja parceiro",
  "doacao-loja": "Doar artigos à loja",
};

export const confirmationLangs = ["pt", "en", "es", "fr"] as const;
export type ConfirmationLang = (typeof confirmationLangs)[number];
export const confirmationLangLabel: Record<ConfirmationLang, string> = { pt: "Português", en: "Inglês", es: "Espanhol", fr: "Francês" };

/** Reads the page language a form was sent from; anything unknown is Portuguese. */
export const confirmationLang = (value: unknown): ConfirmationLang =>
  typeof value === "string" && (confirmationLangs as readonly string[]).includes(value) ? (value as ConfirmationLang) : "pt";

/** The contact form's subjects in each language (the site's form shows the same ones). */
export const contactTopicLabels: Record<ConfirmationLang, Record<ContactTopic, string>> = {
  pt: contactTopics,
  en: { geral: "General question", adocao: "Adoption", ajudar: "Donations, volunteering and sponsorship", loja: "Charity shop (donations with a gift)", reclamacao: "Complaint", dados: "My personal data (GDPR)", imprensa: "Press and partnerships" },
  es: { geral: "Pregunta general", adocao: "Adopción", ajudar: "Donativos, voluntariado y apadrinamiento", loja: "Tienda solidaria (donativos con regalo)", reclamacao: "Reclamación", dados: "Mis datos personales (RGPD)", imprensa: "Prensa y colaboraciones" },
  fr: { geral: "Question générale", adocao: "Adoption", ajudar: "Dons, bénévolat et parrainage", loja: "Boutique solidaire (dons avec cadeau)", reclamacao: "Réclamation", dados: "Mes données personnelles (RGPD)", imprensa: "Presse et partenariats" },
};

/** Words between braces that are swapped for the request's details. Unknown ones are left out. */
export const confirmationPlaceholders = {
  nome: "o primeiro nome de quem escreveu",
  gato: "o nome do gato, na adoção e no apadrinhar",
  assunto: "o assunto escolhido no contacto",
} as const;
/** Used for {gato} when someone asks to meet "a cat" without choosing one. */
export const confirmationCatFallback: Record<ConfirmationLang, string> = { pt: "um dos nossos gatos", en: "one of our cats", es: "uno de nuestros gatos", fr: "l'un de nos chats" };

export type ConfirmationValues = Partial<Record<keyof typeof confirmationPlaceholders, string>>;

const textSchema = z.object({
  subject: z.string().trim().min(3, "Escreva o assunto do email").max(160, "Assunto demasiado longo (máximo 160 letras)"),
  body: z.string().trim().min(10, "Escreva o texto do email").max(4000, "Texto demasiado longo (máximo 4000 letras)"),
});
export type ConfirmationText = z.infer<typeof textSchema>;

export const confirmationTemplateSchema = z.object({
  /** Switched off: nobody gets this confirmation. */
  on: z.boolean(),
  pt: textSchema,
  en: textSchema,
  es: textSchema,
  fr: textSchema,
});
export type ConfirmationTemplate = z.infer<typeof confirmationTemplateSchema>;

export const confirmationTemplatesSchema = z.object(
  Object.fromEntries(confirmationKinds.map((k) => [k, confirmationTemplateSchema])) as Record<ConfirmationKind, typeof confirmationTemplateSchema>,
);
export type ConfirmationTemplates = z.infer<typeof confirmationTemplatesSchema>;

const sign = {
  pt: "Um abraço,\nA equipa Gatos de Ninguém",
  en: "Warm wishes,\nThe Gatos de Ninguém team",
  es: "Un abrazo,\nEl equipo de Gatos de Ninguém",
  fr: "Bien amicalement,\nL'équipe Gatos de Ninguém",
} satisfies Record<ConfirmationLang, string>;

const t = (subject: string, lines: string[], lang: ConfirmationLang): ConfirmationText => ({ subject, body: [...lines, "", sign[lang]].join("\n") });

/** The texts the site starts with, written for each kind of request and language. */
export const defaultConfirmationTemplates: ConfirmationTemplates = {
  contacto: {
    on: true,
    pt: t("Recebemos a sua mensagem", ["Olá {nome},", "", "Obrigado por nos escrever! Recebemos a sua mensagem sobre «{assunto}».", "Somos uma associação de voluntários: respondemos assim que possível, normalmente em poucos dias."], "pt"),
    en: t("We've received your message", ["Hello {nome},", "", "Thank you for writing to us! We've received your message about “{assunto}”.", "We're a volunteer-run association: we'll reply as soon as we can, usually within a few days."], "en"),
    es: t("Hemos recibido su mensaje", ["Hola, {nome}:", "", "¡Gracias por escribirnos! Hemos recibido su mensaje sobre «{assunto}».", "Somos una asociación de voluntarios: responderemos lo antes posible, normalmente en pocos días."], "es"),
    fr: t("Nous avons bien reçu votre message", ["Bonjour {nome},", "", "Merci de nous avoir écrit ! Nous avons bien reçu votre message au sujet de « {assunto} ».", "Nous sommes une association de bénévoles : nous vous répondrons dès que possible, en général sous quelques jours."], "fr"),
  },
  adocao: {
    on: true,
    pt: t("Recebemos o seu pedido para conhecer {gato}", ["Olá {nome},", "", "Que bom que quer conhecer {gato}! Recebemos o seu pedido.", "Vamos ligar-lhe assim que possível para combinar uma visita e responder às suas perguntas."], "pt"),
    en: t("We've received your request to meet {gato}", ["Hello {nome},", "", "We're so glad you'd like to meet {gato}! We've received your request.", "We'll call you as soon as we can to arrange a visit and answer your questions."], "en"),
    es: t("Hemos recibido su solicitud para conocer a {gato}", ["Hola, {nome}:", "", "¡Qué alegría que quiera conocer a {gato}! Hemos recibido su solicitud.", "Le llamaremos lo antes posible para concertar una visita y responder a sus preguntas."], "es"),
    fr: t("Nous avons bien reçu votre demande pour rencontrer {gato}", ["Bonjour {nome},", "", "Quelle joie que vous souhaitiez rencontrer {gato} ! Nous avons bien reçu votre demande.", "Nous vous appellerons dès que possible pour organiser une visite et répondre à vos questions."], "fr"),
  },
  apadrinhar: {
    on: true,
    pt: t("Obrigado por querer apadrinhar {gato}", ["Olá {nome},", "", "Muito obrigado por querer apadrinhar {gato}! Recebemos o seu pedido.", "Entramos em contacto assim que possível para confirmar tudo consigo."], "pt"),
    en: t("Thank you for sponsoring {gato}", ["Hello {nome},", "", "Thank you so much for wanting to sponsor {gato}! We've received your request.", "We'll be in touch as soon as we can to confirm everything with you."], "en"),
    es: t("Gracias por querer apadrinar a {gato}", ["Hola, {nome}:", "", "¡Muchas gracias por querer apadrinar a {gato}! Hemos recibido su solicitud.", "Nos pondremos en contacto con usted lo antes posible para confirmarlo todo."], "es"),
    fr: t("Merci de vouloir parrainer {gato}", ["Bonjour {nome},", "", "Merci beaucoup de vouloir parrainer {gato} ! Nous avons bien reçu votre demande.", "Nous vous contacterons dès que possible pour tout confirmer avec vous."], "fr"),
  },
  "familia-temporaria": {
    on: true,
    pt: t("Recebemos o seu pedido para ser família temporária", ["Olá {nome},", "", "Obrigado por querer abrir a sua casa a um gato que precisa! Recebemos o seu pedido.", "Vamos ligar-lhe assim que possível para conversarmos e explicarmos como funciona."], "pt"),
    en: t("We've received your foster home request", ["Hello {nome},", "", "Thank you for wanting to open your home to a cat in need! We've received your request.", "We'll call you as soon as we can to have a chat and explain how it works."], "en"),
    es: t("Hemos recibido su solicitud de casa de acogida", ["Hola, {nome}:", "", "¡Gracias por querer abrir su casa a un gato que lo necesita! Hemos recibido su solicitud.", "Le llamaremos lo antes posible para hablar y explicarle cómo funciona."], "es"),
    fr: t("Nous avons bien reçu votre demande de famille d'accueil", ["Bonjour {nome},", "", "Merci de vouloir ouvrir votre maison à un chat qui en a besoin ! Nous avons bien reçu votre demande.", "Nous vous appellerons dès que possible pour en parler et vous expliquer comment cela fonctionne."], "fr"),
  },
  parceiro: {
    on: true,
    pt: t("Recebemos o seu pedido de parceria", ["Olá {nome},", "", "Obrigado por querer ser parceiro dos Gatos de Ninguém! Recebemos o seu pedido.", "Entramos em contacto assim que possível para falarmos sobre como podemos colaborar."], "pt"),
    en: t("We've received your partnership request", ["Hello {nome},", "", "Thank you for wanting to partner with Gatos de Ninguém! We've received your request.", "We'll be in touch as soon as we can to talk about how we can work together."], "en"),
    es: t("Hemos recibido su solicitud de colaboración", ["Hola, {nome}:", "", "¡Gracias por querer colaborar con Gatos de Ninguém! Hemos recibido su solicitud.", "Nos pondremos en contacto lo antes posible para hablar de cómo podemos colaborar."], "es"),
    fr: t("Nous avons bien reçu votre demande de partenariat", ["Bonjour {nome},", "", "Merci de vouloir devenir partenaire de Gatos de Ninguém ! Nous avons bien reçu votre demande.", "Nous vous contacterons dès que possible pour voir ensemble comment collaborer."], "fr"),
  },
  "doacao-loja": {
    on: true,
    pt: t("Recebemos a sua oferta para a loja solidária", ["Olá {nome},", "", "Muito obrigado por querer doar à nossa loja solidária! Recebemos a sua oferta.", "Entramos em contacto assim que possível para combinarmos a entrega."], "pt"),
    en: t("We've received your donation offer for the charity shop", ["Hello {nome},", "", "Thank you so much for wanting to donate to our charity shop! We've received your offer.", "We'll be in touch as soon as we can to arrange the handover."], "en"),
    es: t("Hemos recibido su oferta para la tienda solidaria", ["Hola, {nome}:", "", "¡Muchas gracias por querer donar a nuestra tienda solidaria! Hemos recibido su oferta.", "Nos pondremos en contacto lo antes posible para acordar la entrega."], "es"),
    fr: t("Nous avons bien reçu votre don pour la boutique solidaire", ["Bonjour {nome},", "", "Merci beaucoup de vouloir faire un don à notre boutique solidaire ! Nous avons bien reçu votre proposition.", "Nous vous contacterons dès que possible pour organiser la remise."], "fr"),
  },
};

/** Saved templates, with any missing kind (one added later) filled in from the defaults. */
export function withDefaultConfirmations(saved: unknown): ConfirmationTemplates {
  const value = saved && typeof saved === "object" ? (saved as Record<string, unknown>) : {};
  return Object.fromEntries(
    confirmationKinds.map((k) => {
      const parsed = confirmationTemplateSchema.safeParse(value[k]);
      return [k, parsed.success ? parsed.data : structuredClone(defaultConfirmationTemplates[k])];
    }),
  ) as ConfirmationTemplates;
}

/** Swaps {nome}, {gato}… for the request's details. A missing value disappears without leaving the braces behind. */
export function fillConfirmation(text: string, values: ConfirmationValues): string {
  return text
    .replace(/\{(\w+)\}/g, (whole, key: string) => (key in confirmationPlaceholders ? (values[key as keyof ConfirmationValues] ?? "").trim() : whole))
    .replace(/[ \t]+([,.!?:;])/g, "$1")
    .replace(/[ \t]{2,}/g, " ");
}

/** The confirmation one person gets, in their language. */
export function confirmationEmail(templates: ConfirmationTemplates, kind: ConfirmationKind, lang: ConfirmationLang, values: ConfirmationValues): ConfirmationText | undefined {
  const template = templates[kind];
  if (!template.on) return undefined;
  const text = template[lang];
  return { subject: fillConfirmation(text.subject, values).replace(/\s+/g, " ").trim(), body: fillConfirmation(text.body, values).trim() };
}

// ----- The email as people see it: the site's look (white card, black ink, a touch of yellow), with a plain-text twin. -----

const emailWords = {
  pt: { button: "Conhecer os nossos gatos", auto: "Este email foi enviado automaticamente. Se quiser acrescentar alguma coisa, basta responder.", visits: "Visitas ao gatil só com marcação" },
  en: { button: "Meet our cats", auto: "This email was sent automatically. If you'd like to add anything, just reply.", visits: "Shelter visits by appointment only" },
  es: { button: "Conocer a nuestros gatos", auto: "Este correo se ha enviado automáticamente. Si quiere añadir algo, basta con responder.", visits: "Visitas al refugio solo con cita previa" },
  fr: { button: "Découvrir nos chats", auto: "Cet e-mail a été envoyé automatiquement. Pour ajouter quelque chose, il suffit de répondre.", visits: "Visites du refuge uniquement sur rendez-vous" },
} satisfies Record<ConfirmationLang, { button: string; auto: string; visits: string }>;

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** The same colours and type as the site (packages/ui styles.css): ink #221e20, warm grey page, yellow "olhos de gato". */
const ink = "#221e20", muted = "#6b6461", page = "#f5f3f1", accent = "#ffc83d";
const font = "Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

/**
 * Wraps a confirmation in the site's design. Table layout and inline styles, because that is what Gmail, Outlook and
 * phone mail apps all show the same way. The logo is a PNG on the site (mail apps do not show SVG).
 */
export function confirmationHtml(text: ConfirmationText, lang: ConfirmationLang, siteUrl = "https://gatosdeninguem.pt"): string {
  const site = siteUrl.replace(/\/$/, "");
  const w = emailWords[lang];
  const paragraphs = text.body.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)
    .map((p) => `<p style="margin:0 0 16px;font-family:${font};font-size:16px;line-height:1.6;color:${ink};">${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
    .join("\n");
  const adopt = lang === "pt" ? `${site}/adotar` : `${site}/${lang}/adotar`;
  const home = lang === "pt" ? site : `${site}/${lang}`;
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>${escapeHtml(text.subject)}</title>
</head>
<body style="margin:0;padding:0;background:${page};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(text.body.split("\n").find((l, i) => i > 0 && l.trim()) ?? "")}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${page};">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
<tr><td align="center" style="padding:0 0 24px;">
<a href="${home}" style="text-decoration:none;"><img src="${site}/email/logo.png" width="180" alt="Gatos de Ninguém" style="display:block;width:180px;max-width:60%;height:auto;border:0;"></a>
</td></tr>
<tr><td style="background:#ffffff;border-radius:16px;padding:36px 32px 28px;box-shadow:0 1px 3px rgba(34,30,32,0.08);">
<div style="width:40px;height:4px;background:${accent};border-radius:2px;margin:0 0 20px;font-size:0;line-height:0;">&nbsp;</div>
<h1 style="margin:0 0 24px;font-family:${font};font-size:22px;line-height:1.3;font-weight:700;letter-spacing:-0.01em;color:${ink};">${escapeHtml(text.subject)}</h1>
${paragraphs}
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 4px;"><tr>
<td style="background:${ink};border-radius:999px;"><a href="${adopt}" style="display:inline-block;padding:13px 24px;font-family:${font};font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:999px;">${escapeHtml(w.button)}</a></td>
</tr></table>
</td></tr>
<tr><td align="center" style="padding:24px 16px 0;font-family:${font};font-size:13px;line-height:1.6;color:${muted};">
${escapeHtml(w.auto)}<br><br>
<strong style="color:${ink};">Associação Gatos de Ninguém</strong><br>
Viana do Castelo · ${escapeHtml(w.visits)}<br>
<a href="${home}" style="color:${ink};text-decoration:underline;">gatosdeninguem.pt</a>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

/** The plain-text twin of the same email, for mail apps that do not show HTML. */
export function confirmationPlainText(text: ConfirmationText, lang: ConfirmationLang, siteUrl = "https://gatosdeninguem.pt"): string {
  const site = siteUrl.replace(/\/$/, "");
  return `${text.body}\n\n—\n${emailWords[lang].auto}\nAssociação Gatos de Ninguém · ${site.replace(/^https?:\/\//, "")}`;
}
