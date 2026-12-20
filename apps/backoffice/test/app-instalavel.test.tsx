import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import { manifestForBase } from "../manifest-base";

const pub = (f: string) => resolve(__dirname, "../public", f);

describe("Back office as an installable app", () => {
  afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); sessionStorage.clear(); });

  it("has a manifest a phone can install from", () => {
    const m = JSON.parse(readFileSync(pub("manifest.webmanifest"), "utf8"));
    expect(m).toMatchObject({ id: "/", start_url: "/", scope: "/", display: "standalone", lang: "pt-PT" });
    const sizes = m.icons.map((i: { sizes: string; purpose: string }) => `${i.sizes} ${i.purpose}`);
    expect(sizes).toEqual(expect.arrayContaining(["192x192 any", "512x512 any", "512x512 maskable"]));
    for (const i of m.icons) expect(() => readFileSync(pub(i.src.slice(1)))).not.toThrow();
  });

  it("on the site's domain, the installed app opens and stays at /admin", () => {
    const m = JSON.parse(manifestForBase(readFileSync(pub("manifest.webmanifest"), "utf8"), "/admin/"));
    expect(m).toMatchObject({ id: "/admin", start_url: "/admin", scope: "/admin" });
    expect(m.icons[0].src).toBe("/admin/icon-192.png");
    expect(m.shortcuts.map((s: { url: string }) => s.url)).toEqual(["/admin/cuidados", "/admin/escalas", "/admin/pedidos"]);
    expect(m.share_target).toMatchObject({ action: "/admin/partilhado", method: "POST", enctype: "multipart/form-data" });
    expect(manifestForBase("{}", "/")).toBe("{}");
  });

  /** A tiny API: the team sign-in and empty answers for everything else. */
  function stubApi() {
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      const path = new URL(url).pathname;
      calls.push(`${init?.method ?? "GET"} ${path}`);
      const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
      if (path === "/equipa/codigo") return json({ status: "codigo-enviado", sentTo: "telemovel" });
      if (path === "/equipa/entrar") return JSON.parse(String(init?.body)).code === "123456" ? json({ token: "sessao-da-ana", session: { name: "Ana Ribeiro", role: "voluntario", accountId: "a1" } }) : json({ message: "Código errado." }, 401);
      if (path === "/equipa/eu") {
        const auth = new Headers(init?.headers).get("authorization");
        return auth === "Bearer sessao-da-ana" ? json({ name: "Ana Ribeiro", role: "voluntario", accountId: "a1" }) : auth === "Bearer chave-de-emergencia" ? json({ name: "Chave de emergência", role: "gestor", emergency: true }) : json({ message: "Entre." }, 401);
      }
      return json([]);
    }));
    return calls;
  }

  it("a volunteer enters with a code sent to their phone, with no password", async () => {
    const calls = stubApi();
    render(<App />);
    await userEvent.type(screen.getByLabelText("Email ou telemóvel"), "912 000 001");
    await userEvent.click(screen.getByRole("button", { name: "Enviar código" }));
    expect(await screen.findByText(/por SMS para o seu telemóvel/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Código"), "123456");
    await userEvent.click(screen.getByRole("button", { name: "Entrar" }));
    expect(await screen.findByRole("heading", { name: /Olá, Ana! Isto é o que precisa de atenção/ })).toBeInTheDocument();
    expect(sessionStorage.getItem("gn-admin-token")).toBe("sessao-da-ana");
    expect(localStorage.getItem("gn-admin-token")).toBeNull();
    // A volunteer's first screen asks nothing with people's personal data.
    expect(calls.some((c) => c.includes("/adoptions/interest") || c.includes("/escalas/padrinhos"))).toBe(false);
  });

  it("stays signed in on this device only when asked", async () => {
    stubApi();
    render(<App />);
    await userEvent.type(screen.getByLabelText("Email ou telemóvel"), "912 000 001");
    await userEvent.click(screen.getByRole("button", { name: "Enviar código" }));
    await userEvent.type(await screen.findByLabelText("Código"), "123456");
    await userEvent.click(screen.getByLabelText(/Manter a sessão iniciada/));
    await userEvent.click(screen.getByRole("button", { name: "Entrar" }));
    await screen.findByRole("heading", { name: /precisa de atenção/ });
    expect(localStorage.getItem("gn-admin-token")).toBe("sessao-da-ana");
  });

  it("says so when the code is wrong", async () => {
    stubApi();
    render(<App />);
    await userEvent.type(screen.getByLabelText("Email ou telemóvel"), "912 000 001");
    await userEvent.click(screen.getByRole("button", { name: "Enviar código" }));
    await userEvent.type(await screen.findByLabelText("Código"), "000000");
    await userEvent.click(screen.getByRole("button", { name: "Entrar" }));
    expect(await screen.findByText("Código errado.")).toBeInTheDocument();
  });

  it("gestores can still use the emergency key", async () => {
    stubApi();
    render(<App />);
    await userEvent.click(screen.getByRole("button", { name: /chave de emergência/ }));
    await userEvent.type(screen.getByLabelText("Chave de emergência"), "chave-de-emergencia");
    await userEvent.click(screen.getByRole("button", { name: "Entrar" }));
    expect(await screen.findByRole("heading", { name: /^Olá! Isto é o que precisa de atenção/ })).toBeInTheDocument();
  });
});
