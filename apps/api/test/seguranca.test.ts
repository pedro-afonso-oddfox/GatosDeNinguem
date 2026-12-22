import { afterEach, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { createApp } from "../src/app";
import type { ApiOptions } from "../src/common/options";
import { InMemoryContentRepository } from "../src/content/in-memory.repository";

const TOKEN = "um-token-de-gestao-bem-comprido";
let app: NestFastifyApplication | undefined;
afterEach(async () => { await app?.close(); app = undefined; });

async function start(extra: Partial<ApiOptions> = {}) {
  app = await createApp({ repository: new InMemoryContentRepository(), adminToken: TOKEN, onContentChanged: async () => {}, logger: false, ...extra });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}

const contact = { name: "Ana Silva", email: "ana@example.pt", topic: "geral", message: "Olá! Gostava de saber como visitar o gatil.", consent: true };

describe("security headers", () => {
  it("tells browsers not to sniff, frame or cache what the API sends", async () => {
    const a = await start();
    const res = await a.inject({ method: "GET", url: "/health" });
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-frame-options"]).toBe("DENY");
    expect(res.headers["referrer-policy"]).toBe("no-referrer");
    expect(res.headers["strict-transport-security"]).toMatch(/max-age=\d{8}/);
    expect(res.headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(res.headers["content-security-policy"]).toContain("default-src 'none'");
  });

  it("never lets a shared cache keep a personal or back-office answer", async () => {
    const a = await start();
    const res = await a.inject({ method: "GET", url: "/cats", headers: { authorization: `Bearer ${TOKEN}` } });
    expect(res.headers["cache-control"]).toBe("no-store");
  });

  it("keeps the long cache on photos", async () => {
    const a = await start();
    const upload = await a.inject({ method: "POST", url: "/uploads", headers: { authorization: `Bearer ${TOKEN}` }, payload: { type: "image/png", data: Buffer.from("89504e470d0a1a0a00", "hex").toString("base64") } });
    const name = new URL(upload.json().url).pathname;
    const res = await a.inject({ method: "GET", url: name });
    expect(res.headers["cache-control"]).toContain("immutable");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
  });

  it("does not announce the framework", async () => {
    const a = await start();
    const res = await a.inject({ method: "GET", url: "/health" });
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });
});

describe("rate limits", () => {
  it("slows down someone asking for many sign-in codes from one place", async () => {
    const a = await start();
    const codes = [];
    for (let i = 0; i < 12; i++) {
      codes.push((await a.inject({ method: "POST", url: "/conta/codigo", payload: { contact: `pessoa${i}@example.pt` }, remoteAddress: "203.0.113.7" })).statusCode);
    }
    expect(codes.slice(0, 10).every((s) => s === 200)).toBe(true);
    expect(codes[10]).toBe(429);
    // Someone else is not affected.
    expect((await a.inject({ method: "POST", url: "/conta/codigo", payload: { contact: "outra@example.pt" }, remoteAddress: "203.0.113.8" })).statusCode).toBe(200);
  });

  it("answers a blocked request with a plain message and Retry-After", async () => {
    const a = await start();
    let res;
    for (let i = 0; i < 21; i++) res = await a.inject({ method: "POST", url: "/conta/entrar", payload: { contact: "ana@example.pt", code: "000000" }, remoteAddress: "203.0.113.9" });
    expect(res!.statusCode).toBe(429);
    expect(Number(res!.headers["retry-after"])).toBeGreaterThan(0);
    expect(res!.json().message).toMatch(/Espere/);
  });

  it("limits the public forms per person", async () => {
    const a = await start({ sendEmail: async () => {} });
    const statuses = [];
    for (let i = 0; i < 21; i++) statuses.push((await a.inject({ method: "POST", url: "/contacto", payload: contact, remoteAddress: "198.51.100.1" })).statusCode);
    expect(statuses.filter((s) => s === 201)).toHaveLength(20);
    expect(statuses[20]).toBe(429);
  });

  it("locks out guesses of the back-office password, even a right one afterwards", async () => {
    const a = await start();
    for (let i = 0; i < 20; i++) {
      expect((await a.inject({ method: "GET", url: "/cuidados/gatil", headers: { authorization: `Bearer errado-${i}` }, remoteAddress: "192.0.2.5" })).statusCode).toBe(401);
    }
    expect((await a.inject({ method: "GET", url: "/cuidados/gatil", headers: { authorization: `Bearer ${TOKEN}` }, remoteAddress: "192.0.2.5" })).statusCode).toBe(429);
    expect((await a.inject({ method: "GET", url: "/cuidados/gatil", headers: { authorization: `Bearer ${TOKEN}` }, remoteAddress: "192.0.2.6" })).statusCode).toBe(200);
  });

  it("counts the visitor behind the public site, not the site itself, when the site proves who it is", async () => {
    const a = await start({ internalSecret: "segredo-interno-do-site-123" });
    const site = (ip: string) => ({ "x-gn-internal": "segredo-interno-do-site-123", "x-gn-client-ip": ip });
    for (let i = 0; i < 10; i++) await a.inject({ method: "POST", url: "/conta/codigo", payload: { contact: `p${i}@example.pt` }, headers: site("203.0.113.20"), remoteAddress: "10.0.0.1" });
    expect((await a.inject({ method: "POST", url: "/conta/codigo", payload: { contact: "x@example.pt" }, headers: site("203.0.113.20"), remoteAddress: "10.0.0.1" })).statusCode).toBe(429);
    expect((await a.inject({ method: "POST", url: "/conta/codigo", payload: { contact: "y@example.pt" }, headers: site("203.0.113.21"), remoteAddress: "10.0.0.1" })).statusCode).toBe(200);
  });

  it("ignores a visitor's own claim about their address without the site's secret", async () => {
    const a = await start({ internalSecret: "segredo-interno-do-site-123" });
    for (let i = 0; i < 10; i++) {
      await a.inject({ method: "POST", url: "/conta/codigo", payload: { contact: `q${i}@example.pt` }, headers: { "x-gn-internal": "palpite", "x-gn-client-ip": `198.51.100.${i}` }, remoteAddress: "203.0.113.30" });
    }
    const res = await a.inject({ method: "POST", url: "/conta/codigo", payload: { contact: "z@example.pt" }, headers: { "x-gn-client-ip": "198.51.100.99" }, remoteAddress: "203.0.113.30" });
    expect(res.statusCode).toBe(429);
  });

  it("uses the hosting provider's client address header when told to", async () => {
    const a = await start({ clientIpHeader: "true-client-ip" });
    for (let i = 0; i < 10; i++) await a.inject({ method: "POST", url: "/conta/codigo", payload: { contact: `r${i}@example.pt` }, headers: { "true-client-ip": "203.0.113.40" } });
    expect((await a.inject({ method: "POST", url: "/conta/codigo", payload: { contact: "s@example.pt" }, headers: { "true-client-ip": "203.0.113.40" } })).statusCode).toBe(429);
    expect((await a.inject({ method: "POST", url: "/conta/codigo", payload: { contact: "t@example.pt" }, headers: { "true-client-ip": "203.0.113.41" } })).statusCode).toBe(200);
  });

  it("can be switched off for tests and demos", async () => {
    const a = await start({ rateLimits: false });
    for (let i = 0; i < 15; i++) expect((await a.inject({ method: "POST", url: "/conta/codigo", payload: { contact: `u${i}@example.pt` } })).statusCode).toBe(200);
  });
});

describe("request size", () => {
  it("refuses large bodies outside the photo uploads", async () => {
    const a = await start({ sendEmail: async () => {} });
    const res = await a.inject({ method: "POST", url: "/contacto", payload: { ...contact, message: "x".repeat(300_000) } });
    expect(res.statusCode).toBe(413);
  });

  it("still takes a photo of a few megabytes", async () => {
    const a = await start();
    const bytes = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.alloc(3 * 1024 * 1024)]);
    const res = await a.inject({ method: "POST", url: "/uploads", headers: { authorization: `Bearer ${TOKEN}` }, payload: { type: "image/png", data: bytes.toString("base64") } });
    expect(res.statusCode).toBe(201);
  });
});

describe("input errors", () => {
  it("answers a wrong filter with 400, not a server error", async () => {
    const a = await start();
    expect((await a.inject({ method: "GET", url: "/cats?status=<script>" })).statusCode).toBe(400);
  });
});

describe("logs", () => {
  it("masks people's addresses", async () => {
    const { maskContact } = await import("../src/common/security");
    expect(maskContact({ kind: "email", value: "ana.silva@gmail.com" })).toBe("an***@gmail.com");
    expect(maskContact({ kind: "telemovel", value: "912345678" })).toBe("*****5678");
  });
});

describe("photo privacy", () => {
  it("removes where a photo was taken (GPS) and the phone's details before it is published", async () => {
    const sharp = (await import("sharp")).default;
    const withGps = await sharp({ create: { width: 64, height: 48, channels: 3, background: { r: 200, g: 120, b: 40 } } })
      .withExif({ IFD0: { Make: "TelemovelDaAna", Copyright: "Ana Silva" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "41/1 44/1 0/1" } })
      .jpeg().toBuffer();
    expect((await sharp(withGps).metadata()).exif).toBeDefined();
    const a = await start();
    const up = await a.inject({ method: "POST", url: "/uploads", headers: { authorization: `Bearer ${TOKEN}` }, payload: { type: "image/jpeg", data: withGps.toString("base64") } });
    expect(up.statusCode).toBe(201);
    const file = await a.inject({ method: "GET", url: new URL(up.json().url).pathname });
    const meta = await sharp(file.rawPayload).metadata();
    expect(meta.exif).toBeUndefined();
    expect(meta.width).toBe(64);
    expect(file.rawPayload.includes(Buffer.from("TelemovelDaAna"))).toBe(false);
  });
});

describe("sessions", () => {
  async function signIn(a: NestFastifyApplication, codes: string[], contact: string, url = "/conta") {
    await a.inject({ method: "POST", url: `${url}/codigo`, payload: { contact, name: "Pessoa Teste", consent: true } });
    const res = await a.inject({ method: "POST", url: `${url}/entrar`, payload: { contact, code: codes.at(-1) } });
    return res.json().token as string;
  }

  it("signs a person out on every device at once", async () => {
    const codes: string[] = [];
    const a = await start({ rateLimits: false, sendLoginCode: async (_to, code) => { codes.push(code); } });
    const phone = await signIn(a, codes, "rita@example.pt");
    const laptop = await signIn(a, codes, "rita@example.pt");
    const me = (t: string) => a.inject({ method: "GET", url: "/conta/eu", headers: { authorization: `Bearer ${t}` } });
    expect((await me(phone)).statusCode).toBe(200);
    expect((await a.inject({ method: "POST", url: "/conta/eu/sair-de-todos", headers: { authorization: `Bearer ${laptop}` } })).statusCode).toBe(204);
    expect((await me(phone)).statusCode).toBe(401);
    expect((await me(laptop)).statusCode).toBe(401);
  });

  it("keeps sessions of the management team to a month", async () => {
    const codes: string[] = [];
    let now = new Date("2026-12-22T10:00:00Z");
    const { InMemoryPatinhasRepository } = await import("../src/patinhas/repository");
    const patinhas = new InMemoryPatinhasRepository();
    const a = await start({ rateLimits: false, patinhas, now: () => now, sendLoginCode: async (_to, code) => { codes.push(code); } });
    await patinhas.saveAccount({ id: "g1", name: "Gestora", email: "gestora@example.pt", showOnWall: false, createdAt: now.toISOString(), consentAt: now.toISOString(), teamRole: "gestor" });
    const token = await signIn(a, codes, "gestora@example.pt", "/equipa");
    const team = () => a.inject({ method: "GET", url: "/equipa/eu", headers: { authorization: `Bearer ${token}` } });
    expect((await team()).statusCode).toBe(200);
    now = new Date(now.getTime() + 31 * 86_400_000);
    expect((await team()).statusCode).toBe(401);
  });

  it("forgets ended sessions and old sign-in codes", async () => {
    const { InMemoryPatinhasRepository } = await import("../src/patinhas/repository");
    const repo = new InMemoryPatinhasRepository();
    const now = new Date("2026-12-22T10:00:00Z");
    await repo.saveSession({ tokenHash: "velha", accountId: "x", expiresAt: "2026-12-01T00:00:00.000Z" });
    await repo.saveSession({ tokenHash: "nova", accountId: "x", expiresAt: "2027-01-01T00:00:00.000Z" });
    await repo.saveLoginCode({ contact: "a", codeHash: "h", expiresAt: "2026-12-20T00:00:00.000Z", attempts: 0, windowStart: "2026-12-20T00:00:00.000Z", sentInWindow: 1 });
    await repo.saveLoginCode({ contact: "b", codeHash: "h", expiresAt: "2026-12-22T09:00:00.000Z", attempts: 0, windowStart: "2026-12-22T08:45:00.000Z", sentInWindow: 1 });
    await repo.purgeExpired(now);
    expect(await repo.getSession("velha")).toBeUndefined();
    expect(await repo.getSession("nova")).toBeDefined();
    expect(await repo.getLoginCode("a")).toBeUndefined();
    // Kept a day, so the daily limit on codes still counts it.
    expect(await repo.getLoginCode("b")).toBeDefined();
  });
});

describe("photos uploaded before the metadata was removed", () => {
  it("are cleaned once, in place, keeping their address", async () => {
    const sharp = (await import("sharp")).default;
    const { cleanStoredPhotos } = await import("../src/media/uploads.controller");
    const { diskPhotoStore } = await import("../src/media/photo-store");
    const { mkdtemp } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const store = diskPhotoStore(await mkdtemp(join(tmpdir(), "fotos-")));
    const base = sharp({ create: { width: 40, height: 30, channels: 3, background: { r: 10, g: 20, b: 30 } } });
    const withGps = await base.clone().withExif({ IFD0: { Make: "TelemovelDaAna" } }).jpeg().toBuffer();
    const clean = await base.clone().png().toBuffer();
    const old = "11111111-1111-1111-1111-111111111111.jpg";
    const fine = "22222222-2222-2222-2222-222222222222.png";
    await store.save(old, "image/jpeg", withGps);
    await store.save(fine, "image/png", clean);
    await store.save(`${old}.w480.webp`, "image/webp", clean);

    expect(await cleanStoredPhotos(store)).toEqual({ cleaned: 1, checked: 2 });
    expect((await sharp((await store.read(old))!).metadata()).exif).toBeUndefined();
    expect((await store.read(fine))!.equals(clean)).toBe(true);
    // Only once.
    expect(await cleanStoredPhotos(store)).toBeUndefined();
  });
});
