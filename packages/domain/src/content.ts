import { z } from "zod";
import { seoFieldsSchema, slugSchema } from "./seo-fields";

/** The languages the public site is shown in besides Portuguese (the original of every text). */
export const translationLangSchema = z.enum(["en", "es", "fr"]);
export type TranslationLang = z.infer<typeof translationLangSchema>;

/**
 * A record's texts in the other languages. Every language and every field is optional: whatever has no
 * translation is shown in Portuguese. `auto`: translated by a machine and not yet checked by the team.
 */
export function translationsSchema<T extends z.ZodRawShape>(fields: T) {
  const one = z.object(fields).partial().extend({ auto: z.boolean().optional() });
  return z.object({ en: one.optional(), es: one.optional(), fr: one.optional() }).optional();
}

export const catStatusSchema = z.enum(["a-recuperar", "para-adocao", "reservado", "adotado"]);
export type CatStatus = z.infer<typeof catStatusSchema>;

const percent = z.number().min(0).max(100);
export const photoPointSchema = z.object({ x: percent, y: percent });
export type PhotoPoint = z.infer<typeof photoPointSchema>;
export const photoCropSchema = z.object({ x: percent, y: percent, w: z.number().min(1).max(100), h: z.number().min(1).max(100) });
export type PhotoCrop = z.infer<typeof photoCropSchema>;

export const photoSchema = z.object({
  /** Absolute URL or a path served by the site, e.g. /demo/gato-1.svg */
  url: z.string().regex(/^(https?:\/\/|\/)/, "Use um URL ou um caminho que comece por /"),
  /** Required: describes the photo for screen readers and image search. */
  alt: z.string().min(3),
  /**
   * The part of the photo that must always show (usually the cat's face), in % from the left and from the top.
   * Where a photo is shown in a different shape (a square card, a wide banner), it is cut around this point.
   */
  focus: photoPointSchema.optional(),
  /** Set when the photo was cropped in the back office: the uncropped photo, kept so the crop can be redone… */
  original: z.string().regex(/^(https?:\/\/|\/)/).optional(),
  /** …and the part of it that was kept, in % of the original's width and height. */
  crop: photoCropSchema.optional(),
});
export type Photo = z.infer<typeof photoSchema>;

export const catSchema = z.object({
  id: z.string(),
  slug: slugSchema,
  name: z.string().min(1),
  sex: z.enum(["macho", "femea"]),
  ageYears: z.number().min(0).max(30),
  status: catStatusSchema,
  summary: z.string().max(200),
  story: z.string(),
  traits: z.array(z.string()).default([]),
  /** "outro" is for special cases the three usual answers don't describe: the team writes it in energyNote. */
  energy: z.enum(["calmo", "equilibrado", "ativo", "outro"]).default("equilibrado"),
  /** The cat's temperament in the team's own words, when energy is "outro" (e.g. "Desconfiado, só com quem conhece"). */
  energyNote: z.string().max(120).optional(),
  goodWithKids: z.boolean().optional(),
  goodWithCats: z.boolean().optional(),
  goodWithDogs: z.boolean().optional(),
  specialNeeds: z.string().optional(),
  sterilized: z.boolean(),
  vaccinated: z.boolean(),
  microchipped: z.boolean(),
  photos: z.array(photoSchema).min(1),
  /** Day the cat came to the shelter, "AAAA-MM-DD". Shown as "No gatil desde março de 2024". */
  arrivedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use uma data, por exemplo 2024-03-15").optional(),
  /** Set the first time status becomes "para-adocao"; shown as "Para adoção desde…". */
  listedAt: z.string().datetime().optional(),
  /** Set when status becomes "adotado"; powers the Finais Felizes section. */
  adoptedAt: z.string().datetime().optional(),
  happyEnding: z
    .object({
      text: z.string(),
      photo: photoSchema.optional(),
      /** GDPR: adopter name and town are only shown with explicit consent. */
      adopterConsent: z.boolean().default(false),
      adopterName: z.string().optional(),
      adopterTown: z.string().optional(),
    })
    .optional(),
  seo: seoFieldsSchema.default({}),
  translations: translationsSchema({ summary: z.string().max(200), story: z.string(), traits: z.array(z.string()), energyNote: z.string(), specialNeeds: z.string(), happyEndingText: z.string() }),
  updatedAt: z.string().datetime(),
});
export type Cat = z.infer<typeof catSchema>;

/** A photo in a page's gallery (the shelter carousel on the home page). */
export const galleryPhotoSchema = photoSchema.extend({
  caption: z.string().max(120).optional(),
  /** Kept in the list but not shown on the site. */
  hidden: z.boolean().optional(),
});
export type GalleryPhoto = z.infer<typeof galleryPhotoSchema>;

/** How the shelter carousel behaves. Autoplay is always off for visitors who ask for reduced motion. */
export const carouselSettingsSchema = z.object({
  autoplay: z.boolean(),
  /** Seconds each photo stays before moving on. */
  intervalSeconds: z.number().int().min(3).max(20),
});
export type CarouselSettings = z.infer<typeof carouselSettingsSchema>;
export const defaultCarouselSettings: CarouselSettings = { autoplay: true, intervalSeconds: 6 };

/** The strolling cat on the site (the logo's cat presenting a cat up for adoption): on or off, and how often it comes. */
export const strollingCatSettingsSchema = z.object({
  on: z.boolean(),
  /** Seconds between the cat leaving and the next one coming in. */
  everySeconds: z.number().int().min(30).max(3600),
});
export type StrollingCatSettings = z.infer<typeof strollingCatSettingsSchema>;
export const defaultStrollingCatSettings: StrollingCatSettings = { on: true, everySeconds: 60 };

/** Editable static pages (Início, Ajudar, SOS Gato, Sobre...). */
export const pageSchema = z.object({
  id: z.string(),
  /** Route path on the public site, e.g. "/" or "/ajudar". */
  path: z.string().regex(/^\/[a-z0-9/-]*$/),
  heading: z.string().min(1),
  intro: z.string(),
  /** Photos shown in a full-width carousel (used on the home page). */
  gallery: z.array(galleryPhotoSchema).default([]),
  carousel: carouselSettingsSchema.default(defaultCarouselSettings),
  /** Only on the home page: the strolling cat's settings, for the whole site. */
  strollingCat: strollingCatSettingsSchema.default(defaultStrollingCatSettings),
  seo: seoFieldsSchema.default({}),
  translations: translationsSchema({ heading: z.string(), intro: z.string() }),
  updatedAt: z.string().datetime(),
});
export type Page = z.infer<typeof pageSchema>;

export const postCategorySchema = z.enum(["urgente", "evento", "campanha", "noticia", "precisamos"]);
export type PostCategory = z.infer<typeof postCategorySchema>;

export const postCategoryLabel: Record<PostCategory, string> = {
  urgente: "Urgente",
  evento: "Evento",
  campanha: "Campanha",
  noticia: "Notícia",
  precisamos: "Precisamos de ajuda",
};

/** When and where an event happens. Events get an automatic promotion a week before (see promocao.ts). */
export const postEventSchema = z.object({
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime().optional(),
  location: z.string().min(2).max(120),
});
export type PostEvent = z.infer<typeof postEventSchema>;

/**
 * A request for help made in the back office (Redes sociais › Pedidos de ajuda): a vet emergency, the shelter
 * running short of something, or volunteers needed for cleaning. It is a news post on the site and is posted
 * on the social networks from `startsAt`, again every `everyDays`, until `until` or until it is marked resolved.
 */
export const appealKindSchema = z.enum(["emergencia-veterinaria", "falta-recursos", "voluntarios-limpeza"]);
export type AppealKind = z.infer<typeof appealKindSchema>;
export const appealKindLabel: Record<AppealKind, string> = {
  "emergencia-veterinaria": "Emergência veterinária",
  "falta-recursos": "Falta de recursos no gatil",
  "voluntarios-limpeza": "Voluntários para limpeza",
};
export const appealAskSchema = z.enum(["donativos", "padrinhos", "familia-temporaria", "voluntarios", "bens"]);
export type AppealAsk = z.infer<typeof appealAskSchema>;
export const appealAskLabel: Record<AppealAsk, string> = {
  donativos: "Donativos",
  padrinhos: "Padrinhos",
  "familia-temporaria": "Famílias temporárias",
  voluntarios: "Voluntários",
  bens: "Ração, areia ou outros bens",
};
export const postAppealSchema = z.object({
  kind: appealKindSchema,
  asks: z.array(appealAskSchema).min(1, "Escolha pelo menos uma forma de ajudar."),
  /** The cat it is about (vet emergencies). */
  catId: z.string().optional(),
  /** What is missing, e.g. "Areia e ração húmida para gatinhos". */
  needs: z.string().max(300).optional(),
  /** When volunteers are needed, e.g. "Sábado, 10h às 13h". */
  when: z.string().max(120).optional(),
  /** First publication on the social networks. */
  startsAt: z.string().datetime(),
  /** Repost every N days (0: only once). */
  everyDays: z.number().int().min(0).max(30),
  /** Last day it is posted. Without it, it keeps being posted until it is marked resolved. */
  until: z.string().datetime().optional(),
  resolvedAt: z.string().datetime().optional(),
});
export type PostAppeal = z.infer<typeof postAppealSchema>;

/** Announcements feed (Notícias). One post can later be sent to every channel. */
export const postSchema = z.object({
  id: z.string(),
  slug: slugSchema,
  title: z.string().min(1).max(120),
  category: postCategorySchema,
  summary: z.string().max(240),
  body: z.string(),
  photo: photoSchema.optional(),
  publishedAt: z.string().datetime(),
  /** Optional call to action, e.g. "Inscrever no Open Day". */
  cta: z.object({ label: z.string(), href: z.string() }).optional(),
  /** Only for category "evento". */
  event: postEventSchema.optional(),
  /** Only for help requests made in Redes sociais. */
  appeal: postAppealSchema.optional(),
  seo: seoFieldsSchema.default({}),
  translations: translationsSchema({ title: z.string().max(120), summary: z.string().max(240), body: z.string(), ctaLabel: z.string() }),
  updatedAt: z.string().datetime(),
});
export type Post = z.infer<typeof postSchema>;
export const postInputSchema = postSchema.omit({ id: true, updatedAt: true });
export type PostInput = z.infer<typeof postInputSchema>;

/** Adopted cats with the adopter details removed unless they consented. */
export function publicHappyEnding(cat: Cat) {
  if (cat.status !== "adotado" || !cat.happyEnding) return undefined;
  const h = cat.happyEnding;
  return {
    text: h.text,
    photo: h.photo,
    adopterName: h.adopterConsent ? h.adopterName : undefined,
    adopterTown: h.adopterConsent ? h.adopterTown : undefined,
  };
}

export function sortNewestFirst<T extends { publishedAt: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}

export const partnerCategorySchema = z.enum(["veterinario", "loja-animais", "restauracao", "comercio", "servicos", "outro"]);
export type PartnerCategory = z.infer<typeof partnerCategorySchema>;
export const partnerCategoryLabel: Record<PartnerCategory, string> = {
  veterinario: "Clínica veterinária",
  "loja-animais": "Loja de animais",
  restauracao: "Café e restauração",
  comercio: "Comércio",
  servicos: "Serviços",
  outro: "Outro",
};

/** A benefit a partner offers. With an id and a Patinhas cost it can be taken in exchange for Patinhas. */
export const perkSchema = z.object({
  /** Stable id so a perk can be taken with Patinhas. */
  id: z.string().regex(/^[a-z0-9-]+$/).optional(),
  description: z.string().min(3),
  /** Who can use it today, before the rewards system exists. */
  audience: z.enum(["amigos", "voluntarios", "todos"]).default("amigos"),
  patinhasCost: z.number().int().positive().optional(),
  minLevel: z.number().int().min(1).max(5).optional(),
  monthlyLimitPerPerson: z.number().int().positive().optional(),
  translations: translationsSchema({ description: z.string() }),
});
export type Perk = z.infer<typeof perkSchema>;

export const partnerSchema = z.object({
  id: z.string(),
  slug: slugSchema,
  name: z.string().min(1),
  category: partnerCategorySchema,
  town: z.string(),
  address: z.string().optional(),
  website: z.string().url().optional(),
  logo: photoSchema.optional(),
  why: z.string().max(280).optional(),
  perks: z.array(perkSchema).default([]),
  translations: translationsSchema({ why: z.string().max(280) }),
  active: z.boolean().default(true),
  since: z.string().datetime(),
});
export type Partner = z.infer<typeof partnerSchema>;

export const partnerApplicationSchema = z.object({
  businessName: z.string({ required_error: "Indique o nome do negócio" }).min(2, "Indique o nome do negócio"),
  contactName: z.string({ required_error: "Indique o seu nome" }).min(2, "Indique o seu nome"),
  email: z.string({ required_error: "Indique um email válido" }).email("Indique um email válido"),
  phone: z.string().optional(),
  town: z.string({ required_error: "Indique a localidade" }).min(2, "Indique a localidade"),
  offer: z.string().max(1000).optional(),
  consent: z.literal(true, { errorMap: () => ({ message: "Precisa de aceitar para o contactarmos" }) }),
});
export type PartnerApplication = z.infer<typeof partnerApplicationSchema>;

/** First contact from someone who wants to meet a cat. Screening happens with the team. */
export const adoptionInterestSchema = z.object({
  catSlug: slugSchema.optional(),
  name: z.string({ required_error: "Indique o seu nome" }).min(2, "Indique o seu nome"),
  phone: z.string({ required_error: "Indique um telefone com pelo menos 9 números" }).min(9, "Indique um telefone com pelo menos 9 números"),
  email: z.string().email("Indique um email válido").optional().or(z.literal("")),
  town: z.string({ required_error: "Indique onde vive" }).min(2, "Indique onde vive"),
  bestTime: z.enum(["manha", "tarde", "noite", "qualquer"]).default("qualquer"),
  message: z.string().max(1000).optional(),
  consent: z.literal(true, { errorMap: () => ({ message: "Precisa de aceitar para o contactarmos" }) }),
});
export type AdoptionInterest = z.infer<typeof adoptionInterestSchema>;

/** Numbers on the home page. Edited by the team in the back office. */
export const impactSchema = z.object({
  catsInShelter: z.number().int().min(0),
  adoptionsThisYear: z.number().int().min(0),
  sterilizationsThisYear: z.number().int().min(0),
  volunteers: z.number().int().min(0),
  campaign: z
    .object({
      title: z.string(),
      current: z.number().min(0),
      goal: z.number().positive(),
      unit: z.string(),
      href: z.string(),
      translations: translationsSchema({ title: z.string(), unit: z.string() }),
    })
    .optional(),
  /** Shown under the numbers so visitors know how fresh they are. */
  updatedAt: z.string().datetime(),
});
export type Impact = z.infer<typeof impactSchema>;

export const newsletterSignupSchema = z.object({
  email: z.string({ required_error: "Indique um email válido" }).email("Indique um email válido"),
  interests: z.array(z.enum(["adocao", "voluntariado", "eventos", "campanhas"])).default([]),
  consent: z.literal(true, { errorMap: () => ({ message: "Precisa de aceitar para receber emails" }) }),
});
export type NewsletterSignup = z.infer<typeof newsletterSignupSchema>;

/** Topics of the "Contactos" form. The site never shows an email address: every message arrives through this form. */
export const contactTopics = {
  geral: "Pergunta geral",
  adocao: "Adoção",
  ajudar: "Donativos, voluntariado e apadrinhamento",
  loja: "Loja solidária (donativos com oferta)",
  reclamacao: "Reclamação",
  dados: "Os meus dados pessoais (RGPD)",
  imprensa: "Imprensa e parcerias",
} as const;
export type ContactTopic = keyof typeof contactTopics;
export const isContactTopic = (value: unknown): value is ContactTopic => typeof value === "string" && value in contactTopics;

export const contactMessageSchema = z.object({
  name: z.string({ required_error: "Indique o seu nome" }).trim().min(2, "Indique o seu nome").max(120),
  email: z.string({ required_error: "Indique um email válido para lhe respondermos" }).trim().email("Indique um email válido para lhe respondermos"),
  phone: z.string().trim().max(30).optional(),
  topic: z.enum(Object.keys(contactTopics) as [ContactTopic, ...ContactTopic[]], { errorMap: () => ({ message: "Escolha o assunto" }) }),
  /** Shop order code, when the message is about an order. */
  orderCode: z.string().trim().max(30).optional(),
  message: z.string({ required_error: "Escreva a sua mensagem" }).trim().min(10, "Escreva a sua mensagem (pelo menos 10 letras)").max(4000, "A mensagem é demasiado longa (máximo 4000 letras)"),
  consent: z.literal(true, { errorMap: () => ({ message: "Precisa de aceitar para lhe respondermos" }) }),
});
export type ContactMessage = z.infer<typeof contactMessageSchema>;

export const catInputSchema = catSchema.omit({ id: true, updatedAt: true });
export type CatInput = z.infer<typeof catInputSchema>;

export function ageLabel(ageYears: number): string {
  if (ageYears < 1) return "Bebé (menos de 1 ano)";
  if (ageYears === 1) return "1 ano";
  return `${ageYears} anos`;
}

export function isSenior(cat: Pick<Cat, "ageYears">): boolean {
  return cat.ageYears >= 10;
}

export const statusLabel: Record<CatStatus, string> = {
  "a-recuperar": "A recuperar",
  "para-adocao": "Procura família",
  reservado: "Reservado",
  adotado: "Já foi adotado",
};

/**
 * A cat's page on the site. One address for its whole life, whatever its status: the page itself shows the adoption
 * details while it waits and its happy ending once adopted, so no address is created or dropped when the status
 * changes (good for shared links and search engines). The old /adotar/<slug> addresses redirect here permanently.
 */
export const catPath = (slug: string) => `/gatos/${slug}`;
