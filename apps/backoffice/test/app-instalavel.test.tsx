import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";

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

  it("stays signed in on this device only when asked", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("[]", { status: 200, headers: { "content-type": "application/json" } })));
    render(<App />);
    await userEvent.type(screen.getByLabelText("Código de acesso"), "segredo-da-equipa");
    await userEvent.click(screen.getByLabelText(/Manter a sessão iniciada/));
    await userEvent.click(screen.getByRole("button", { name: "Entrar" }));
    expect(await screen.findByRole("heading", { name: /precisa de atenção/ })).toBeInTheDocument();
    expect(localStorage.getItem("gn-admin-token")).toBe("segredo-da-equipa");
  });

  it("forgets the code when the tab closes, by default", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("[]", { status: 200, headers: { "content-type": "application/json" } })));
    render(<App />);
    await userEvent.type(screen.getByLabelText("Código de acesso"), "segredo-da-equipa");
    await userEvent.click(screen.getByRole("button", { name: "Entrar" }));
    await screen.findByRole("heading", { name: /precisa de atenção/ });
    expect(localStorage.getItem("gn-admin-token")).toBeNull();
    expect(sessionStorage.getItem("gn-admin-token")).toBe("segredo-da-equipa");
  });
});
