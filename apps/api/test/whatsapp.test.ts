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

beforeAll(async () => {
  app = await createApp({
    repository: new InMemoryContentRepository(),
    patinhas: new InMemoryPatinhasRepository(),
    adminToken: TOKEN, onContentChanged: async () => {}, logger: false, rateLimits: false, now: () => new Date("2026-12-20T15:00:00.000Z"),
    sendLoginCode: async (to, code) => { sent.push({ to, code }); },
  });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});
afterAll(async () => app.close());

const req = (method: "GET" | "POST", url: string, payload?: object, headers?: Record<string, string>) => app.inject({ method, url, payload, headers });
async function signIn(name: string, contact: string, role: "gestor" | "voluntario") {
  await req("POST", "/equipa", { name, contact, role }, emergency);
  await req("POST", "/equipa/codigo", { contact });
  return { authorization: `Bearer ${(await req("POST", "/equipa/entrar", { contact, code: sent.at(-1)!.code })).json().token}` };
}

describe("what was already imported from WhatsApp", () => {
  it("is shared by every gestor, only grows, and is closed to volunteers and outsiders", async () => {
    const pedro = await signIn("Pedro Afonso", "pedro@exemplo.pt", "gestor");
    const maria = await signIn("Maria Silva", "maria@exemplo.pt", "voluntario");

    expect((await req("GET", "/whatsapp/importacao", undefined, pedro)).json()).toEqual({ keys: [] });
    await req("POST", "/whatsapp/importacao", { keys: ["0123456789abcdef"] }, pedro);
    const done = await req("POST", "/whatsapp/importacao", { keys: ["fedcba9876543210"], upTo: "2026-12-20T09:40" }, emergency);
    expect(done.statusCode).toBe(201);
    expect(done.json()).toMatchObject({ keys: ["0123456789abcdef", "fedcba9876543210"], upTo: "2026-12-20T09:40", lastImportAt: "2026-12-20T15:00:00.000Z" });

    expect((await req("GET", "/whatsapp/importacao", undefined, pedro)).json().upTo).toBe("2026-12-20T09:40");
    expect((await req("GET", "/whatsapp/importacao", undefined, maria)).statusCode).toBe(403);
    expect((await req("GET", "/whatsapp/importacao")).statusCode).toBe(401);
    expect((await req("POST", "/whatsapp/importacao", { keys: ["nao-e-uma-chave"] }, pedro)).statusCode).toBe(400);
  });
});
