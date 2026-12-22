import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiContext } from "../src/lib/api";
import { AlertList } from "../src/pages/CuidadosPage";
import { allFeatures, type TeamSession } from "@gn/domain";
import { Shell } from "../src/App";
import { fakeApi } from "./fakeApi";

const today = new Date("2026-11-02T09:00:00.000Z");
const tiago: TeamSession = { name: "Tiago Lima", role: "voluntario", accountId: "eq-2" };
const rita: TeamSession = { name: "Rita Gomes", role: "gestor", accountId: "eq-1" };

function renderAt(path: string, session: TeamSession) {
  const api = fakeApi(today, allFeatures, session);
  render(<MemoryRouter initialEntries={[path]}><Shell api={api} today={today} /></MemoryRouter>);
  return api;
}

describe("roles in the management app", () => {
  it("volunteers see only the day to day in the menu", async () => {
    renderAt("/", tiago);
    const nav = await screen.findByRole("navigation", { name: /menu|gestão/i });
    await within(nav).findByRole("link", { name: "Cuidados" });
    for (const name of ["Hoje", "Cuidados", "Escalas", "Gatos", "Notícias", "Redes sociais", "Loja"]) expect(within(nav).getByRole("link", { name: new RegExp(`^${name}`) })).toBeInTheDocument();
    for (const name of ["Pedidos", "Patinhas", "Números", "SEO", "Pessoas com acesso"]) expect(within(nav).queryByRole("link", { name })).toBeNull();
    expect(screen.queryByText("pedidos para conhecer gatos")).toBeNull();
  });

  it("explains a gestor-only page instead of showing it", async () => {
    renderAt("/pedidos", tiago);
    expect(await screen.findByText("Esta parte é só para os gestores")).toBeInTheDocument();
  });

  it("records changes under the signed-in volunteer, without asking the name", async () => {
    renderAt("/cuidados", tiago);
    expect(await screen.findByText("Tiago Lima", { selector: "strong" })).toBeInTheDocument();
    expect(screen.queryByLabelText("O seu nome")).toBeNull();
  });

  it("volunteers plan shifts but do not see godparents or foster families", async () => {
    renderAt("/escalas", tiago);
    expect(await screen.findByRole("tab", { name: "Criar turnos" })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Padrinhos" })).toBeNull();
    expect(screen.queryByRole("tab", { name: "Famílias temporárias" })).toBeNull();
  });

  it("a gestora gives access to a new volunteer and can take it away", async () => {
    const api = renderAt("/equipa", rita);
    expect(await screen.findByText("Tiago Lima")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Nome"), "Maria Sousa");
    await userEvent.type(screen.getByLabelText(/Email ou telemóvel/), "913 111 222");
    await userEvent.click(screen.getByRole("button", { name: "Dar acesso" }));
    expect(await screen.findByText(/Maria Sousa já pode entrar com 913111222/)).toBeInTheDocument();
    expect(api.addTeamMember).toHaveBeenCalledWith({ name: "Maria Sousa", contact: "913 111 222", role: "voluntario" });
    const tiagoRow = screen.getByText("Tiago Lima").closest("li")!;
    await userEvent.click(within(tiagoRow).getByRole("button", { name: "Tirar acesso" }));
    await userEvent.click(within(tiagoRow).getByRole("button", { name: "Sim, tirar o acesso" }));
    expect(api.changeTeamRole).toHaveBeenCalledWith("eq-2", null);
    // Her own row cannot be changed.
    expect(within(screen.getByText(/\(você\)/).closest("li")!).queryByRole("button")).toBeNull();
  });
});

describe("sharing a gatil alert in the WhatsApp groups", () => {
  it("opens the phone's share sheet with the cat, where it is and who reported it", async () => {
    const share = vi.fn(async () => {});
    Object.assign(navigator, { share, canShare: () => false, clipboard: { writeText: vi.fn(async () => {}) } });
    const api = fakeApi(today, allFeatures, tiago);
    const alerts = await api.careAlerts();
    const important = alerts.find((a) => a.important)!;
    render(<MemoryRouter><QueryClientProvider client={new QueryClient()}><ApiContext.Provider value={api}><AlertList alerts={[important]} /></ApiContext.Provider></QueryClientProvider></MemoryRouter>);
    await new Promise((r) => setTimeout(r, 50)); // the gatil list (where each cat is) loads
    await userEvent.click(screen.getByRole("button", { name: "Partilhar no WhatsApp" }));
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    const { text } = (share.mock.calls[0] as unknown as [{ text: string }])[0];
    expect(text).toContain(important.message);
    expect(text).toContain(`Reportado por: ${important.by.name}`);
    expect(text).toMatch(/📍 Onde está: /);
    expect(await screen.findByText(/Partilhado/)).toBeInTheDocument();
  });
});

describe("leaving the management app", () => {
  it("offers to leave on this device or on every device", async () => {
    const onLogout = vi.fn();
    const api = fakeApi(today, allFeatures, rita);
    render(<MemoryRouter initialEntries={["/"]}><Shell api={api} today={today} onLogout={onLogout} /></MemoryRouter>);
    await userEvent.click(await screen.findByRole("button", { name: "Sair" }));
    expect(onLogout).toHaveBeenLastCalledWith();
    await userEvent.click(screen.getByRole("button", { name: "Sair em todos os aparelhos" }));
    expect(onLogout).toHaveBeenLastCalledWith(true);
  });
});
