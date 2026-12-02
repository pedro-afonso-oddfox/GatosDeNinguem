import { timingSafeEqual } from "node:crypto";

/**
 * Helpers for the site's own /api routes, which pass visitors' requests on to the API.
 */

/**
 * Blocks requests that another website makes the visitor's browser send (CSRF).
 * Browsers say where a request comes from (Sec-Fetch-Site, Origin); tools without a browser send neither and pass,
 * since they cannot carry the visitor's session cookie anyway.
 */
export function crossSiteRequest(request: Request): boolean {
  if (request.method === "GET" || request.method === "HEAD") return false;
  const site = request.headers.get("sec-fetch-site");
  if (site) return site !== "same-origin" && site !== "none";
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    return !host || new URL(origin).host !== host;
  } catch {
    return true;
  }
}

export const forbiddenCrossSite = () => Response.json({ message: "Pedido recusado." }, { status: 403 });

const ipLike = /^[0-9a-fA-F:.]{2,45}$/;

/** The visitor's address, as the host's proxy reports it (Render: True-Client-IP), else the first X-Forwarded-For entry. */
export function visitorIp(request: Request): string | undefined {
  const named = process.env.CLIENT_IP_HEADER;
  const raw = (named && request.headers.get(named)) || request.headers.get("x-forwarded-for") || "";
  const ip = raw.split(",")[0]?.trim();
  return ip && ipLike.test(ip) ? ip : undefined;
}

/**
 * Tells the API who the visitor is, so its limits count each person rather than the site.
 * The shared INTERNAL_API_SECRET proves the header comes from the site.
 */
export function visitorHeaders(request: Request): Record<string, string> {
  const secret = process.env.INTERNAL_API_SECRET;
  const ip = visitorIp(request);
  return secret && ip ? { "x-gn-internal": secret, "x-gn-client-ip": ip } : {};
}

/** Compares secrets without leaking, through timing, how much of a guess was right. */
export function sameSecret(given: string | null | undefined, expected: string | undefined): boolean {
  if (!given || !expected) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
