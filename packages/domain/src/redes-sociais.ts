import { z } from "zod";
import { catPath, ageLabel, appealAskLabel, type AppealKind, type Cat, type Post, type PostAppeal } from "./content";
import { lisbonToUtc } from "./escalas";
import { autoApprove, nextRepeat, postUrl, promotionChannelSchema, SOCIAL_TEXT_MAX, type Promotion, type PromotionChannel, type PromotionSource } from "./promocao";

/**
 * Automatic publications on the social networks. Each trigger ("gatilho") says when publications start,
 * at what time of day, how often they are posted again and whether a manager approves each one first.
 *
 * - gato-do-dia: every day a different cat that needs a home, a godparent or a foster family; a cat is
 *   only repeated once all of them have been shown.
 * - gato-novo: when a cat is put up for adoption (or starts needing a godparent or foster family).
 * - evento: events (news of type Evento): launch some days before and repost until the day.
 * - apelo-veterinario / apelo-recursos / voluntarios-limpeza: help requests made in the back office.
 * - final-feliz: when a cat is adopted.
 * - a-espera: every week, a cat among those waiting longest for a family.
 */
export const socialTriggerSchema = z.enum(["gato-do-dia", "gato-novo", "evento", "apelo-veterinario", "apelo-recursos", "voluntarios-limpeza", "final-feliz", "a-espera"]);
export type SocialTrigger = z.infer<typeof socialTriggerSchema>;
export const socialTriggers = socialTriggerSchema.options;

export const socialTriggerLabel: Record<SocialTrigger, string> = {
  "gato-do-dia": "Gato do dia",
  "gato-novo": "Gato novo no gatil",
  evento: "Eventos",
  "apelo-veterinario": "Emergência veterinária",
  "apelo-recursos": "Falta de recursos no gatil",
  "voluntarios-limpeza": "Voluntários para limpeza",
  "final-feliz": "Final feliz (gato adotado)",
  "a-espera": "À espera há mais tempo",
};

export const socialTriggerHint: Record<SocialTrigger, string> = {
  "gato-do-dia": "Todos os dias um gato diferente para adoção, apadrinhamento ou família temporária. Só repete quando já tiverem saído todos.",
  "gato-novo": "Quando um gato fica para adoção ou começa a precisar de padrinho ou família temporária.",
  evento: "Para cada evento: começa uns dias antes e volta a sair até ao dia.",
  "apelo-veterinario": "Quando cria um pedido de emergência veterinária. Valores por omissão de cada pedido novo.",
  "apelo-recursos": "Quando cria um pedido por falta de ração, areia, medicamentos ou dinheiro. Valores por omissão de cada pedido novo.",
  "voluntarios-limpeza": "Quando cria um pedido de voluntários para limpar o gatil. Valores por omissão de cada pedido novo.",
  "final-feliz": "Quando um gato é adotado: uma publicação a celebrar. Convém rever, por causa das fotografias da família.",
  "a-espera": "Um dos gatos que esperam há mais tempo por família, para não ficarem esquecidos.",
};

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use uma data, por exemplo 2026-11-15");
export const socialRuleSchema = z.object({
  on: z.boolean(),
  channels: z.array(promotionChannelSchema),
  /** Nothing goes out before this day. */
  startsOn: day,
  /** Time of day (Lisbon) the publications go out. Events keep the event's own time. */
  hour: z.string().regex(/^\d{2}:\d{2}$/, "Use uma hora, por exemplo 18:00"),
  /** Days between publications (gato-do-dia, a-espera) or between reposts of the same thing; 0: no repost. */
  everyDays: z.number().int().min(0).max(90),
  /** How many times the same thing goes out (gato-novo, final-feliz). */
  times: z.number().int().min(1).max(20),
  /** Events only: how many days before the event the first publication goes out. */
  daysBefore: z.number().int().min(0).max(90),
  /** Goes out without a manager's OK. Help requests count as approved when they are created. */
  autoApprove: z.boolean(),
});
export type SocialRule = z.infer<typeof socialRuleSchema>;
export const socialRulesSchema = z.object(Object.fromEntries(socialTriggers.map((t) => [t, socialRuleSchema])) as Record<SocialTrigger, typeof socialRuleSchema>);
export type SocialRules = z.infer<typeof socialRulesSchema>;

const posts: PromotionChannel[] = ["facebook-post", "instagram-post", "instagram-story"];
const base = { startsOn: "2026-11-01", times: 1, daysBefore: 7, autoApprove: true, on: true };
export const defaultSocialRules: SocialRules = {
  "gato-do-dia": { ...base, channels: [...posts], hour: "18:00", everyDays: 1 },
  "gato-novo": { ...base, channels: [...posts], hour: "12:00", everyDays: 7, times: 2 },
  evento: { ...base, channels: [...posts, "email"], hour: "10:00", everyDays: 3, daysBefore: 7, autoApprove: false },
  "apelo-veterinario": { ...base, channels: [...posts], hour: "12:00", everyDays: 2 },
  "apelo-recursos": { ...base, channels: [...posts], hour: "12:00", everyDays: 4 },
  "voluntarios-limpeza": { ...base, channels: ["facebook-post", "instagram-story"], hour: "19:00", everyDays: 2 },
  "final-feliz": { ...base, channels: ["facebook-post", "instagram-post"], hour: "13:00", everyDays: 0, autoApprove: false },
  "a-espera": { ...base, channels: ["facebook-post", "instagram-post"], hour: "11:00", everyDays: 7, on: false },
};

/** Stored rules with any trigger added since they were saved filled in from the defaults. */
export function withDefaultRules(stored: Partial<Record<SocialTrigger, Partial<SocialRule>>> | undefined): SocialRules {
  return Object.fromEntries(socialTriggers.map((t) => [t, socialRuleSchema.parse({ ...defaultSocialRules[t], ...(stored?.[t] ?? {}) })])) as SocialRules;
}

export const appealTrigger: Record<AppealKind, SocialTrigger> = {
  "emergencia-veterinaria": "apelo-veterinario",
  "falta-recursos": "apelo-recursos",
  "voluntarios-limpeza": "voluntarios-limpeza",
};

const DAY = 86_400_000;
const lisbonDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Lisbon" }).format(d);
const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T12:00:00Z`) + n * DAY).toISOString().slice(0, 10);

/**
 * The first time slot of a recurring trigger after `now`: `startsOn` at `hour`, then every `everyDays` days.
 * Undefined when the trigger is off or never repeats.
 */
export function nextSlot(rule: Pick<SocialRule, "on" | "startsOn" | "hour" | "everyDays">, now: Date): string | undefined {
  if (!rule.on || rule.everyDays < 1) return undefined;
  const today = lisbonDay(now);
  let date = rule.startsOn;
  if (date < today) {
    const behind = Math.floor((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${date}T12:00:00Z`)) / DAY);
    date = addDays(date, Math.floor(behind / rule.everyDays) * rule.everyDays);
  }
  for (let i = 0; i < 3; i++) {
    const at = lisbonToUtc(date, rule.hour);
    if (new Date(at) > now) return at;
    date = addDays(date, rule.everyDays);
  }
  return lisbonToUtc(date, rule.hour);
}

/** The first moment at or after `now` (and not before `startsOn`) at the rule's time of day. */
export function nextAtHour(rule: Pick<SocialRule, "startsOn" | "hour">, now: Date): string {
  let date = lisbonDay(now) < rule.startsOn ? rule.startsOn : lisbonDay(now);
  let at = lisbonToUtc(date, rule.hour);
  if (new Date(at) < now) {
    date = addDays(date, 1);
    at = lisbonToUtc(date, rule.hour);
  }
  return at;
}

/** Cats the daily publication can show: up for adoption, or recovering and needing a godparent or a foster family. */
export const isPostableCat = (cat: Pick<Cat, "status">) => cat.status === "para-adocao" || cat.status === "a-recuperar";

/**
 * The next cat to show: one never shown before, else the one shown longest ago. Ties go to the cat waiting
 * longest. So each cat is shown once before any is repeated, and new cats join the turn straight away.
 */
export function pickCat<T extends Pick<Cat, "id" | "status" | "listedAt" | "arrivedAt" | "name">>(cats: T[], lastShown: Map<string, string>): T | undefined {
  const waiting = (c: T) => c.listedAt ?? (c.arrivedAt ? `${c.arrivedAt}T00:00:00.000Z` : "9999");
  return cats
    .filter(isPostableCat)
    .sort((a, b) => (lastShown.get(a.id) ?? "").localeCompare(lastShown.get(b.id) ?? "") || waiting(a).localeCompare(waiting(b)) || a.name.localeCompare(b.name))[0];
}

/** When each cat was last shown by a trigger, from its publications (cancelled ones do not count). */
export function lastShownBy(promotions: Pick<Promotion, "source" | "catId" | "scheduledFor" | "status">[], source: PromotionSource): Map<string, string> {
  const out = new Map<string, string>();
  for (const p of promotions) {
    if (p.source !== source || !p.catId || p.status === "cancelada") continue;
    if ((out.get(p.catId) ?? "") < p.scheduledFor) out.set(p.catId, p.scheduledFor);
  }
  return out;
}

/** The cats waiting longest for a family (a-espera picks among them in turn). */
export function longestWaiting<T extends Pick<Cat, "status" | "listedAt">>(cats: T[], n = 5): T[] {
  return cats.filter((c) => c.status === "para-adocao" && c.listedAt).sort((a, b) => a.listedAt!.localeCompare(b.listedAt!)).slice(0, n);
}

const isJpeg = (url: string) => /\.jpe?g($|\?)/i.test(url);

/** The cat's best photo for social networks: the first JPG (Instagram only takes JPG), else the main photo. */
export function catImage(cat: Pick<Cat, "photos">): string | undefined {
  return (cat.photos.find((p) => isJpeg(p.url)) ?? cat.photos[0])?.url;
}

const o = (cat: Pick<Cat, "sex">) => (cat.sex === "femea" ? "a" : "o");
const ele = (cat: Pick<Cat, "sex">) => (cat.sex === "femea" ? "Ela" : "Ele");
const HASHTAGS = "#gatosdeninguem #vianadocastelo #adocaoresponsavel #adoteumgato #gatos";
const join = (lines: (string | false | undefined)[]) => lines.filter((l): l is string => l !== false && l !== undefined).join("\n").replace(/\n{3,}/g, "\n\n").trim();

/** Where a cat publication points: its adoption page, or its sponsorship page while it is recovering. */
export function catLink(cat: Pick<Cat, "slug" | "status">) {
  return cat.status === "para-adocao" ? catPath(cat.slug) : `/apadrinhar/${cat.slug}`;
}

function facts(cat: Cat) {
  const care = [cat.sterilized && (cat.sex === "femea" ? "esterilizada" : "esterilizado"), cat.vaccinated && (cat.sex === "femea" ? "vacinada" : "vacinado"), cat.microchipped && "com chip"].filter(Boolean);
  return `${cat.sex === "femea" ? "Fêmea" : "Macho"}, ${ageLabel(cat.ageYears).toLowerCase()}${care.length ? `, ${care.join(", ")}` : ""}.`;
}

/** Texts of a cat publication, in the association's voice. */
export function catPostTexts(source: Exclude<PromotionSource, "evento" | "apelo">, cat: Cat, siteUrl: string) {
  const url = `${siteUrl.replace(/\/$/, "")}${catLink(cat)}`;
  const recovering = cat.status === "a-recuperar";
  const help = recovering
    ? [`${ele(cat)} está a recuperar no gatil e precisa de um padrinho ou de uma família temporária enquanto não fica pront${o(cat)} para adoção.`, "", `Apadrinhar ${cat.name}: ${url}`, `Ser família temporária: ${siteUrl.replace(/\/$/, "")}/ajudar/familia-temporaria`]
    : [`Conhecer ${cat.name}: ${url}`];
  const waitingSince = cat.listedAt ? new Intl.DateTimeFormat("pt-PT", { month: "long", year: "numeric", timeZone: "Europe/Lisbon" }).format(new Date(cat.listedAt)) : undefined;
  const intro: Record<typeof source, string> = {
    "gato-do-dia": `🐾 ${recovering ? "Hoje apresentamos" : "Gato do dia:"} ${cat.name}`,
    "gato-novo": `✨ Chegou ao gatil: ${cat.name}!`,
    "final-feliz": `🏡 Final feliz! ${cat.sex === "femea" ? "A" : "O"} ${cat.name} encontrou família.`,
    "a-espera": `⏳ ${cat.sex === "femea" ? "A" : "O"} ${cat.name} está à espera de família${waitingSince ? ` desde ${waitingSince}` : " há muito tempo"}.`,
  };
  const happy = cat.happyEnding?.text;
  const text = source === "final-feliz"
    ? join([intro[source], "", happy || `Obrigado a quem ${cat.sex === "femea" ? "a" : "o"} recebeu em casa e a todos os que ajudaram pelo caminho. 💛`, "", `Há mais gatos à espera: ${siteUrl.replace(/\/$/, "")}/adotar`, "", HASHTAGS])
    : join([intro[source], "", cat.summary, facts(cat), source === "a-espera" ? "Partilhe: pode ser que a família del" + (cat.sex === "femea" ? "a" : "e") + " esteja na sua lista de amigos." : undefined, "", ...help, "", HASHTAGS]);
  const subject: Record<typeof source, string> = {
    "gato-do-dia": `Conheça ${cat.name}`,
    "gato-novo": `Chegou ao gatil: ${cat.name}`,
    "final-feliz": `Final feliz: ${cat.name} encontrou família`,
    "a-espera": `${cat.name} continua à espera de família`,
  };
  return { text: text.slice(0, SOCIAL_TEXT_MAX), emailSubject: subject[source].slice(0, 120), emailBody: join(["Olá!", "", text.replace(`\n\n${HASHTAGS}`, ""), "", "Gatos de Ninguém"]), link: source === "final-feliz" ? "/finais-felizes" : catLink(cat) };
}

const askLine: Record<PostAppeal["asks"][number], (site: string) => string> = {
  donativos: (s) => `💛 Donativos: ${s}/ajudar/doar`,
  padrinhos: (s) => `🤝 Apadrinhar um gato: ${s}/apadrinhar`,
  "familia-temporaria": (s) => `🏠 Ser família temporária: ${s}/ajudar/familia-temporaria`,
  voluntarios: (s) => `🧹 Inscrever-se num turno: ${s}/ajudar/turnos`,
  bens: () => `📦 Pode deixar ração, areia ou outros bens na nossa loja solidária ou no gatil.`,
};

const appealIntro: Record<AppealKind, string> = {
  "emergencia-veterinaria": "🚨 Emergência veterinária",
  "falta-recursos": "📣 Precisamos da sua ajuda",
  "voluntarios-limpeza": "🧹 Precisamos de voluntários para limpar o gatil",
};

type AppealPost = Post & { appeal: PostAppeal };
export const isAppealPost = (p: Post): p is AppealPost => !!p.appeal;

/** Texts of a help request publication. */
export function appealTexts(post: AppealPost, siteUrl: string, cat?: Pick<Cat, "name">) {
  const s = siteUrl.replace(/\/$/, "");
  const a = post.appeal;
  const text = join([
    `${appealIntro[a.kind]}${cat && a.kind === "emergencia-veterinaria" ? `: ${cat.name}` : ""}`,
    "",
    post.title,
    "",
    post.summary,
    a.needs ? `\nO que falta: ${a.needs}` : undefined,
    a.when ? `Quando: ${a.when}` : undefined,
    "",
    "Como pode ajudar:",
    ...a.asks.map((x) => askLine[x](s)),
    "",
    `Saiba mais: ${postUrl(post, s)}`,
    "",
    "Partilhar também ajuda! #gatosdeninguem #vianadocastelo #ajudaranimal",
  ]);
  return {
    text: text.slice(0, SOCIAL_TEXT_MAX),
    emailSubject: post.title.slice(0, 120),
    emailBody: join(["Olá!", "", text.replace(/\n\nPartilhar também ajuda!.*$/, ""), "", "Obrigado,", "Gatos de Ninguém"]),
  };
}

/** Default "how to help" for each kind of request. */
export const defaultAppealAsks: Record<AppealKind, PostAppeal["asks"]> = {
  "emergencia-veterinaria": ["donativos", "padrinhos", "familia-temporaria"],
  "falta-recursos": ["donativos", "bens"],
  "voluntarios-limpeza": ["voluntarios"],
};

/** Button on the post page for each kind of request. */
export const appealCta: Record<AppealKind, { label: string; href: string }> = {
  "emergencia-veterinaria": { label: "Fazer um donativo", href: "/ajudar/doar" },
  "falta-recursos": { label: "Fazer um donativo", href: "/ajudar/doar" },
  "voluntarios-limpeza": { label: "Inscrever-me num turno", href: "/ajudar/turnos" },
};

/** Category of the news post on the site. */
export const appealCategory: Record<AppealKind, Post["category"]> = {
  "emergencia-veterinaria": "urgente",
  "falta-recursos": "precisamos",
  "voluntarios-limpeza": "precisamos",
};

/** A request that should still be posted. */
export const isOpenAppeal = (p: Post, now: Date) => isAppealPost(p) && !p.appeal.resolvedAt && (!p.appeal.until || new Date(p.appeal.until) > now);

/** Days between a date and now, rounded down; used for "há N dias". */
export const daysSince = (iso: string, now: Date) => Math.floor((now.getTime() - new Date(iso).getTime()) / DAY);

type Ctx = { siteUrl: string; now: Date; id: string; rule: SocialRule };

/** Publications of a trigger go out alone or wait for a manager, as the trigger says. */
function finish(p: Promotion, rule: Pick<SocialRule, "autoApprove">, now: Date): Promotion {
  return rule.autoApprove ? autoApprove(p, now) : p;
}

/** The unique key of a cat publication. Daily ones carry the day, so a cat can come back on another day. */
export function catPromotionKey(source: Exclude<PromotionSource, "evento" | "apelo">, catId: string, scheduledFor?: string) {
  return source === "gato-novo" || source === "final-feliz" ? `${source}:${catId}` : `${source}:${scheduledFor!.slice(0, 10)}:${catId}`;
}

/** A publication about a cat, made by a trigger. */
export function draftCatPromotion(source: Exclude<PromotionSource, "evento" | "apelo">, cat: Cat, scheduledFor: string, ctx: Ctx): Promotion {
  const at = ctx.now.toISOString();
  const { link, ...t } = catPostTexts(source, cat, ctx.siteUrl);
  const once = source === "gato-do-dia" || source === "a-espera";
  const p: Promotion = {
    id: ctx.id,
    source,
    sourceKey: catPromotionKey(source, cat.id, scheduledFor),
    catId: cat.id,
    postTitle: cat.name,
    link,
    scheduledFor,
    repeatEveryDays: once ? undefined : ctx.rule.everyDays || undefined,
    maxTimes: once ? undefined : ctx.rule.times,
    timesPublished: 0,
    status: "rascunho",
    channels: [...ctx.rule.channels],
    imageUrl: source === "final-feliz" ? (cat.happyEnding?.photo?.url ?? catImage(cat)) : catImage(cat),
    ...t,
    edited: false,
    results: {},
    createdAt: at,
    updatedAt: at,
  };
  return finish(p, ctx.rule, ctx.now);
}

/** Keeps an unpublished cat publication in step with the cat (name, summary, photos), unless the manager rewrote it. */
export function refreshCatPromotion(p: Promotion, cat: Cat, ctx: { siteUrl: string; now: Date }): Promotion {
  if (!["rascunho", "aprovada"].includes(p.status) || p.source === "evento" || p.source === "apelo") return p;
  const at = ctx.now.toISOString();
  if (p.source !== "final-feliz" && !isPostableCat(cat)) return { ...p, status: "cancelada", note: `${cat.name} já não está à procura de família.`, updatedAt: at };
  if (p.edited) return p;
  const { link, ...t } = catPostTexts(p.source, cat, ctx.siteUrl);
  if (t.text === p.text && link === p.link) return p;
  return { ...p, ...t, link, postTitle: cat.name, imageUrl: p.imageUrl ?? catImage(cat), updatedAt: at };
}

/** The publication of a help request, from its first day; none once it is resolved or over. */
export function draftAppealPromotion(post: Post, ctx: Ctx & { cat?: Cat }): Promotion | undefined {
  if (!isAppealPost(post) || !isOpenAppeal(post, ctx.now)) return undefined;
  const at = ctx.now.toISOString();
  const a = post.appeal;
  const p: Promotion = {
    id: ctx.id,
    source: "apelo",
    sourceKey: post.id,
    postId: post.id,
    catId: a.catId,
    postTitle: post.title,
    postSlug: post.slug,
    scheduledFor: new Date(Math.max(Date.parse(a.startsAt), ctx.now.getTime())).toISOString(),
    repeatEveryDays: a.everyDays || undefined,
    until: a.until,
    timesPublished: 0,
    status: "rascunho",
    channels: [...ctx.rule.channels],
    imageUrl: post.photo?.url ?? (ctx.cat ? catImage(ctx.cat) : undefined),
    ...appealTexts(post, ctx.siteUrl, ctx.cat),
    edited: false,
    results: {},
    createdAt: at,
    updatedAt: at,
  };
  return finish(p, ctx.rule, ctx.now);
}

/**
 * Follows a help request after it is edited: resolving it (or its end passing) stops the publications;
 * new dates or a new repeat period apply from now on; texts follow unless the manager rewrote them.
 */
export function syncAppealPromotion(p: Promotion, post: Post, ctx: { siteUrl: string; now: Date; rule: SocialRule; cat?: Cat }): Promotion {
  const at = ctx.now.toISOString();
  const pending = p.status === "rascunho" || p.status === "aprovada";
  if (!isAppealPost(post) || !isOpenAppeal(post, ctx.now)) {
    if (!pending) return p;
    const why = !isAppealPost(post) ? "Deixou de ser um pedido de ajuda." : post.appeal.resolvedAt ? "O pedido foi resolvido." : "O pedido terminou.";
    return { ...p, status: "cancelada", note: why, updatedAt: at };
  }
  const a = post.appeal;
  const next: Promotion = {
    ...p,
    postTitle: post.title,
    postSlug: post.slug,
    catId: a.catId,
    repeatEveryDays: a.everyDays || undefined,
    until: a.until,
    imageUrl: p.imageUrl ?? post.photo?.url ?? (ctx.cat ? catImage(ctx.cat) : undefined),
    ...(p.edited ? {} : appealTexts(post, ctx.siteUrl, ctx.cat)),
    updatedAt: at,
  };
  if (p.timesPublished === 0 && (pending || p.status === "cancelada")) next.scheduledFor = new Date(Math.max(Date.parse(a.startsAt), ctx.now.getTime())).toISOString();
  if (p.status === "cancelada") return finish({ ...next, status: "rascunho", note: undefined, approvedAt: undefined }, ctx.rule, ctx.now);
  if (p.status === "publicada") {
    // Out for the last time, but the manager has since extended it.
    const again = nextRepeat({ ...next, scheduledFor: p.lastPublishedAt ?? p.scheduledFor }, ctx.now);
    return again ? { ...next, status: "aprovada", scheduledFor: again } : p;
  }
  return next;
}
