import { managementHeaders, securityHeaders } from "./security-headers";

const get = (production: boolean, key: string) => securityHeaders({ production }).find((h) => h.key === key)?.value;

describe("securityHeaders", () => {
  it("stops other sites framing pages and browsers guessing file types", () => {
    expect(get(true, "X-Frame-Options")).toBe("DENY");
    expect(get(true, "X-Content-Type-Options")).toBe("nosniff");
    expect(get(true, "Content-Security-Policy")).toContain("frame-ancestors 'none'");
  });

  it("only runs scripts from the site itself, and never plugins", () => {
    const csp = get(true, "Content-Security-Policy")!;
    expect(csp).toMatch(/script-src 'self' 'unsafe-inline'(;|$)/);
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("connect-src 'self';");
    expect(csp).not.toContain("unsafe-eval");
  });

  it("forces https only in production, so local development keeps working", () => {
    expect(get(true, "Strict-Transport-Security")).toMatch(/max-age=63072000/);
    expect(get(false, "Strict-Transport-Security")).toBeUndefined();
    expect(get(false, "Content-Security-Policy")).toContain("unsafe-eval");
  });
});

describe("managementHeaders (/admin)", () => {
  const h = (key: string) => managementHeaders({ production: true, apiUrls: ["https://api.exemplo.pt"] }).find((x) => x.key === key)?.value;

  it("runs no inline scripts, talks only to the site and the API, and is never indexed", () => {
    const csp = h("Content-Security-Policy")!;
    expect(csp).toMatch(/script-src 'self'(;|$)/);
    expect(csp).toContain("connect-src 'self' https://api.exemplo.pt;");
    expect(h("X-Robots-Tag")).toBe("noindex, nofollow");
    expect(h("Referrer-Policy")).toBe("no-referrer");
  });
});
