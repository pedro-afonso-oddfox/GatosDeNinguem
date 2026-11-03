import { z } from "zod";
import type { NewsletterSignup, Post, PostEvent } from "./content";

/**
 * Event promotion: a week before each event the association's Facebook Page and Instagram
 * get a post and/or story and newsletter subscribers get an email. A draft is made as soon as
 * the event is saved; a manager reviews it once and it goes out on its own on the day.
 */
export const promotionChannelSchema = z.enum(["facebook-post", "facebook-story", "instagram-post", "instagram-story", "tiktok", "email"]);
export type PromotionChannel = z.infer<typeof promotionChannelSchema>;
export const promotionChannels = promotionChannelSchema.options;

export const promotionChannelLabel: Record<PromotionChannel, string> = {
  "facebook-post": "Publicação no Facebook",
  "facebook-story": "Story no Facebook",
  "instagram-post": "Publicação no Instagram",
  "instagram-story": "Story no Instagram",
  tiktok: "Publicação no TikTok",
  email: "Email aos subscritores",
};

export const promotionStatusSchema = z.enum(["rascunho", "aprovada", "a-publicar", "publicada", "com-erros", "cancelada"]);
export type PromotionStatus = z.infer<typeof promotionStatusSchema>;

export const promotionStatusLabel: Record<PromotionStatus, string> = {
  rascunho: "Por aprovar",
  aprovada: "Agendada",
  "a-publicar": "A publicar",
  publicada: "Publicada",
  "com-erros": "Com erros",
  cancelada: "Cancelada",
};

export const channelResultSchema = z.object({
  ok: z.boolean(),
  at: z.string().datetime(),
  /** The id Meta or the email provider gave the published item. */
  externalId: z.string().optional(),
  /** E.g. "Enviado a 12 subscritores". */
  detail: z.string().optional(),
  error: z.string().optional(),
});
export type ChannelResult = z.infer<typeof channelResultSchema>;

/** Instagram captions are cut at 2200 characters. */
export const SOCIAL_TEXT_MAX = 2200;
export const PROMOTION_DAYS_BEFORE = 7;

/**
 * What made the publication. Events and help requests ("apelo") follow a news post; the others follow a cat
 * and are made by the automatic triggers (see redes-sociais.ts).
 */
export const promotionSourceSchema = z.enum(["evento", "apelo", "gato-do-dia", "gato-novo", "final-feliz", "a-espera"]);
export type PromotionSource = z.infer<typeof promotionSourceSchema>;
export const promotionSourceLabel: Record<PromotionSource, string> = {
  evento: "Evento",
  apelo: "Pedido de ajuda",
  "gato-do-dia": "Gato do dia",
  "gato-novo": "Gato novo",
  "final-feliz": "Final feliz",
  "a-espera": "À espera há mais tempo",
};

export const promotionSchema = z.object({
  id: z.string(),
  source: promotionSourceSchema.default("evento"),
  /** One publication per thing: the post id for events and help requests, "gato-novo:<cat id>" and so on for the rest. */
  sourceKey: z.string().optional(),
  /** The news post (events and help requests). */
  postId: z.string().optional(),
  /** The cat it shows (automatic cat publications). */
  catId: z.string().optional(),
  /** Title for the list: the post title or the cat's name. */
  postTitle: z.string(),
  postSlug: z.string().optional(),
  /** Where the publication points, as a path on the site (e.g. /adotar/mia). Events and help requests use their post. */
  link: z.string().optional(),
  eventStartsAt: z.string().datetime().optional(),
  scheduledFor: z.string().datetime(),
  /** Repost every N days after the first publication (0 or unset: once). */
  repeatEveryDays: z.number().int().min(0).max(90).optional(),
  /** Stop reposting at this moment (events: when the event starts). */
  until: z.string().datetime().optional(),
  /** Stop after this many publications. */
  maxTimes: z.number().int().min(1).max(50).optional(),
  timesPublished: z.number().int().default(0),
  lastPublishedAt: z.string().datetime().optional(),
  status: promotionStatusSchema,
  channels: z.array(promotionChannelSchema),
  text: z.string().min(1).max(SOCIAL_TEXT_MAX),
  /** Photo for posts and stories. Instagram only takes JPG. */
  imageUrl: z.string().regex(/^(https?:\/\/|\/)/).optional(),
  emailSubject: z.string().min(1).max(120),
  emailBody: z.string().min(1),
  /** The manager changed the texts, so later changes to the event do not overwrite them. */
  edited: z.boolean().default(false),
  /** Why the promotion needs another look, e.g. the event moved. */
  note: z.string().optional(),
  results: z.record(promotionChannelSchema, channelResultSchema).default({}),
  approvedAt: z.string().datetime().optional(),
  publishedAt: z.string().datetime().optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type Promotion = z.infer<typeof promotionSchema>;

/** The unique key of the thing a publication is about (one publication per event, per new cat…). */
export const promotionKey = (p: Pick<Promotion, "sourceKey" | "postId" | "id">) => p.sourceKey ?? p.postId ?? p.id;

/** What a manager may change before approving. */
export const promotionEditSchema = z.object({
  channels: z.array(promotionChannelSchema).optional(),
  text: z.string().min(1, "Escreva o texto da publicação.").max(SOCIAL_TEXT_MAX, `O texto tem de ter no máximo ${SOCIAL_TEXT_MAX} caracteres.`).optional(),
  imageUrl: z.string().regex(/^(https?:\/\/|\/)/, "Use um URL ou um caminho que comece por /").nullable().optional(),
  emailSubject: z.string().min(1, "Escreva o assunto do email.").max(120).optional(),
  emailBody: z.string().min(1, "Escreva o texto do email.").optional(),
  scheduledFor: z.string().datetime().optional(),
  repeatEveryDays: z.number().int().min(0, "Escolha 0 para não repetir.").max(90, "Repita no máximo de 90 em 90 dias.").optional(),
  until: z.string().datetime().nullable().optional(),
});
export type PromotionEdit = z.infer<typeof promotionEditSchema>;

const tz = "Europe/Lisbon";
const hour = (iso: string) => new Intl.DateTimeFormat("pt-PT", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: tz }).format(new Date(iso)).replace(":", "h");
const day = (iso: string) => new Intl.DateTimeFormat("pt-PT", { weekday: "long", day: "numeric", month: "long", timeZone: tz }).format(new Date(iso));
const sameDay = (a: string, b: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(a)) === new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(b));

/** "domingo, 15 de novembro, das 10h00 às 17h00" */
export function eventWhen(e: Pick<PostEvent, "startsAt" | "endsAt">): string {
  if (e.endsAt && sameDay(e.startsAt, e.endsAt)) return `${day(e.startsAt)}, das ${hour(e.startsAt)} às ${hour(e.endsAt)}`;
  if (e.endsAt) return `de ${day(e.startsAt)}, às ${hour(e.startsAt)}, a ${day(e.endsAt)}`;
  return `${day(e.startsAt)}, às ${hour(e.startsAt)}`;
}

/** A week (or `daysBefore`) before the event, or straight away when the event is closer than that. */
export function promotionTime(e: Pick<PostEvent, "startsAt">, now: Date, daysBefore = PROMOTION_DAYS_BEFORE): string | undefined {
  const starts = new Date(e.startsAt).getTime();
  if (starts <= now.getTime()) return undefined;
  return new Date(Math.max(starts - daysBefore * 86_400_000, now.getTime())).toISOString();
}

export function postUrl(post: Pick<Post, "slug">, siteUrl: string) {
  return `${siteUrl.replace(/\/$/, "")}/noticias/${post.slug}`;
}

type EventPost = Post & { event: PostEvent };
export const isEventPost = (p: Post): p is EventPost => p.category === "evento" && !!p.event;

/** "Daqui a uma semana", "Daqui a 10 dias", "Já amanhã". */
export function inDays(days: number): string {
  if (days <= 0) return "Hoje";
  if (days === 1) return "Já amanhã";
  if (days === 7) return "Daqui a uma semana";
  if (days === 14) return "Daqui a duas semanas";
  return `Daqui a ${days} dias`;
}

function texts(post: EventPost, siteUrl: string, daysBefore = PROMOTION_DAYS_BEFORE) {
  const when = eventWhen(post.event);
  const url = postUrl(post, siteUrl);
  const text = [
    post.title,
    "",
    `📅 ${capitalise(when)}`,
    `📍 ${post.event.location}`,
    "",
    post.summary,
    "",
    `Saiba mais em ${url}`,
    "",
    "#gatosdeninguem #vianadocastelo #adocaoresponsavel #gatos",
  ].join("\n");
  const emailBody = [
    "Olá!",
    "",
    `${inDays(daysBefore)}: ${post.title}.`,
    "",
    `Quando: ${when}`,
    `Onde: ${post.event.location}`,
    "",
    post.summary,
    "",
    `Saiba mais: ${url}`,
    "",
    "Contamos consigo!",
    "Gatos de Ninguém",
  ].join("\n");
  return { text: text.slice(0, SOCIAL_TEXT_MAX), emailSubject: `${inDays(daysBefore)}: ${post.title}`.slice(0, 120), emailBody };
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const defaultPromotionChannels: PromotionChannel[] = ["facebook-post", "instagram-post", "instagram-story", "email"];

/** How events are promoted: launch `daysBefore` the event, then repost every `everyDays` until it starts. */
export type EventPromotionRule = { daysBefore: number; everyDays: number; channels: PromotionChannel[] };

/** The draft made when an event is saved. None for past events or posts that are not events. */
export function draftPromotion(post: Post, ctx: { siteUrl: string; now: Date; id: string; rule?: EventPromotionRule }): Promotion | undefined {
  if (!isEventPost(post)) return undefined;
  const scheduledFor = promotionTime(post.event, ctx.now, ctx.rule?.daysBefore);
  if (!scheduledFor) return undefined;
  const at = ctx.now.toISOString();
  return {
    id: ctx.id,
    source: "evento",
    sourceKey: post.id,
    postId: post.id,
    postTitle: post.title,
    postSlug: post.slug,
    eventStartsAt: post.event.startsAt,
    until: post.event.startsAt,
    scheduledFor,
    repeatEveryDays: ctx.rule?.everyDays || undefined,
    timesPublished: 0,
    status: "rascunho",
    channels: [...(ctx.rule?.channels ?? defaultPromotionChannels)],
    imageUrl: post.photo?.url,
    ...texts(post, ctx.siteUrl, ctx.rule?.daysBefore),
    edited: false,
    results: {},
    createdAt: at,
    updatedAt: at,
  };
}

const DONE: PromotionStatus[] = ["a-publicar", "publicada", "com-erros"];

/**
 * Keeps a promotion in step with its event after the event is edited. Texts the manager wrote are kept;
 * an approved promotion whose date or place changed goes back for approval, since its text may now be wrong.
 */
export function syncPromotion(p: Promotion, post: Post, ctx: { siteUrl: string; now: Date; rule?: EventPromotionRule }): Promotion {
  if (DONE.includes(p.status)) return p;
  // Already out at least once: only follow the event's date, so the next reposts stop when it starts.
  if (p.timesPublished > 0) return isEventPost(post) && p.until !== post.event.startsAt ? { ...p, eventStartsAt: post.event.startsAt, until: post.event.startsAt, updatedAt: ctx.now.toISOString() } : p;
  const at = ctx.now.toISOString();
  if (!isEventPost(post)) return p.status === "cancelada" ? p : { ...p, status: "cancelada", note: "A notícia deixou de ser um evento.", updatedAt: at };
  const scheduledFor = promotionTime(post.event, ctx.now, ctx.rule?.daysBefore);
  if (!scheduledFor) return p.status === "cancelada" ? p : { ...p, status: "cancelada", note: "O evento já passou.", updatedAt: at };
  const fresh = texts(post, ctx.siteUrl, ctx.rule?.daysBefore);
  const moved = p.eventStartsAt !== post.event.startsAt || (!p.edited && fresh.text !== p.text);
  const next: Promotion = {
    ...p,
    postTitle: post.title,
    postSlug: post.slug,
    eventStartsAt: post.event.startsAt,
    until: post.event.startsAt,
    imageUrl: p.imageUrl ?? post.photo?.url,
    ...(p.edited ? {} : fresh),
    updatedAt: at,
  };
  // Keep a date the manager picked unless the event itself moved.
  if (p.eventStartsAt !== post.event.startsAt || new Date(p.scheduledFor) >= new Date(post.event.startsAt)) next.scheduledFor = scheduledFor;
  if (p.status === "cancelada") return { ...next, status: "rascunho", note: undefined, approvedAt: undefined };
  if (p.status === "aprovada" && moved)
    return { ...next, status: "rascunho", approvedAt: undefined, note: p.edited ? "O evento mudou: confirme que o texto continua certo e aprove de novo." : "O evento mudou e o texto foi atualizado: reveja e aprove de novo." };
  return next;
}

/**
 * Approves a publication made by a trigger set to go out on its own. Channels that cannot go out as it stands
 * (Instagram without a JPG photo, for instance) are left out and the note says so; with none left it waits for a manager.
 */
export function autoApprove(p: Promotion, now: Date): Promotion {
  const left = p.channels.filter((c) => !channelProblem(p, c));
  const dropped = p.channels.filter((c) => channelProblem(p, c));
  if (left.length === 0) return { ...p, status: "rascunho", note: "Não pode sair sozinha: precisa de uma fotografia. Reveja e aprove." };
  const why = dropped.length ? `Fica de fora: ${dropped.map((c) => promotionChannelLabel[c]).join(", ")} (${channelProblem(p, dropped[0]!)})` : undefined;
  return { ...p, channels: left, status: "aprovada", approvedAt: now.toISOString(), note: why };
}

/** Applies a manager's edit; the texts become theirs and an approved promotion stays approved. */
export function editPromotion(p: Promotion, edit: PromotionEdit, now: Date): Promotion {
  const textsChanged = (edit.text !== undefined && edit.text !== p.text) || (edit.emailSubject !== undefined && edit.emailSubject !== p.emailSubject) || (edit.emailBody !== undefined && edit.emailBody !== p.emailBody);
  const { imageUrl, until, ...rest } = edit;
  return {
    ...p,
    ...Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined)),
    imageUrl: imageUrl === null ? undefined : imageUrl ?? p.imageUrl,
    // An event's publications always stop when it starts.
    until: p.source === "evento" ? p.until : until === null ? undefined : until ?? p.until,
    edited: p.edited || textsChanged,
    updatedAt: now.toISOString(),
  };
}

/** When the publication stops being useful: the event's start, or the end the manager chose. */
export const promotionEnd = (p: Pick<Promotion, "until" | "eventStartsAt">) => p.until ?? p.eventStartsAt;

export const isDue = (p: Promotion, now: Date) => {
  const end = promotionEnd(p);
  return p.status === "aprovada" && new Date(p.scheduledFor) <= now && (!end || new Date(end) > now);
};

/** Channels that go out only the first time: subscribers get one email, however often the posts repeat. */
export const ONCE_ONLY_CHANNELS: PromotionChannel[] = ["email"];

/** The next repost after a successful publication, or undefined when it was the last one. */
export function nextRepeat(p: Pick<Promotion, "scheduledFor" | "repeatEveryDays" | "until" | "eventStartsAt" | "maxTimes" | "timesPublished">, now: Date): string | undefined {
  if (!p.repeatEveryDays) return undefined;
  if (p.maxTimes && p.timesPublished >= p.maxTimes) return undefined;
  const step = p.repeatEveryDays * 86_400_000;
  let t = new Date(p.scheduledFor).getTime() + step;
  while (t <= now.getTime()) t += step;
  const end = promotionEnd(p);
  if (end && t >= new Date(end).getTime()) return undefined;
  return new Date(t).toISOString();
}

/**
 * After a run: failed channels wait for a retry; when everything went out, a repeating publication is
 * scheduled again (keeping only the once-only results, so the email is not sent twice).
 */
export function afterRun(p: Promotion, now: Date): Promotion {
  const at = now.toISOString();
  if (pendingChannels(p).length > 0) return { ...p, status: "com-erros", updatedAt: at };
  const done: Promotion = { ...p, timesPublished: p.timesPublished + 1, lastPublishedAt: at, publishedAt: p.publishedAt ?? at, updatedAt: at };
  const next = nextRepeat(done, now);
  if (!next) return { ...done, status: "publicada" };
  const kept = Object.fromEntries(Object.entries(p.results).filter(([c, r]) => r?.ok && ONCE_ONLY_CHANNELS.includes(c as PromotionChannel)));
  return { ...done, status: "aprovada", scheduledFor: next, results: kept, note: undefined };
}

/** Channels still to publish: chosen and without a successful result. */
export const pendingChannels = (p: Promotion) => p.channels.filter((c) => !p.results[c]?.ok);

export function statusAfterRun(p: Promotion): PromotionStatus {
  return pendingChannels(p).length === 0 ? "publicada" : "com-erros";
}

const isJpeg = (url: string) => /\.jpe?g($|\?)/i.test(url);

/** Why a channel cannot be published as the promotion stands, in words for the manager. */
export function channelProblem(p: Pick<Promotion, "imageUrl">, channel: PromotionChannel): string | undefined {
  if (channel === "email" || channel === "facebook-post") return undefined;
  if (!p.imageUrl) return "Precisa de uma fotografia.";
  if (channel.startsWith("instagram") && !isJpeg(p.imageUrl)) return "A Instagram só aceita fotografias JPG. Carregue a fotografia aqui na publicação.";
  if (channel === "tiktok" && !isJpeg(p.imageUrl) && !/\.webp($|\?)/i.test(p.imageUrl)) return "O TikTok só aceita fotografias JPG ou WebP. Carregue a fotografia aqui na publicação.";
  return undefined;
}

/** Subscribers who asked for events, or who did not pick any topic. */
export function eventSubscribers<T extends Pick<NewsletterSignup, "email" | "interests">>(signups: T[]): T[] {
  return signups.filter((s) => s.interests.length === 0 || s.interests.includes("eventos"));
}

/** Newsletter topic each kind of publication belongs to. */
const sourceInterest: Record<PromotionSource, NewsletterSignup["interests"][number]> = {
  evento: "eventos",
  apelo: "campanhas",
  "gato-do-dia": "adocao",
  "gato-novo": "adocao",
  "final-feliz": "adocao",
  "a-espera": "adocao",
};

/** Subscribers who asked for this kind of news, or who did not pick any topic. */
export function subscribersFor<T extends Pick<NewsletterSignup, "email" | "interests">>(source: PromotionSource, signups: T[]): T[] {
  return signups.filter((s) => s.interests.length === 0 || s.interests.includes(sourceInterest[source]));
}

/** Where a publication points on the site, as a full URL. */
export function promotionUrl(p: Pick<Promotion, "link" | "postSlug">, siteUrl: string): string {
  const base = siteUrl.replace(/\/$/, "");
  if (p.link) return /^https?:/.test(p.link) ? p.link : `${base}${p.link}`;
  return p.postSlug ? postUrl({ slug: p.postSlug }, siteUrl) : base;
}
