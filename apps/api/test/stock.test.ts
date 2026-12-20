import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import type { Contact } from "@gn/domain";
import { createApp } from "../src/app";
import { InMemoryContentRepository } from "../src/content/in-memory.repository";
import { InMemoryPatinhasRepository } from "../src/patinhas/repository";

const TOKEN = "test-admin-token";
const emergency = { authorization: `Bearer ${TOKEN}` };
let app: NestFastifyApplication;
const sent: { to: Contact; code: string }[] = [];
let clock = new Date("2026-12-20T10:00:00.000Z");

beforeAll(async () => {
  app = await createApp({
    repository: new InMemoryContentRepository(),
    patinhas: new InMemoryPatinhasRepository(),
    adminToken: TOKEN, onContentChanged: async () => {}, logger: false, rateLimits: false, now: () => clock,
    sendLoginCode: async (to, code) => { sent.push({ to, code }); },
  });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});
afterAll(async () => app.close());

type Method = "GET" | "POST" | "PATCH" | "DELETE";
const req = (method: Method, url: string, payload?: object, headers?: Record<string, string>) => app.inject({ method, url, payload, headers });

describe("gatil stock", () => {
  let maria: Record<string, string>;
  let areia: string;

  it("volunteers keep the stock, under their own name", async () => {
    await req("POST", "/equipa", { name: "Maria Silva", contact: "maria@exemplo.pt", role: "voluntario" }, emergency);
    await req("POST", "/equipa/codigo", { contact: "maria@exemplo.pt" });
    maria = { authorization: `Bearer ${(await req("POST", "/equipa/entrar", { contact: "maria@exemplo.pt", code: sent.at(-1)!.code })).json().token}` };
    const res = await req("POST", "/stock", { name: "Areia aglomerante", category: "areia", unit: "sacos", quantity: 10, minimum: 4 }, maria);
    expect(res.statusCode).toBe(201);
    expect(res.json().updatedBy).toMatchObject({ name: "Maria Silva" });
    areia = res.json().id;
    expect((await req("GET", "/stock/precisamos")).json()).toEqual([]);
  });

  it("when an article runs low, the site and the social networks ask for it", async () => {
    clock = new Date("2026-12-21T09:00:00.000Z");
    const moved = await req("POST", `/stock/${areia}/movimentos`, { reason: "usado", amount: 7 }, maria);
    expect(moved.json()).toMatchObject({ quantity: 3 });
    expect((await req("GET", "/stock/precisamos")).json()).toMatchObject([{ name: "Areia aglomerante", level: "pouco", missing: 5 }]);
    const post = (await req("GET", "/posts/o-que-falta-no-gatil")).json();
    expect(post).toMatchObject({ title: "O que nos falta no gatil", category: "precisamos", appeal: { kind: "falta-recursos", asks: ["bens"] } });
    expect(post.body).toContain("🪣 Areia aglomerante");
    const promos = (await req("GET", "/promocoes", undefined, emergency)).json() as { source: string; sourceKey: string }[];
    expect(promos.some((p) => p.source === "apelo" && p.sourceKey === post.id)).toBe(true);
    const moves = (await req("GET", `/stock/movimentos?artigo=${areia}`, undefined, maria)).json();
    expect(moves[0]).toMatchObject({ reason: "usado", before: 10, after: 3, by: { name: "Maria Silva" } });
  });

  it("closes the request once donations arrive", async () => {
    await req("POST", `/stock/${areia}/movimentos`, { reason: "doado", amount: 12 }, maria);
    expect((await req("GET", "/stock/precisamos")).json()).toEqual([]);
    expect((await req("GET", "/posts/o-que-falta-no-gatil")).json().appeal.resolvedAt).toBeTruthy();
  });

  it("the usual list starts uncounted, so it asks for nothing yet", async () => {
    const r = await req("POST", "/stock/lista-habitual", {}, maria);
    expect(r.json().added).toBeGreaterThan(5);
    expect((await req("GET", "/stock/precisamos")).json()).toEqual([]);
  });

  it("only gestores delete articles; the public cannot change anything", async () => {
    expect((await req("DELETE", `/stock/${areia}`, undefined, maria)).statusCode).toBe(403);
    expect((await req("POST", "/stock", { name: "X", category: "outros", unit: "unidades", quantity: 1, minimum: 0 })).statusCode).toBe(401);
    expect((await req("DELETE", `/stock/${areia}`, undefined, emergency)).statusCode).toBe(204);
  });
});
