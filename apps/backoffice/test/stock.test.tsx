import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { allFeatures } from "@gn/domain";
import { Shell } from "../src/App";
import { fakeApi } from "./fakeApi";

const today = new Date("2026-12-20T09:00:00.000Z");
const maria = { name: "Maria Silva", role: "voluntario" as const, accountId: "eq-3" };

function renderStock() {
  const api = fakeApi(today, allFeatures, maria);
  render(<MemoryRouter initialEntries={["/stock"]}><Shell api={api} today={today} /></MemoryRouter>);
  return api;
}

describe("gatil stock", () => {
  it("shows what is running out first, and what was never counted", async () => {
    renderStock();
    expect(await screen.findByRole("heading", { name: "⚠️ 1 coisa a acabar" })).toBeInTheDocument();
    const falta = screen.getByRole("region", { name: /a acabar/ });
    expect(within(falta).getByText("Areia aglomerante")).toBeInTheDocument();
    expect(screen.getByText("1 artigo por contar")).toBeInTheDocument();
  });

  it("a volunteer says a donation arrived with two taps and a number", async () => {
    const api = renderStock();
    const falta = await screen.findByRole("region", { name: /a acabar/ });
    await userEvent.click(within(falta).getByRole("button", { name: "Chegou" }));
    const dialog = await screen.findByRole("dialog", { name: "Quanto chegou de Areia aglomerante?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "5 sacos" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Mais um" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Menos um" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));
    expect(api.moveStock).toHaveBeenCalledWith("areia", { reason: "doado", amount: 5 }, { name: "Maria Silva", accountId: "eq-3" });
    expect(await screen.findByText(/Agora há 7 sacos/)).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "✅ Não falta nada" })).toBeInTheDocument();
  });

  it("volunteers do not see the button to remove articles", async () => {
    renderStock();
    const falta = await screen.findByRole("region", { name: /a acabar/ });
    await userEvent.click(within(falta).getByRole("button", { name: "Contar" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Tirar este artigo/ })).toBeNull();
  });
});
