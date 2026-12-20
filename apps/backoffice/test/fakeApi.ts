import { vi } from "vitest";
import {
  channelProblem, checkIn, defaultSocialRules, draftPromotion, editPromotion, expandWeeklyRule, promotionChannelLabel, promotionChannels, type Promotion, seedCats, seedFosterApplications, seedFosterPlacements, seedImpact, seedPages, seedPosts, seedRedirects, seedSeoSettings, seedShifts, seedSponsorLetters, seedSponsorships, signUp,
  type Shift, type SponsorLetter, mergeChatLedger, type ChatLedger, addDrafts, closeDraft, draftsFromPosts, type InstagramInbox,
} from "@gn/domain";
import {
  allFeatures, award, balance, defaultPointsRules, earnedTotal, levelFor, seedAccounts, seedBadges, seedChallenges, seedEntries, seedPartners, seedRedemptions,
  type Badge, type Challenge, type FeatureFlags, type PatinhasEntry, type PointsRule, type Redemption, type TeamMember, type TeamSession,
} from "@gn/domain";
import { auditSeo, resolveSeo } from "@gn/seo";
import type { Api } from "../src/lib/api";
import type { AlertSubscriberView } from "../src/lib/alertasApi";
import { fakeCuidados } from "./fakeCuidados";
import { fakeLoja } from "./fakeLoja";
import { fakeStock } from "./fakeStock";
import { defaultConfirmationTemplates, type ConfirmationTemplates } from "@gn/domain";

/** In-memory Api for component tests, built on the same demo data and rules as the server. */
export function fakeApi(now = new Date("2026-11-01T09:00:00.000Z"), features: FeatureFlags = allFeatures, session: TeamSession = { name: "Chave de emergência", role: "gestor", emergency: true }) {
  let team: TeamMember[] = [
    { id: "eq-1", name: "Rita Gomes", email: "rita@exemplo.pt", role: "gestor" },
    { id: "eq-2", name: "Tiago Lima", phone: "912345678", role: "voluntario" },
  ];
  let shifts: Shift[] = structuredClone(seedShifts);
  let cats = structuredClone(seedCats);
  let letters: SponsorLetter[] = structuredClone(seedSponsorLetters);
  // A request made on the site, waiting for the team, next to the seed godparents.
  let sponsors = [...structuredClone(seedSponsorships), { id: "sp-9", catSlug: "mia", sponsorName: "Carla Dias", email: "carla@exemplo.pt", monthlyAmount: 8, startDate: "2026-10-30", active: false, pending: true, payment: "transferencia" as const }];
  let pages = structuredClone(seedPages);
  let redirects = structuredClone(seedRedirects);
  const fosterApplications = structuredClone(seedFosterApplications);
  // The Open Day promotion, drafted on 24 Oct like the server would.
  let promotions: Promotion[] = seedPosts.flatMap((p) => draftPromotion(p, { siteUrl: "https://gatosdeninguem.pt", now: new Date("2026-10-24T10:00:00.000Z"), id: `promo-${p.id}` }) ?? []);
  const view = (p: Promotion) => ({ ...p, problems: Object.fromEntries(p.channels.flatMap((c) => { const why = channelProblem(p, c); return why ? [[c, why]] : []; })) });
  const setPromotion = (pid: string, change: (p: Promotion) => Promotion) => { promotions = promotions.map((p) => (p.id === pid ? change(p) : p)); return view(promotions.find((p) => p.id === pid)!); };
  let socialRules = structuredClone(defaultSocialRules);
  let posts = structuredClone(seedPosts);
  let n = 0;
  const id = () => `novo-${++n}`;
  let chatLedger: ChatLedger = { keys: [] };
  let instagram: InstagramInbox = { drafts: [], done: [] };
  const instagramPosts = [
    { id: "ig-1", permalink: "https://www.instagram.com/p/ig-1/", postedAt: "2026-10-30T18:00:00.000Z", caption: "Olá, sou a Pipoca! 🐾\nTenho 2 anos e procuro uma família para sempre. Sou muito meiga e já estou vacinada.\n#adocao", photos: [{ url: "/demo/ig-1.jpg", alt: "Fotografia 1 da publicação no Instagram" }] },
    { id: "ig-2", permalink: "https://www.instagram.com/p/ig-2/", postedAt: "2026-10-25T12:00:00.000Z", caption: "Obrigado a todos os que passaram pela feira!", photos: [{ url: "/demo/ig-2.jpg", alt: "Fotografia 1 da publicação no Instagram" }] },
  ];
  const anyCat = { ages: [], sexes: [], withKids: false, withCats: false, withDogs: false };
  let alertSubscribers: AlertSubscriberView[] = [
    { id: "av-1", channel: "email", email: "marta@exemplo.pt", filters: anyCat, preferences: "Todos os gatos", status: "ativo", createdAt: "2026-10-20T10:00:00.000Z", confirmedAt: "2026-10-20T10:05:00.000Z", alertsSent: 1, lastAlertAt: "2026-10-22T18:00:00.000Z" },
    { id: "av-2", channel: "email", email: "joao@exemplo.pt", filters: { ...anyCat, ages: ["bebe" as const] }, preferences: "Bebés", status: "pendente", createdAt: "2026-10-31T09:00:00.000Z", alertsSent: 0 },
    { id: "av-3", channel: "push", device: "Chrome ou Android", filters: anyCat, preferences: "Todos os gatos", status: "ativo", createdAt: "2026-10-21T10:00:00.000Z", confirmedAt: "2026-10-21T10:00:00.000Z", alertsSent: 1 },
  ];
  let alertsSent = [{ catId: seedCats[0]!.id, catName: seedCats[0]!.name, catSlug: seedCats[0]!.slug, sentAt: "2026-10-22T18:00:00.000Z", emails: 0, pushes: 1, problem: "O envio de emails ainda não está ligado ao site." }];

  let rules: PointsRule[] = structuredClone(defaultPointsRules);
  let entries: PatinhasEntry[] = structuredClone(seedEntries);
  let badges: Badge[] = structuredClone(seedBadges);
  let challenges: Challenge[] = structuredClone(seedChallenges);
  let redemptions: Redemption[] = structuredClone(seedRedemptions);
  let partners = structuredClone(seedPartners);
  const person = (accountId: string) => {
    const ledger = entries.filter((e) => e.accountId === accountId);
    return { earned: earnedTotal(ledger), balance: balance(ledger), level: levelFor(earnedTotal(ledger)), lastActivity: ledger.map((e) => e.at).sort().at(-1) };
  };

  let confirmations: ConfirmationTemplates = structuredClone(defaultConfirmationTemplates);
  const api: Api = {
    alertsOverview: async () => ({ setup: { email: false, push: true }, subscribers: alertSubscribers, sent: alertsSent }),
    removeAlertSubscriber: vi.fn(async (sid: string) => { alertSubscribers = alertSubscribers.filter((s) => s.id !== sid); }),
    resendCatAlert: vi.fn(async (catId: string) => { alertsSent = alertsSent.map((a) => (a.catId === catId ? { ...a, emails: 1, problem: undefined as unknown as string } : a)); return alertsSent[0]!; }),
    emailStatus: vi.fn(async () => ({ on: true, from: "Gatos de Ninguém <nao-responder@gatosdeninguem.pt>", to: "gatosninguem@gmail.com", cc: ["gatosdeninguemvc@gmail.com"] })),
    sendTestEmail: vi.fn(async () => ({ ok: true as const, to: "gatosninguem@gmail.com", cc: ["gatosdeninguemvc@gmail.com"] })),
    confirmationTemplates: vi.fn(async () => ({ templates: structuredClone(confirmations), translator: null })),
    saveConfirmationTemplates: vi.fn(async (t: ConfirmationTemplates) => { confirmations = structuredClone(t); return structuredClone(t); }),
    sendConfirmationExample: vi.fn(async () => ({ ok: true as const, to: "gatosninguem@gmail.com" })),
    ...fakeCuidados(now, () => cats),
    ...fakeLoja(now),
    ...fakeStock(now),
    chatLedger: vi.fn(async () => structuredClone(chatLedger)),
    markChat: vi.fn(async (u) => { chatLedger = mergeChatLedger(chatLedger, u, now, session.name); return structuredClone(chatLedger); }),
    // No AI key in tests unless a test sets it up: the import uses the word search.
    chatAi: vi.fn(async () => ({ on: false, provider: null })),
    readChat: vi.fn(async () => ({ items: [] })),
    instagram: async () => ({ configured: true, ...structuredClone(instagram) }),
    checkInstagram: vi.fn(async () => {
      const drafts = draftsFromPosts(instagramPosts, instagram, cats);
      instagram = addDrafts(instagram, drafts, now);
      return { added: drafts.length, inbox: structuredClone(instagram) };
    }),
    closeInstagramDraft: vi.fn(async (did: string) => { instagram = closeDraft(instagram, did); return structuredClone(instagram); }),
    closeOtherInstagramPosts: vi.fn(async () => { instagram = instagram.drafts.filter((d) => !d.looksLikeCat).reduce((acc, d) => closeDraft(acc, d.id), instagram); return structuredClone(instagram); }),
    teamMe: async () => session,
    phoneAlerts: async () => ({ on: true, publicKey: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U", devices: 0 }),
    addAlertPhone: vi.fn(async () => ({ devices: 1 })),
    removeAlertPhone: vi.fn(async () => ({ devices: 0 })),
    team: async () => team,
    addTeamMember: vi.fn(async (input) => { const m: TeamMember = { id: id(), name: input.name, ...(input.contact.includes("@") ? { email: input.contact } : { phone: input.contact.replace(/\s/g, "") }), role: input.role }; team = [...team, m]; return m; }),
    changeTeamRole: vi.fn(async (mid, role) => { team = role ? team.map((m) => (m.id === mid ? { ...m, role } : m)) : team.filter((m) => m.id !== mid); return {}; }),
    features: async () => features,
    translationStatus: async () => ({ on: true, provider: "DeepL" }),
    fillTranslations: async () => ({ on: true, updated: 3 }),
    people: async () => seedAccounts.map((a) => ({ ...a, ...person(a.id) })),
    person: async () => { throw new Error("not used"); },
    givePatinhas: vi.fn(async (accountId, input) => {
      if (input.action === "ajuste") { const e = { id: id(), accountId, action: "ajuste" as const, points: input.points!, quantity: 1, at: now.toISOString(), by: "equipa" as const }; entries.push(e); return e; }
      const r = award(rules, entries.filter((e) => e.accountId === accountId), { id: id(), accountId, action: input.action, at: now, quantity: input.quantity, note: input.note, by: "equipa" });
      if (!r.ok) throw new Error(r.error);
      entries.push(r.entry);
      return r.entry;
    }),
    redemptions: async () => redemptions.map((r) => ({ ...r, personName: seedAccounts.find((a) => a.id === r.accountId)?.name })),
    markRedemptionUsed: async (rid) => { redemptions = redemptions.map((r) => (r.id === rid ? { ...r, status: "usada" as const } : r)); return redemptions.find((r) => r.id === rid)!; },
    cancelRedemption: async (rid) => { redemptions = redemptions.map((r) => (r.id === rid ? { ...r, status: "cancelada" as const } : r)); return redemptions.find((r) => r.id === rid)!; },
    pointsRules: async () => rules,
    savePointsRules: vi.fn(async (r) => { rules = r; return r; }),
    badges: async () => badges,
    saveBadge: async (b) => { badges = [...badges.filter((x) => x.id !== b.id), b]; return b; },
    deleteBadge: async (bid) => { badges = badges.filter((b) => b.id !== bid); },
    challenges: async () => challenges.map((c) => ({ ...c, progress: c.extraProgress })),
    saveChallenge: async (c) => { const x = { ...c, id: c.id ?? id() }; challenges = [...challenges.filter((y) => y.id !== x.id), x]; return x; },
    deleteChallenge: async (cid) => { challenges = challenges.filter((c) => c.id !== cid); },
    updatePartner: vi.fn(async (pid, changes) => { partners = partners.map((p) => (p.id === pid ? { ...p, ...changes } : p)); return partners.find((p) => p.id === pid)!; }),
    shifts: async ({ from, to }) => shifts.filter((s) => s.endsAt >= from && s.startsAt <= to),
    createShift: vi.fn(async (input) => { const s = { ...input, id: id(), signups: [] }; shifts.push(s); return s; }),
    createWeekly: async (rule) => { const created = expandWeeklyRule(rule, "serie", id); shifts.push(...created); return { created: created.length }; },
    deleteShift: async (sid) => { shifts = shifts.filter((s) => s.id !== sid); },
    addSignUp: async (sid, v) => {
      const s = shifts.find((x) => x.id === sid)!;
      const r = signUp(s, { volunteerId: `v-${v.phone}`, ...v }, now);
      if (!r.ok) throw new Error(r.error);
      shifts = shifts.map((x) => (x.id === sid ? r.shift : x));
      return r.shift;
    },
    removeSignUp: async (sid, vid) => { shifts = shifts.map((x) => (x.id === sid ? { ...x, signups: x.signups.filter((s) => s.volunteerId !== vid) } : x)); return shifts.find((x) => x.id === sid)!; },
    markPresent: async (sid, vid) => { shifts = shifts.map((x) => (x.id === sid ? checkIn(x, vid, now) : x)); return shifts.find((x) => x.id === sid)!; },
    fosterPlacements: async () => seedFosterPlacements,
    saveFosterPlacement: async (p) => ({ ...p, id: p.id ?? id() }),
    fosterApplications: async () => fosterApplications,
    setFosterApplicationStatus: async (aid, status) => {
      const a = fosterApplications.find((x) => x.id === aid)!;
      a.status = status;
      return a;
    },
    sponsorships: async () => sponsors.map((s) => ({ ...s, needsUpdate: s.id === "sp-1" })),
    saveSponsorship: async (s) => { const saved = { ...s, id: s.id ?? id() }; sponsors = [...sponsors.filter((x) => x.id !== saved.id), saved]; return saved; },
    closeSponsorship: vi.fn(async (sid: string, action: "recusar" | "remover", by?: string) => {
      const s = sponsors.find((x) => x.id === sid)!;
      const closed = { ...s, active: false, pending: false, closed: { reason: action === "recusar" ? "recusado" as const : "removido" as const, at: now.toISOString(), ...(by ? { by } : {}) } };
      sponsors = sponsors.map((x) => (x.id === sid ? closed : x));
      return closed;
    }),
    sponsorLetters: async (slug) => letters.filter((l) => !slug || l.catSlug === slug),
    sendSponsorLetter: vi.fn(async ({ by, ...input }) => {
      const letter = { ...input, id: id(), catName: cats.find((c) => c.slug === input.catSlug)?.name ?? input.catSlug, by, createdAt: now.toISOString() };
      letters = [letter, ...letters];
      return { letter, sponsors: seedSponsorships.filter((s) => s.catSlug === input.catSlug && s.active).length, emailed: 1 };
    }),
    cats: async () => cats,
    createCat: async (input) => { const c = { ...input, id: id(), updatedAt: now.toISOString() }; cats = [...cats, c]; return c; },
    updateCat: vi.fn(async (cid, changes) => { cats = cats.map((c) => (c.id === cid ? { ...c, ...changes } : c)); return cats.find((c) => c.id === cid)!; }),
    posts: async () => posts,
    createPost: vi.fn(async (input) => { const post = { ...input, id: id(), updatedAt: now.toISOString() }; posts = [post, ...posts]; return post; }),
    updatePost: vi.fn(async (pid, changes) => { posts = posts.map((p) => (p.id === pid ? { ...p, ...changes } : p)); return posts.find((p) => p.id === pid)!; }),
    promotions: async () => promotions.map(view),
    promotionChannels: async () => promotionChannels.map((c) => ({ channel: c, label: promotionChannelLabel[c], ready: c !== "facebook-story", setup: c === "facebook-story" ? "O Facebook ainda não está ligado." : undefined })),
    editPromotion: vi.fn(async (pid, edit) => setPromotion(pid, (p) => editPromotion(p, edit, now))),
    socialRules: async () => socialRules,
    saveSocialRules: vi.fn(async (r) => { socialRules = structuredClone(r); return socialRules; }),
    promotionAction: vi.fn(async (pid, action) => setPromotion(pid, (p) => ({ ...p, status: action === "aprovar" ? "aprovada" : action === "cancelar" ? "cancelada" : action === "publicar" ? "publicada" : "rascunho" }))),
    pages: async () => pages,
    updatePage: async (pid, changes) => { pages = pages.map((p) => (p.id === pid ? { ...p, ...changes } : p)); return pages.find((p) => p.id === pid)!; },
    uploadPhoto: vi.fn(async () => ({ url: `/demo/novo-${++n}.jpg` })),
    partners: async () => partners,
    partnerApplications: async () => [],
    adoptionInterests: async () => [{ id: "i1", catSlug: "tobias", name: "Maria Silva", phone: "912345678", town: "Viana do Castelo", bestTime: "tarde", receivedAt: now.toISOString() }],
    impact: async () => seedImpact,
    saveImpact: async (i) => i,
    seoAudit: async () => {
      const items = pages.map((p) => {
        const seo = resolveSeo(seedSeoSettings, { path: p.path, title: p.heading, description: p.intro, overrides: p.seo });
        return { id: p.id, kind: "pagina" as const, label: p.heading, path: p.path, title: seo.title, description: seo.description, noindex: !seo.robots.index };
      });
      return { items, issues: auditSeo(items) };
    },
    seoSettings: async () => seedSeoSettings,
    saveSeoSettings: async (s) => s,
    saveSeo: vi.fn(async () => ({})),
    redirects: async () => redirects,
    addRedirect: async (r) => { const x = { ...r, id: id() }; redirects = [...redirects, x]; return x; },
    deleteRedirect: async (rid) => { redirects = redirects.filter((r) => r.id !== rid); },
  };
  return api;
}
