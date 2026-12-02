// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { crossSiteRequest, sameSecret, visitorHeaders, visitorIp } from "./api-proxy";

const req = (method: string, headers: Record<string, string> = {}) => new Request("http://localhost:3000/api/conta/eu", { method, headers });

afterEach(() => vi.unstubAllEnvs());

describe("crossSiteRequest", () => {
  it("lets the site's own pages through", () => {
    expect(crossSiteRequest(req("POST", { "sec-fetch-site": "same-origin" }))).toBe(false);
    expect(crossSiteRequest(req("POST", { origin: "https://gatosdeninguem.pt", host: "gatosdeninguem.pt" }))).toBe(false);
  });

  it("blocks another website posting with the visitor's browser", () => {
    expect(crossSiteRequest(req("POST", { "sec-fetch-site": "cross-site" }))).toBe(true);
    expect(crossSiteRequest(req("DELETE", { "sec-fetch-site": "same-site" }))).toBe(true);
    expect(crossSiteRequest(req("PATCH", { origin: "https://mau.example", host: "gatosdeninguem.pt" }))).toBe(true);
    expect(crossSiteRequest(req("POST", { origin: "null", host: "gatosdeninguem.pt" }))).toBe(true);
  });

  it("never blocks reading", () => {
    expect(crossSiteRequest(req("GET", { "sec-fetch-site": "cross-site" }))).toBe(false);
  });
});

describe("visitor address", () => {
  it("prefers the host's own header", () => {
    vi.stubEnv("CLIENT_IP_HEADER", "true-client-ip");
    expect(visitorIp(req("POST", { "true-client-ip": "203.0.113.5", "x-forwarded-for": "1.2.3.4" }))).toBe("203.0.113.5");
  });

  it("falls back to the first forwarded address and ignores junk", () => {
    expect(visitorIp(req("POST", { "x-forwarded-for": "203.0.113.6, 10.0.0.1" }))).toBe("203.0.113.6");
    expect(visitorIp(req("POST", { "x-forwarded-for": "<script>" }))).toBeUndefined();
  });

  it("passes the address on only with the shared secret", () => {
    expect(visitorHeaders(req("POST", { "x-forwarded-for": "203.0.113.6" }))).toEqual({});
    vi.stubEnv("INTERNAL_API_SECRET", "segredo");
    expect(visitorHeaders(req("POST", { "x-forwarded-for": "203.0.113.6" }))).toEqual({ "x-gn-internal": "segredo", "x-gn-client-ip": "203.0.113.6" });
  });
});

describe("sameSecret", () => {
  it("compares exactly", () => {
    expect(sameSecret("abc", "abc")).toBe(true);
    expect(sameSecret("abd", "abc")).toBe(false);
    expect(sameSecret("ab", "abc")).toBe(false);
    expect(sameSecret(null, "abc")).toBe(false);
    expect(sameSecret("", undefined)).toBe(false);
  });
});
