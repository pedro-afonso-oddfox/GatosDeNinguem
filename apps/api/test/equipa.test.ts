import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import type { Contact } from "@gn/domain";
import { createApp } from "../src/app";
import { InMemoryContentRepository } from "../src/content/in-memory.repository";
import { InMemoryPatinhasRepository } from "../src/patinhas/repository";

const TOKEN = "test-admin-token";
const emergency = { authorization: `Bearer ${TOKEN}` };
let app: NestFastifyApplication;
const sent: { to: Contact; code: string }[] = [];
const pushes = vi.fn(async (_to: { endpoint: string }, _n: { title: string; body: string; url: string; image?: string }) => "ok" as "ok" | "gone");

beforeAll(async () => {
  app = await createApp({
    repository: new InMemoryContentRepository(),
    patinhas: new InMemoryPatinhasRepository(),
    adminToken: TOKEN,
    onContentChanged: async () => {},
    logger: false,
    rateLimits: false,
    sendLoginCode: async (to, code) => { sent.push({ to, code }); },
    sendPush: pushes,
    pushPublicKey: "chave-publica-vapid",
    managementUrl: "https://gestao.exemplo.pt",
  });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});
afterAll(async () => app.close());

type Method = "GET" | "POST" | "PATCH" | "PUT";
const req = (method: Method, url: string, payload?: object, headers?: Record<string, string>) => app.inject({ method, url, payload, headers });
async function enter(contact: string) {
  const asked = await req("POST", "/equipa/codigo", { contact });
  if (asked.statusCode !== 200) return { status: asked.statusCode, message: asked.json().message as string };
  const done = await req("POST", "/equipa/entrar", { contact, code: sent.at(-1)!.code });
  return { status: done.statusCode, auth: { authorization: `Bearer ${done.json().token}` }, session: done.json().session };
}

describe("the management app team", () => {
  let gestora: Record<string, string>;
  let voluntario: Record<string, string>;

  it("only people in the team get a sign-in code", async () => {
    const r = await enter("rita@exemplo.pt");
    expect(r).toMatchObject({ status: 403, message: expect.stringMatching(/não tem acesso à gestão/) });
  });

  it("the emergency key adds the first gestora, who then signs in with her own code", async () => {
    expect((await req("POST", "/equipa", { name: "Rita Gomes", contact: "rita@exemplo.pt", role: "gestor" }, emergency)).statusCode).toBe(201);
    const r = await enter("rita@exemplo.pt");
    expect(r.status).toBe(200);
    expect(r.session).toMatchObject({ name: "Rita Gomes", role: "gestor" });
    gestora = r.auth!;
    expect((await req("GET", "/equipa/eu", undefined, gestora)).json()).toMatchObject({ name: "Rita Gomes", role: "gestor" });
  });

  it("a gestora adds a volunteer by mobile number", async () => {
    const res = await req("POST", "/equipa", { name: "Tiago Lima", contact: "912 345 678", role: "voluntario" }, gestora);
    expect(res.json()).toMatchObject({ name: "Tiago Lima", phone: "912345678", role: "voluntario" });
    voluntario = (await enter("912345678")).auth!;
    const list = (await req("GET", "/equipa", undefined, gestora)).json();
    expect(list.map((m: { name: string }) => m.name)).toEqual(["Rita Gomes", "Tiago Lima"]);
  });

  it("volunteers use the day to day, but see no personal data and cannot manage the team", async () => {
    expect((await req("GET", "/equipa/eu", undefined, voluntario)).json()).toMatchObject({ role: "voluntario" });
    expect((await req("GET", "/escalas/turnos", undefined, voluntario)).statusCode).toBe(200);
    expect((await req("GET", "/cuidados/ronda?data=2026-11-07", undefined, voluntario)).statusCode).toBe(200);
    expect((await req("GET", "/loja/gestao/artigos", undefined, voluntario)).statusCode).toBe(200);
    for (const url of ["/adoptions/interest", "/escalas/padrinhos", "/loja/gestao/pedidos", "/equipa"]) {
      expect((await req("GET", url, undefined, voluntario)).statusCode, url).toBe(403);
    }
    expect((await req("POST", "/equipa", { name: "Outra", contact: "outra@exemplo.pt", role: "gestor" }, voluntario)).statusCode).toBe(403);
  });

  it("records changes under the signed-in person's name, whatever name the form sends", async () => {
    const cats = (await req("GET", "/cats")).json() as { id: string }[];
    const res = await req("PUT", `/cuidados/gatos/${cats[0]!.id}/localizacao`, { by: { name: "Outra pessoa" }, location: { area: "caramelo", spot: "solto" } }, voluntario);
    expect(res.statusCode).toBeLessThan(300);
    expect(res.json().updatedBy).toMatchObject({ name: "Tiago Lima" });
  });

  it("a sick cat reported by a volunteer reaches the others' phones at once, with where it is and who said it", async () => {
    const phone = { endpoint: "https://push.exemplo.com/rita", keys: { p256dh: "chave-p256dh-da-rita", auth: "auth-da-rita" } };
    expect((await req("GET", "/equipa/alertas", undefined, gestora)).json()).toMatchObject({ on: true, publicKey: "chave-publica-vapid", devices: 0 });
    expect((await req("POST", "/equipa/alertas", { subscription: phone }, gestora)).json()).toEqual({ devices: 1 });
    // The emergency key belongs to nobody, so it cannot receive alerts.
    expect((await req("POST", "/equipa/alertas", { subscription: phone }, emergency)).statusCode).toBe(409);
    const cats = (await req("GET", "/cats")).json() as { id: string; name: string }[];
    pushes.mockClear();
    const res = await req("POST", "/cuidados/notas", { by: { name: "x" }, catId: cats[0]!.id, text: "Não come desde ontem e está muito parado.", urgency: "urgente" }, voluntario);
    expect(res.statusCode).toBe(201);
    expect(pushes).toHaveBeenCalledTimes(1);
    const [to, n] = pushes.mock.calls[0]!;
    expect(to.endpoint).toBe(phone.endpoint);
    expect(n.title).toBe(`🚨 Urgente: ${cats[0]!.name}`);
    expect(n.body).toContain("Contentor Caramelo");
    expect(n.body).toContain("— Tiago Lima");
    expect(n.url).toBe(`https://gestao.exemplo.pt/cuidados/${cats[0]!.id}`);
  });

  it("forgets a phone that no longer accepts notifications", async () => {
    pushes.mockResolvedValueOnce("gone");
    const cats = (await req("GET", "/cats")).json() as { id: string }[];
    await req("POST", "/cuidados/notas", { by: { name: "Tiago" }, catId: cats[0]!.id, text: "Vomitou duas vezes.", urgency: "urgente" }, voluntario);
    expect((await req("GET", "/equipa/alertas", undefined, gestora)).json()).toMatchObject({ devices: 0 });
  });

  it("nobody outside the team can add people", async () => {
    expect((await req("POST", "/equipa", { name: "Intrusa", contact: "x@exemplo.pt", role: "gestor" })).statusCode).toBe(401);
  });

  it("taking someone out of the team closes the management app to them at once", async () => {
    const id = (await req("GET", "/equipa", undefined, gestora)).json().find((m: { name: string }) => m.name === "Tiago Lima").id;
    expect((await req("PATCH", `/equipa/${id}`, { role: null }, gestora)).statusCode).toBe(200);
    expect((await req("GET", "/escalas/turnos", undefined, voluntario)).statusCode).toBe(401);
  });

  it("a gestora cannot take away her own access", async () => {
    const id = (await req("GET", "/equipa", undefined, gestora)).json().find((m: { name: string }) => m.name === "Rita Gomes").id;
    expect((await req("PATCH", `/equipa/${id}`, { role: "voluntario" }, gestora)).statusCode).toBe(409);
  });

  it("a normal site account is not let in", async () => {
    await req("POST", "/conta/codigo", { contact: "ze@exemplo.pt", name: "Zé", consent: true });
    const done = await req("POST", "/conta/entrar", { contact: "ze@exemplo.pt", code: sent.at(-1)!.code });
    expect((await req("GET", "/escalas/turnos", undefined, { authorization: `Bearer ${done.json().token}` })).statusCode).toBe(401);
  });
});
