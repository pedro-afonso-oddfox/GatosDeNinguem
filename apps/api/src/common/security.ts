import { timingSafeEqual } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Contact } from "@gn/domain";
import type { ApiOptions } from "./options";

/**
 * Protections every request goes through: browser security headers, limits on how often one person may
 * ask for sign-in codes, send forms or guess the back-office password, and a small default body size.
 */

/** Bodies above this are refused (413), except on the photo uploads. */
export const DEFAULT_BODY_LIMIT = 256 * 1024;

type Rule = { name: string; limit: number; windowMs: number; matches: (method: string, path: string) => boolean };

const post = (re: RegExp) => (method: string, path: string) => method === "POST" && re.test(path);

/** Public endpoints that send emails or store what strangers write. */
export const RATE_RULES: Rule[] = [
  { name: "codigo", limit: 10, windowMs: 15 * 60_000, matches: post(/^\/(conta|equipa)\/codigo$/) },
  { name: "entrar", limit: 20, windowMs: 15 * 60_000, matches: post(/^\/(conta|equipa)\/entrar$/) },
  {
    name: "formularios",
    limit: 20,
    windowMs: 60 * 60_000,
    matches: post(/^\/(contacto|newsletter|adoptions\/interest|partners\/applications|loja\/doacoes|escalas\/turnos\/[^/]+\/inscricao|escalas\/familias-temporarias\/candidatura|escalas\/padrinhos\/pedido|alertas|alertas\/push)$/),
  },
];

/** Wrong passwords or session tokens from one place before it is shut out for a while. */
export const AUTH_FAILURE_RULE = { limit: 20, windowMs: 15 * 60_000 };

/** Counts requests per key in fixed windows. One process, kept in memory: enough for a single API instance. */
export class RateLimiter {
  private buckets = new Map<string, { start: number; count: number }>();
  private lastSweep = 0;
  constructor(private readonly now: () => number = Date.now) {}

  /** Records one request; says whether it is still within the limit, and if not, how long to wait. */
  hit(key: string, limit: number, windowMs: number) {
    const b = this.bucket(key, windowMs);
    b.count++;
    return b.count <= limit ? { ok: true as const } : { ok: false as const, retryAfter: this.retryAfter(b, windowMs) };
  }

  /** Checks without counting. */
  peek(key: string, limit: number, windowMs: number) {
    const b = this.bucket(key, windowMs);
    return b.count < limit ? { ok: true as const } : { ok: false as const, retryAfter: this.retryAfter(b, windowMs) };
  }

  private retryAfter(b: { start: number }, windowMs: number) {
    return Math.max(1, Math.ceil((b.start + windowMs - this.now()) / 1000));
  }

  private bucket(key: string, windowMs: number) {
    const now = this.now();
    this.sweep(now);
    let b = this.buckets.get(key);
    if (!b || now - b.start >= windowMs) {
      b = { start: now, count: 0 };
      this.buckets.set(key, b);
    }
    return b;
  }

  /** Forgets old windows now and then, so memory does not grow with every visitor. */
  private sweep(now: number) {
    if (now - this.lastSweep < 60_000) return;
    this.lastSweep = now;
    for (const [k, b] of this.buckets) if (now - b.start > 2 * 60 * 60_000) this.buckets.delete(k);
  }
}

const safeEqual = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const ipLike = /^[0-9a-fA-F:.]{2,45}$/;

/**
 * Who is asking. The public site calls the API from its own server, so it passes the visitor's address in
 * x-gn-client-ip, proven by the shared x-gn-internal secret. Behind a proxy, the host's own header can be named.
 */
export function clientIp(req: FastifyRequest, options: Pick<ApiOptions, "internalSecret" | "clientIpHeader">): string {
  const header = (name: string) => {
    const v = req.headers[name];
    return (Array.isArray(v) ? v[0] : v)?.trim();
  };
  const secret = options.internalSecret;
  const proof = header("x-gn-internal");
  if (secret && proof && safeEqual(proof, secret)) {
    const forwarded = header("x-gn-client-ip");
    if (forwarded && ipLike.test(forwarded)) return forwarded;
  }
  if (options.clientIpHeader) {
    const fromProxy = header(options.clientIpHeader.toLowerCase())?.split(",")[0]?.trim();
    if (fromProxy && ipLike.test(fromProxy)) return fromProxy;
  }
  return req.ip;
}

const API_CSP = "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";

export function installSecurity(fastify: FastifyInstance, options: ApiOptions) {
  // Photo uploads are the only big bodies; everything else stays small.
  fastify.addHook("onRoute", (route) => {
    const methods = Array.isArray(route.method) ? route.method : [route.method];
    if (methods.includes("POST") && (route.url === "/uploads" || route.url === "/conta/eu/cuidados/fotos")) {
      route.bodyLimit = options.uploadBodyLimit ?? route.bodyLimit;
    }
  });

  fastify.addHook("onSend", async (req, reply, payload) => {
    reply.header("x-content-type-options", "nosniff");
    reply.header("x-frame-options", "DENY");
    reply.header("referrer-policy", "no-referrer");
    reply.header("strict-transport-security", "max-age=63072000; includeSubDomains");
    reply.header("content-security-policy", API_CSP);
    reply.header("cross-origin-opener-policy", "same-origin");
    reply.removeHeader("x-powered-by");
    // Personal and back-office answers must never sit in a shared cache.
    if (req.headers.authorization && !reply.hasHeader("cache-control")) reply.header("cache-control", "no-store");
    return payload;
  });

  if (options.rateLimits === false) return;
  const limiter = new RateLimiter(options.now ? () => options.now!().getTime() : undefined);
  const tooMany = (retryAfter: number) => ({ statusCode: 429, message: "Fez muitos pedidos seguidos. Espere um pouco e tente outra vez." , retryAfter });

  fastify.addHook("onRequest", async (req, reply) => {
    const ip = clientIp(req, options);
    const path = req.url.split("?")[0]!;
    if (req.headers.authorization) {
      const locked = limiter.peek(`auth-falhou:${ip}`, AUTH_FAILURE_RULE.limit, AUTH_FAILURE_RULE.windowMs);
      if (!locked.ok) return reply.code(429).header("retry-after", String(locked.retryAfter)).send(tooMany(locked.retryAfter));
    }
    for (const rule of RATE_RULES) {
      if (!rule.matches(req.method, path)) continue;
      const r = limiter.hit(`${rule.name}:${ip}`, rule.limit, rule.windowMs);
      if (!r.ok) return reply.code(429).header("retry-after", String(r.retryAfter)).send(tooMany(r.retryAfter));
    }
  });

  fastify.addHook("onResponse", async (req, reply) => {
    if (reply.statusCode === 401 && req.headers.authorization) {
      limiter.hit(`auth-falhou:${clientIp(req, options)}`, AUTH_FAILURE_RULE.limit, AUTH_FAILURE_RULE.windowMs);
    }
  });
}

/** "ana.silva@gmail.com" → "an***@gmail.com", "912345678" → "*****5678": enough to tell people apart in a log. */
export function maskContact(to: Contact) {
  if (to.kind === "email") {
    const [user = "", domain = ""] = to.value.split("@");
    return `${user.slice(0, 2)}***@${domain}`;
  }
  return `${"*".repeat(Math.max(0, to.value.length - 4))}${to.value.slice(-4)}`;
}
