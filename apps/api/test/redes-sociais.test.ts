import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import type { Promotion, SocialRules } from "@gn/domain";
import { createApp } from "../src/app";
import type { PromotionMessage } from "../src/common/options";
import { InMemoryContentRepository } from "../src/content/in-memory.repository";

const TOKEN = "test-admin-token";
const auth = { authorization: `Bearer ${TOKEN}` };
// Monday 2 November 2026, 10:00 in Lisbon (winter time: UTC).
let clock = new Date("2026-11-02T10:00:00.000Z");
const repo = new InMemoryContentRepository();
const sent: { channel: string; message: PromotionMessage }[] = [];
const fake = (channel: string) => async (message: PromotionMessage) => { sent.push({ channel, message }); return { externalId: `${channel}-${sent.length}` }; };
let app: NestFastifyApplication;

beforeAll(async () => {
  app = await createApp({
    repository: repo,
    adminToken: TOKEN,
    onContentChanged: async () => {},
    logger: false,
    now: () => clock,
    siteUrl: "https://gatosdeninguem.pt",
    promotionPublishers: { "facebook-post": fake("facebook-post"), "instagram-post": fake("instagram-post"), "instagram-story": fake("instagram-story"), email: fake("email") },
  });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  await repo.saveNewsletterSignup({ email: "ana@exemplo.pt", interests: ["eventos"], consent: true, subscribedAt: clock.toISOString() });
});
afterAll(async () => app.close());

const req = (method: "GET" | "POST" | "PATCH" | "PUT", url: string, payload?: unknown) => app.inject({ method, url, payload: payload as object, headers: auth });
const list = async () => (await req("GET", "/promocoes")).json() as (Promotion & { problems: Record<string, string> })[];
const run = async () => (await req("POST", "/promocoes/correr")).json() as { published: number };
const at = (iso: string) => { clock = new Date(iso); };
const jpg = "https://api.gatosdeninguem.pt/uploads/0b9f6f4e-0000-4000-8000-000000000000.jpg";

describe("triggers", () => {
  it("start with sensible defaults and can be changed", async () => {
    const rules = (await req("GET", "/promocoes/gatilhos")).json() as SocialRules;
    expect(rules["gato-do-dia"]).toMatchObject({ on: true, everyDays: 1, hour: "18:00", autoApprove: true });
    expect(rules.evento).toMatchObject({ daysBefore: 7, everyDays: 3, autoApprove: false });
    const bad = await req("PUT", "/promocoes/gatilhos", { ...rules, "gato-do-dia": { ...rules["gato-do-dia"], hour: "seis" } });
    expect(bad.statusCode).toBe(400);
    // Keep the help-request and event tests below free of the weekly trigger.
    const ok = await req("PUT", "/promocoes/gatilhos", { ...rules, "a-espera": { ...rules["a-espera"], on: false } });
    expect(ok.statusCode).toBe(200);
  });
});

describe("gato do dia", () => {
  it("prepares tomorrow's cat ahead, approved, at the chosen time", async () => {
    await run();
    const daily = (await list()).filter((p) => p.source === "gato-do-dia");
    expect(daily).toHaveLength(1);
    expect(daily[0]).toMatchObject({ status: "aprovada", scheduledFor: "2026-11-02T18:00:00.000Z", postTitle: "Tobias" });
    expect(daily[0]!.text).toContain("https://gatosdeninguem.pt/adotar/tobias");
    // Demo photos are WebP: Instagram is left out and the note says why.
    expect(daily[0]!.channels).toEqual(["facebook-post"]);
    expect(daily[0]!.note).toMatch(/Instagram.*JPG/);
  });

  it("shows every cat once before repeating any, including recovering ones (godparents and foster homes)", async () => {
    const shown: string[] = [];
    for (let d = 2; d <= 8; d++) {
      at(`2026-11-0${d}T18:01:00.000Z`);
      await run();
      shown.push(sent.at(-1)!.message.text.split("\n")[0]!);
    }
    // Five cats need a family or a godparent: Tobias, Estrela, Carvão, Mia (longest waiting first) and Pimenta.
    expect(shown.slice(0, 5).map((t) => t.replace(/^🐾 (Gato do dia: |Hoje apresentamos )/, ""))).toEqual(["Tobias", "Estrela", "Carvão", "Mia", "Pimenta"]);
    expect(shown[5]).toContain("Tobias");
    const pimenta = sent.find((s) => s.message.text.includes("Pimenta"))!.message;
    expect(pimenta.text).toMatch(/padrinho ou de uma família temporária/);
    expect(pimenta.link).toBe("https://gatosdeninguem.pt/apadrinhar/pimenta");
  });

  it("drops a day the server missed instead of posting it late", async () => {
    at("2026-11-10T09:00:00.000Z");
    expect((await run()).published).toBe(0);
    const missed = (await list()).find((p) => p.source === "gato-do-dia" && p.scheduledFor === "2026-11-09T18:00:00.000Z")!;
    expect(missed).toMatchObject({ status: "cancelada" });
    expect((await list()).some((p) => p.source === "gato-do-dia" && p.scheduledFor === "2026-11-10T18:00:00.000Z" && p.status === "aprovada")).toBe(true);
  });

  it("moves the next one when the time changes, and stops when switched off", async () => {
    const rules = (await req("GET", "/promocoes/gatilhos")).json() as SocialRules;
    await req("PUT", "/promocoes/gatilhos", { ...rules, "gato-do-dia": { ...rules["gato-do-dia"], hour: "20:30" } });
    let pending = (await list()).filter((p) => p.source === "gato-do-dia" && p.status === "aprovada");
    expect(pending.map((p) => p.scheduledFor)).toEqual(["2026-11-10T20:30:00.000Z"]);
    await req("PUT", "/promocoes/gatilhos", { ...rules, "gato-do-dia": { ...rules["gato-do-dia"], on: false } });
    pending = (await list()).filter((p) => p.source === "gato-do-dia" && p.status === "aprovada");
    expect(pending).toEqual([]);
  });
});

describe("gato novo and final feliz", () => {
  let catId = "";

  it("announces a new cat at the next publishing time, and once more a week later", async () => {
    at("2026-11-10T15:00:00.000Z");
    const res = await req("POST", "/cats", {
      slug: "faisca", name: "Faísca", sex: "femea", ageYears: 1, status: "para-adocao", summary: "Brincalhona e curiosa.", story: "Chegou de Darque.",
      sterilized: true, vaccinated: true, microchipped: true, photos: [{ url: jpg, alt: "A Faísca, gata laranja, a brincar" }], seo: {},
    });
    expect(res.statusCode).toBe(201);
    catId = res.json().id;
    const p = (await list()).find((x) => x.sourceKey === `gato-novo:${catId}`)!;
    expect(p).toMatchObject({ status: "aprovada", scheduledFor: "2026-11-11T12:00:00.000Z", repeatEveryDays: 7, maxTimes: 2 });
    expect(p.channels).toEqual(["facebook-post", "instagram-post", "instagram-story"]);
    expect(p.text).toContain("✨ Chegou ao gatil: Faísca!");
    expect(p.text).toContain("Fêmea, 1 ano, esterilizada, vacinada, com chip.");

    at("2026-11-11T12:01:00.000Z");
    await run();
    let now = (await list()).find((x) => x.id === p.id)!;
    expect(now).toMatchObject({ status: "aprovada", timesPublished: 1, scheduledFor: "2026-11-18T12:00:00.000Z" });
    at("2026-11-18T12:01:00.000Z");
    await run();
    now = (await list()).find((x) => x.id === p.id)!;
    expect(now).toMatchObject({ status: "publicada", timesPublished: 2 });
  });

  it("celebrates an adoption, waiting for a manager's OK", async () => {
    await req("PATCH", `/cats/${catId}`, { status: "adotado", happyEnding: { text: "A Faísca já manda lá em casa.", adopterConsent: false } });
    const p = (await list()).find((x) => x.sourceKey === `final-feliz:${catId}`)!;
    expect(p).toMatchObject({ status: "rascunho", link: "/finais-felizes" });
    expect(p.text).toContain("🏡 Final feliz! A Faísca encontrou família.");
    expect(p.text).toContain("A Faísca já manda lá em casa.");
  });
});

describe("help requests", () => {
  let postId = "";
  const appeal = {
    slug: "cirurgia-do-tobias",
    title: "O Tobias precisa de uma cirurgia",
    category: "urgente",
    summary: "Partiu um dente e tem uma infeção: a cirurgia custa 380 €.",
    body: "…",
    publishedAt: "2026-11-20T09:00:00.000Z",
    photo: { url: jpg, alt: "O Tobias na clínica" },
    appeal: { kind: "emergencia-veterinaria", asks: ["donativos", "padrinhos"], catId: "cat-1", startsAt: "2026-11-20T09:00:00.000Z", everyDays: 2, until: "2026-11-26T00:00:00.000Z" },
    seo: {},
  };

  it("is posted from its first day, again every few days, until its last day", async () => {
    at("2026-11-20T09:00:00.000Z");
    const res = await req("POST", "/posts", appeal);
    expect(res.statusCode).toBe(201);
    postId = res.json().id;
    const p = (await list()).find((x) => x.postId === postId)!;
    expect(p).toMatchObject({ source: "apelo", status: "aprovada", repeatEveryDays: 2, until: "2026-11-26T00:00:00.000Z" });
    expect(p.text).toContain("🚨 Emergência veterinária: Tobias");
    expect(p.text).toContain("💛 Donativos: https://gatosdeninguem.pt/ajudar/doar");
    expect(p.text).toContain("https://gatosdeninguem.pt/noticias/cirurgia-do-tobias");

    const before = sent.length;
    for (const day of ["2026-11-20T09:05", "2026-11-22T09:05", "2026-11-24T09:05", "2026-11-26T09:05"]) {
      at(`${day}:00.000Z`);
      await run();
    }
    expect(sent.slice(before).filter((s) => s.message.text.includes("Tobias precisa")).length).toBe(3 * 3);
    expect((await list()).find((x) => x.postId === postId)).toMatchObject({ status: "publicada", timesPublished: 3 });
  });

  it("stops when it is marked resolved", async () => {
    at("2026-11-27T10:00:00.000Z");
    const res = await req("POST", "/posts", { ...appeal, slug: "falta-areia", title: "Estamos sem areia", category: "precisamos", appeal: { kind: "falta-recursos", asks: ["bens", "donativos"], needs: "Areia aglomerante", startsAt: "2026-11-27T12:00:00.000Z", everyDays: 4 } });
    const id = res.json().id;
    const p = (await list()).find((x) => x.postId === id)!;
    expect(p).toMatchObject({ status: "aprovada", scheduledFor: "2026-11-27T12:00:00.000Z" });
    expect(p.text).toContain("O que falta: Areia aglomerante");
    const post = res.json();
    await req("PATCH", `/posts/${id}`, { ...post, appeal: { ...post.appeal, resolvedAt: "2026-11-27T11:00:00.000Z" } });
    expect((await list()).find((x) => x.postId === id)).toMatchObject({ status: "cancelada", note: "O pedido foi resolvido." });
  });
});

describe("events", () => {
  it("launch a week before and come back every 3 days until the day, emailing only once", async () => {
    at("2026-12-01T10:00:00.000Z");
    const res = await req("POST", "/posts", {
      slug: "mercadinho-de-natal", title: "Mercadinho de Natal", category: "evento", summary: "Banca solidária.", body: "…", publishedAt: "2026-12-01T10:00:00.000Z",
      photo: { url: jpg, alt: "A banca" }, event: { startsAt: "2026-12-12T15:00:00.000Z", location: "Gatil" }, seo: {},
    });
    const id = res.json().id;
    const p = (await list()).find((x) => x.postId === id)!;
    expect(p).toMatchObject({ status: "rascunho", scheduledFor: "2026-12-05T15:00:00.000Z", repeatEveryDays: 3, until: "2026-12-12T15:00:00.000Z" });
    await req("POST", `/promocoes/${p.id}/aprovar`);
    const before = sent.length;
    for (const day of ["2026-12-05", "2026-12-08", "2026-12-11"]) {
      at(`${day}T15:01:00.000Z`);
      await run();
    }
    const mine = sent.slice(before).filter((s) => s.message.text.startsWith("Mercadinho de Natal"));
    expect(mine.filter((s) => s.channel === "email")).toHaveLength(1);
    expect(mine.filter((s) => s.channel === "facebook-post")).toHaveLength(3);
    expect((await list()).find((x) => x.id === p.id)).toMatchObject({ status: "publicada", timesPublished: 3 });
  });
});
