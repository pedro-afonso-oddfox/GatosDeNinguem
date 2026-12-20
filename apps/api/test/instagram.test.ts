import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../src/app";
import { InMemoryContentRepository } from "../src/content/in-memory.repository";
import { instagramGraphSource } from "../src/instagram/source";
import { InMemoryPatinhasRepository } from "../src/patinhas/repository";

const TOKEN = "test-admin-token";
const admin = { authorization: `Bearer ${TOKEN}` };
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46]);
let app: NestFastifyApplication;
let failNext = false;
const calls: string[] = [];

const media = [
  { id: "p2", media_type: "CAROUSEL_ALBUM", caption: "Olá, sou a Mia! Tenho 2 anos e procuro uma família. Já estou vacinada. #adocao", permalink: "https://www.instagram.com/p/p2/", timestamp: "2026-12-19T18:00:00+0000",
    children: { data: [{ media_type: "IMAGE", media_url: "https://cdn.instagram.test/a.jpg" }, { media_type: "VIDEO", thumbnail_url: "https://cdn.instagram.test/b.jpg" }] } },
  { id: "p1", media_type: "IMAGE", media_url: "https://cdn.instagram.test/c.jpg", caption: "Obrigado a todos pela feira!", permalink: "https://www.instagram.com/p/p1/", timestamp: "2026-12-10T10:00:00+0000" },
];

const fakeFetch = (async (input: string | URL | Request) => {
  const url = String(input);
  calls.push(url);
  if (url.startsWith("https://graph.facebook.com/")) {
    if (failNext) { failNext = false; return new Response(JSON.stringify({ error: { message: "Invalid OAuth access token" } }), { status: 400 }); }
    return Response.json({ data: media });
  }
  return new Response(JPEG, { headers: { "content-type": "image/jpeg" } });
}) as typeof fetch;

beforeAll(async () => {
  app = await createApp({
    repository: new InMemoryContentRepository(),
    patinhas: new InMemoryPatinhasRepository(),
    adminToken: TOKEN, onContentChanged: async () => {}, logger: false, rateLimits: false, now: () => new Date("2026-12-20T15:00:00.000Z"),
    uploadDir: mkdtempSync(join(tmpdir(), "gn-ig-")), publicUrl: "https://api.exemplo.pt",
    instagram: instagramGraphSource({ igUserId: "178", pageToken: "segredo", fetch: fakeFetch }),
  });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});
afterAll(async () => app.close());

const req = (method: "GET" | "POST", url: string, headers?: Record<string, string>) => app.inject({ method, url, headers });

describe("cat drafts from Instagram", () => {
  it("copies new posts' photos, guesses the cat and never brings back a closed post", async () => {
    expect((await req("GET", "/instagram")).statusCode).toBe(401);
    expect((await req("GET", "/instagram", admin)).json()).toMatchObject({ configured: true, drafts: [], done: [] });

    const first = await req("POST", "/instagram/verificar", admin);
    expect(first.statusCode).toBe(200);
    expect(first.json().added).toBe(2);
    expect(calls[0]).toContain("https://graph.facebook.com/v23.0/178/media?");
    const [mia, feira] = first.json().inbox.drafts;
    expect(mia).toMatchObject({ id: "p2", looksLikeCat: true, guess: { name: "Mia", sex: "femea", ageYears: 2, vaccinated: true, status: "para-adocao" } });
    expect(mia.photos).toHaveLength(2);
    expect(mia.photos[0].url).toMatch(/^https:\/\/api\.exemplo\.pt\/uploads\/[0-9a-f-]{36}\.jpg$/);
    expect((await req("GET", new URL(mia.photos[0].url).pathname)).statusCode).toBe(200);
    expect(feira).toMatchObject({ id: "p1", looksLikeCat: false });

    // Checking again adds nothing.
    expect((await req("POST", "/instagram/verificar", admin)).json().added).toBe(0);

    expect((await req("POST", "/instagram/rascunhos/p2/fechar", admin)).statusCode).toBe(200);
    expect((await req("POST", "/instagram/rascunhos/p2/fechar", admin)).statusCode).toBe(404);
    expect((await req("POST", "/instagram/outras/fechar", admin)).json()).toMatchObject({ drafts: [], done: ["p2", "p1"] });
    expect((await req("POST", "/instagram/verificar", admin)).json().added).toBe(0);
  });

  it("says why Instagram failed, in the inbox too", async () => {
    failNext = true;
    const res = await req("POST", "/instagram/verificar", admin);
    expect(res.statusCode).toBe(502);
    expect(res.json().message).toContain("Invalid OAuth access token");
    expect((await req("GET", "/instagram", admin)).json().lastError).toContain("Invalid OAuth access token");
  });
});
