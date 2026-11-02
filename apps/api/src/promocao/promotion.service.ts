import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import {
  afterRun,
  appealTrigger,
  autoApprove,
  catPromotionKey,
  channelProblem,
  draftAppealPromotion,
  draftCatPromotion,
  draftPromotion,
  editPromotion,
  isAppealPost,
  isDue,
  isPostableCat,
  lastShownBy,
  longestWaiting,
  nextAtHour,
  nextSlot,
  pendingChannels,
  pickCat,
  promotionChannelLabel,
  promotionChannels,
  promotionEnd,
  promotionUrl,
  refreshCatPromotion,
  socialRulesSchema,
  subscribersFor,
  syncAppealPromotion,
  syncPromotion,
  type Cat,
  type ChannelResult,
  type Post,
  type Promotion,
  type PromotionChannel,
  type PromotionEdit,
  type SocialRules,
} from "@gn/domain";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type { ApiOptions, PromotionMessage } from "../common/options";

/** Shown to managers; how to connect each service is in docs/promocao-eventos.md. */
const NOT_SET_UP: Record<PromotionChannel, string> = {
  "facebook-post": "O Facebook ainda não está ligado ao site.",
  "facebook-story": "O Facebook ainda não está ligado ao site.",
  "instagram-post": "A Instagram ainda não está ligada ao site.",
  "instagram-story": "A Instagram ainda não está ligada ao site.",
  tiktok: "O TikTok ainda não está ligado ao site.",
  email: "O envio de emails ainda não está ligado ao site.",
};

/** Daily cat publications: one per slot of the trigger. */
const DAILY = ["gato-do-dia", "a-espera"] as const;
/** How late a daily publication may still go out. */
const DAILY_LATE_MS = 6 * 3_600_000;

/**
 * Social network publications. Events and help requests follow their news posts; the automatic triggers
 * (gato do dia, gato novo, final feliz, à espera) follow the cats. Managers approve what the triggers do
 * not approve on their own, and approved publications go out (and come back, if they repeat) on their own.
 */
export class PromotionService {
  private running = false;
  constructor(private readonly options: ApiOptions) {}
  private get repo() { return this.options.repository; }
  private now() { return this.options.now?.() ?? new Date(); }
  private get siteUrl() { return (this.options.siteUrl ?? "https://gatosdeninguem.pt").replace(/\/$/, ""); }

  /** Which channels the server can publish to, for the back office. */
  channels() {
    return promotionChannels.map((c) => ({ channel: c, label: promotionChannelLabel[c], ready: !!this.options.promotionPublishers?.[c], setup: this.options.promotionPublishers?.[c] ? undefined : NOT_SET_UP[c] }));
  }

  async list() {
    return (await this.repo.listPromotions()).map((p) => this.view(p));
  }

  view(p: Promotion) {
    const problems = Object.fromEntries(p.channels.flatMap((c) => {
      const why = channelProblem(p, c) ?? (this.options.promotionPublishers?.[c] ? undefined : NOT_SET_UP[c]);
      return why ? [[c, why]] : [];
    })) as Partial<Record<PromotionChannel, string>>;
    return { ...p, problems };
  }

  async get(id: string) {
    const p = await this.repo.getPromotion(id);
    if (!p) throw new NotFoundException("Promoção não encontrada.");
    return p;
  }

  rules() { return this.repo.getSocialRules(); }

  /** Saves the triggers. Daily publications not yet out are made again with the new day, time and channels. */
  async saveRules(rules: SocialRules) {
    const saved = await this.repo.saveSocialRules(socialRulesSchema.parse(rules));
    const at = this.now().toISOString();
    for (const p of await this.repo.listPromotions())
      if ((DAILY as readonly string[]).includes(p.source) && (p.status === "rascunho" || p.status === "aprovada") && !p.edited)
        await this.repo.savePromotion({ ...p, status: "cancelada", note: "Os gatilhos mudaram.", updatedAt: at });
    await this.plan();
    return saved;
  }

  private async catOf(id?: string) {
    return id ? this.repo.getCat(id) : undefined;
  }

  /** Called after a news post is created or edited: events and help requests get their publication. */
  async postSaved(post: Post) {
    const current = await this.repo.getPromotionBySource(post.id);
    const rules = await this.repo.getSocialRules();
    const ctx = { siteUrl: this.siteUrl, now: this.now() };
    if (isAppealPost(post) || current?.source === "apelo") {
      const rule = rules[appealTrigger[post.appeal?.kind ?? "falta-recursos"]];
      const cat = await this.catOf(post.appeal?.catId);
      if (!current) {
        const draft = rule.on ? draftAppealPromotion(post, { ...ctx, id: randomUUID(), rule, cat }) : undefined;
        if (draft) await this.repo.savePromotion(draft);
        return;
      }
      const next = syncAppealPromotion(current, post, { ...ctx, rule, cat });
      if (next !== current) await this.repo.savePromotion(next);
      return;
    }
    const rule = rules.evento;
    if (!current) {
      if (!rule.on) return;
      let draft = draftPromotion(post, { ...ctx, id: randomUUID(), rule });
      if (!draft) return;
      // The association has no TikTok account yet: it joins the defaults once it is connected.
      if (this.options.promotionPublishers?.tiktok && !draft.channels.includes("tiktok")) draft.channels = [...draft.channels.filter((c) => c !== "email"), "tiktok", ...draft.channels.filter((c) => c === "email")];
      if (rule.autoApprove) draft = autoApprove(draft, ctx.now);
      await this.repo.savePromotion(draft);
      return;
    }
    const next = syncPromotion(current, post, { ...ctx, rule });
    if (next !== current) await this.repo.savePromotion(next);
  }

  /** Drafts promotions for events saved before this feature, or loaded as demo content, and plans the cat publications. */
  async draftMissing() {
    for (const post of await this.repo.listPosts()) if (!(await this.repo.getPromotionBySource(post.id))) await this.postSaved(post);
    await this.plan();
  }

  async postDeleted(postId: string) {
    const current = await this.repo.getPromotionBySource(postId);
    if (current && ["rascunho", "aprovada"].includes(current.status))
      await this.repo.savePromotion({ ...current, status: "cancelada", note: current.source === "apelo" ? "O pedido foi apagado." : "O evento foi apagado.", updatedAt: this.now().toISOString() });
  }

  /**
   * Called after a cat is created or edited: "gato novo" the first time it needs a family, a godparent or a foster
   * home; "final feliz" when it is adopted. Publications about it that have not gone out follow the changes.
   * Never makes saving the cat fail.
   */
  async catSaved(before: Cat | undefined, cat: Cat) {
    try {
      const rules = await this.repo.getSocialRules();
      const now = this.now();
      const ctx = { siteUrl: this.siteUrl, now };
      for (const p of await this.repo.listPromotions()) {
        if (p.catId !== cat.id) continue;
        const next = refreshCatPromotion(p, cat, ctx);
        if (next !== p) await this.repo.savePromotion(next);
      }
      const make = async (source: "gato-novo" | "final-feliz") => {
        const rule = rules[source];
        if (!rule.on || (await this.repo.getPromotionBySource(catPromotionKey(source, cat.id)))) return;
        await this.repo.savePromotion(draftCatPromotion(source, cat, nextAtHour(rule, now), { ...ctx, id: randomUUID(), rule }));
      };
      if (isPostableCat(cat) && (!before || !isPostableCat(before))) await make("gato-novo");
      if (cat.status === "adotado" && before?.status !== "adotado") await make("final-feliz");
      await this.plan();
    } catch (err) {
      console.error(`Could not plan the social posts for ${cat.slug}`, err);
    }
  }

  /**
   * A daily publication is about its day: unapproved by then, or more than a few hours late (the server was
   * asleep), it is dropped and tomorrow's takes its place.
   */
  private async dropMissed() {
    const now = this.now();
    const at = now.toISOString();
    for (const p of await this.repo.listPromotions()) {
      if (!(DAILY as readonly string[]).includes(p.source)) continue;
      const late = now.getTime() - new Date(p.scheduledFor).getTime();
      if (p.status === "rascunho" && late > 0) await this.repo.savePromotion({ ...p, status: "cancelada", note: "Não foi aprovada a tempo.", updatedAt: at });
      else if (p.status === "aprovada" && late > DAILY_LATE_MS) await this.repo.savePromotion({ ...p, status: "cancelada", note: "Não saiu no dia certo (o servidor estava parado).", updatedAt: at });
    }
  }

  /**
   * Makes sure the next daily publications exist (so managers see tomorrow's cat in the list), and drops daily
   * drafts nobody approved in time.
   */
  async plan() {
    const rules = await this.repo.getSocialRules();
    const now = this.now();
    await this.dropMissed();
    const promotions = await this.repo.listPromotions();
    const cats = await this.repo.listCats();
    for (const source of DAILY) {
      const rule = rules[source];
      const slot = nextSlot(rule, now);
      if (!slot) continue;
      if (promotions.some((p) => p.source === source && p.scheduledFor === slot && p.status !== "cancelada")) continue;
      const cat = pickCat(source === "a-espera" ? longestWaiting(cats) : cats, lastShownBy(promotions, source));
      if (!cat) continue;
      // The same cat may come back for a slot whose publication was cancelled (the triggers changed): reuse it.
      const same = promotions.find((p) => p.sourceKey === catPromotionKey(source, cat.id, slot));
      if (same && same.status !== "cancelada") continue;
      const p = await this.repo.savePromotion(draftCatPromotion(source, cat, slot, { siteUrl: this.siteUrl, now, id: same?.id ?? randomUUID(), rule }));
      promotions.push(p);
    }
  }

  async edit(id: string, edit: PromotionEdit) {
    const p = await this.get(id);
    if (!["rascunho", "aprovada", "cancelada"].includes(p.status)) throw new ConflictException("Esta promoção já foi publicada e não pode ser alterada.");
    const end = edit.until === null ? undefined : edit.until ?? promotionEnd(p);
    if (edit.scheduledFor && p.source === "evento" && end && new Date(edit.scheduledFor) >= new Date(end)) throw new BadRequestException("A promoção tem de sair antes do evento.");
    if (edit.scheduledFor && p.source !== "evento" && end && new Date(edit.scheduledFor) >= new Date(end)) throw new BadRequestException("O primeiro dia tem de ser antes do último.");
    return this.view(await this.repo.savePromotion(editPromotion(p, edit, this.now())));
  }

  /** The one click a manager gives: from now on it goes out on its own on the scheduled day. */
  async approve(id: string) {
    const p = await this.get(id);
    if (p.status !== "rascunho") throw new ConflictException("Só se aprova uma promoção por aprovar.");
    this.checkReady(p);
    return this.view(await this.repo.savePromotion({ ...p, status: "aprovada", note: undefined, approvedAt: this.now().toISOString(), updatedAt: this.now().toISOString() }));
  }

  async backToDraft(id: string) {
    const p = await this.get(id);
    if (!["aprovada", "cancelada"].includes(p.status)) throw new ConflictException("Esta promoção já não pode voltar a rascunho.");
    const end = promotionEnd(p);
    if (end && new Date(end) <= this.now()) throw new ConflictException(p.source === "evento" ? "O evento já passou." : "Esta publicação já terminou.");
    return this.view(await this.repo.savePromotion({ ...p, status: "rascunho", approvedAt: undefined, updatedAt: this.now().toISOString() }));
  }

  async cancel(id: string) {
    const p = await this.get(id);
    if (!["rascunho", "aprovada"].includes(p.status)) throw new ConflictException("Esta promoção já foi publicada.");
    return this.view(await this.repo.savePromotion({ ...p, status: "cancelada", updatedAt: this.now().toISOString() }));
  }

  /** "Publicar já", also used to retry the channels that failed. */
  async publishNow(id: string) {
    const p = await this.get(id);
    if (p.status === "publicada" || p.status === "cancelada") throw new ConflictException(p.status === "publicada" ? "Esta promoção já foi publicada." : "Esta promoção foi cancelada.");
    this.checkReady(p);
    const at = this.now().toISOString();
    return this.view(await this.publish({ ...p, approvedAt: p.approvedAt ?? at }));
  }

  /** Publishes every approved promotion whose day has come, then plans the next daily ones. Runs on a timer and from an external cron. */
  async runDue() {
    if (this.running) return { published: 0 };
    this.running = true;
    try {
      const now = this.now();
      await this.dropMissed();
      const due = (await this.repo.listPromotions()).filter((p) => isDue(p, now));
      for (const p of due) await this.publish(p);
      await this.plan();
      return { published: due.length };
    } finally {
      this.running = false;
    }
  }

  private checkReady(p: Promotion) {
    if (p.channels.length === 0) throw new BadRequestException("Escolha pelo menos um canal.");
    const problems = p.channels.map((c) => [c, channelProblem(p, c)] as const).filter(([, why]) => why);
    if (problems.length) throw new BadRequestException(problems.map(([c, why]) => `${promotionChannelLabel[c]}: ${why}`).join(" "));
  }

  private async publish(p: Promotion): Promise<Promotion> {
    let current = await this.repo.savePromotion({ ...p, status: "a-publicar", updatedAt: this.now().toISOString() });
    const message = await this.message(current);
    const results: Partial<Record<PromotionChannel, ChannelResult>> = { ...current.results };
    for (const channel of pendingChannels(current)) {
      const at = this.now().toISOString();
      const problem = channelProblem(current, channel);
      const publisher = this.options.promotionPublishers?.[channel];
      if (problem || !publisher) {
        results[channel] = { ok: false, at, error: problem ?? NOT_SET_UP[channel] };
        continue;
      }
      try {
        const out = await publisher(message);
        results[channel] = { ok: true, at, ...out };
      } catch (err) {
        results[channel] = { ok: false, at, error: err instanceof Error ? err.message : String(err) };
      }
    }
    return this.repo.savePromotion(afterRun({ ...current, results }, this.now()));
  }

  private async message(p: Promotion): Promise<PromotionMessage> {
    const wantsEmail = p.channels.includes("email");
    const subscribers = wantsEmail ? subscribersFor(p.source, await this.repo.listNewsletterSignups()) : [];
    return {
      text: p.text,
      imageUrl: p.imageUrl ? (p.imageUrl.startsWith("/") ? `${this.siteUrl}${p.imageUrl}` : p.imageUrl) : undefined,
      link: promotionUrl(p, this.siteUrl),
      emailSubject: p.emailSubject,
      emailBody: p.emailBody,
      recipients: subscribers.map((s) => ({ email: s.email, unsubscribeUrl: this.unsubscribeUrl(s.email) })),
    };
  }

  unsubscribeUrl(email: string) {
    const base = (this.options.publicUrl ?? "http://localhost:4000").replace(/\/$/, "");
    return `${base}/newsletter/sair?email=${encodeURIComponent(email.toLowerCase())}&t=${this.unsubscribeToken(email)}`;
  }

  private unsubscribeToken(email: string) {
    return createHmac("sha256", this.options.unsubscribeSecret ?? this.options.adminToken).update(`newsletter:${email.toLowerCase()}`).digest("hex").slice(0, 32);
  }

  checkUnsubscribeToken(email: string, token: string) {
    const expected = Buffer.from(this.unsubscribeToken(email));
    const given = Buffer.from(token);
    return given.length === expected.length && timingSafeEqual(given, expected);
  }
}
