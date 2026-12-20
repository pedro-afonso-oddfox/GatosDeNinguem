import { z } from "zod";
import { contactTopics, type ContactTopic } from "./content";
import { designedEmailHtml, designedEmailText, type DesignedEmail } from "./email-design";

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
  pt: "Um abraço,\nOs voluntários dos Gatos de Ninguém",
  en: "Warm wishes,\nThe Gatos de Ninguém volunteers",
  es: "Un abrazo,\nLos voluntarios de Gatos de Ninguém",
  fr: "Bien amicalement,\nLes bénévoles de Gatos de Ninguém",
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

// ----- The email as people see it: the site's design (email-design.ts), with a button to the cats and a plain-text twin. -----

const emailWords = {
  pt: { button: "Conhecer os nossos gatos", auto: "Este email foi enviado automaticamente. Se quiser acrescentar alguma coisa, basta responder." },
  en: { button: "Meet our cats", auto: "This email was sent automatically. If you'd like to add anything, just reply." },
  es: { button: "Conocer a nuestros gatos", auto: "Este correo se ha enviado automáticamente. Si quiere añadir algo, basta con responder." },
  fr: { button: "Découvrir nos chats", auto: "Cet e-mail a été envoyé automatiquement. Pour ajouter quelque chose, il suffit de répondre." },
} satisfies Record<ConfirmationLang, { button: string; auto: string }>;

function confirmationDesign(text: ConfirmationText, lang: ConfirmationLang, siteUrl = "https://gatosdeninguem.pt"): DesignedEmail {
  const site = siteUrl.replace(/\/$/, "");
  return {
    lang, siteUrl: site, heading: text.subject, body: text.body, note: emailWords[lang].auto,
    button: { label: emailWords[lang].button, url: lang === "pt" ? `${site}/adotar` : `${site}/${lang}/adotar` },
  };
}

export const confirmationHtml = (text: ConfirmationText, lang: ConfirmationLang, siteUrl?: string) => designedEmailHtml(confirmationDesign(text, lang, siteUrl));
export const confirmationPlainText = (text: ConfirmationText, lang: ConfirmationLang, siteUrl?: string) => designedEmailText(confirmationDesign(text, lang, siteUrl));
