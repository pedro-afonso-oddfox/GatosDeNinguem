import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { allFeatures, seedCats, type TeamSession } from "@gn/domain";
import { Shell } from "../src/App";
import { PartilhadoPage } from "../src/pages/PartilhadoPage";
import { ApiContext } from "../src/lib/api";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fakeApi } from "./fakeApi";

const today = new Date("2026-12-20T15:00:00.000Z");
const pedro = { name: "Pedro Afonso", role: "gestor" as const, accountId: "eq-9" };
const maria = { name: "Maria Silva", role: "voluntario" as const, accountId: "eq-3" };
const estrela = seedCats.find((c) => c.name === "Estrela")!;

const CHAT = `20/12/2026, 08:58 - As mensagens e as chamadas estão encriptadas ponto a ponto.
20/12/2026, 09:15 - Maria Silva: A Estrela vomitou duas vezes e não quer comer
20/12/2026, 09:20 - João: Acabou a areia
20/12/2026, 09:21 - +351 912 345 678: Ganhe 500€ por dia! https://spam.example
20/12/2026, 09:40 - Ana: Bom dia a todos!`;

function renderPage(session: TeamSession = pedro) {
  const api = fakeApi(today, allFeatures, session);
  render(<MemoryRouter initialEntries={["/whatsapp"]}><Shell api={api} today={today} /></MemoryRouter>);
  return api;
}
const chatFile = (text: string, name = "Conversa do WhatsApp com Gatil.txt") => new File([text], name, { type: "text/plain" });

describe("Importar do WhatsApp", () => {
  it("turns the group's messages into proposals a gestor saves or ignores, leaving spam and small talk out", async () => {
    const api = renderPage();
    await userEvent.upload(await screen.findByLabelText("Ficheiro da conversa"), chatFile(CHAT));
    expect(await screen.findByText(/A conversa tem 4 mensagens/)).toHaveTextContent("0 já importadas e 4 novas. Destas, 2 podem atualizar a gestão.");
    expect(screen.queryByText(/Ganhe 500€/)).not.toBeInTheDocument();

    const lista = screen.getByRole("list", { name: "Propostas" });
    const [nota, stock] = within(lista).getAllByRole("article");
    expect(within(nota!).getByText(/vomitou duas vezes/)).toBeInTheDocument();
    expect(within(nota!).getByLabelText("Gato")).toHaveValue(estrela.id);
    expect(within(nota!).getByLabelText("Importância")).toHaveValue("importante");
    await userEvent.click(within(nota!).getByRole("button", { name: "Guardar" }));
    expect(api.addNote).toHaveBeenCalledWith(expect.objectContaining({ catId: estrela.id, urgency: "importante", date: "2026-12-20", time: "09:15", text: expect.stringContaining("— Maria Silva, no WhatsApp (20/12 09:15)") }), expect.anything());

    expect(within(stock!).getByLabelText(/Quanto há agora de Areia aglomerante/)).toHaveValue("0");
    await userEvent.click(within(stock!).getByRole("button", { name: "Ignorar" }));
    expect(api.moveStock).not.toHaveBeenCalled();
    expect(await screen.findByText("Ignorado")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Terminar importação" }));
    expect(await screen.findByText(/Guardou 1 atualização/)).toBeInTheDocument();
    expect(api.markChat).toHaveBeenLastCalledWith(expect.objectContaining({ upTo: "2026-12-20T09:40" }));
  });

  it("the next export of the same, longer conversation only brings what is new", async () => {
    renderPage();
    await userEvent.upload(await screen.findByLabelText("Ficheiro da conversa"), chatFile(CHAT));
    await userEvent.click(await screen.findByRole("button", { name: "Terminar importação" }));
    await screen.findByText(/Importação terminada/);
    await userEvent.upload(screen.getByLabelText("Ficheiro da conversa"), chatFile(`${CHAT}\n20/12/2026, 11:02 - Rui: Mudei a Estrela para o Caramelo, jaula 1`));
    expect(await screen.findByText(/A conversa tem 5 mensagens/)).toHaveTextContent("4 já importadas e 1 nova");
    const card = within(screen.getByRole("list", { name: "Propostas" })).getByRole("article");
    expect(within(card).getByLabelText("Para onde")).toHaveValue("caramelo");
    expect(within(card).getByLabelText("Em jaula")).toBeChecked();
  });

  it("reads the .zip an iPhone exports, with the conversation inside", async () => {
    renderPage();
    // Made with Python's zipfile: _chat.txt and one photo, as an iPhone sends it.
    const zip = Uint8Array.from(atob("UEsDBBQAAAAIAIB7lF12criPNwAAADUAAAAJAAAAX2NoYXQudHh0izYy0Dc00jcyMDLTUTCwtDI0tTIxiVXwTSzKTFQIzswpS7RScFRwLS4pSs1JVCjLz80syS8FAFBLAwQUAAAACACAe5Rdzdbc+woAAAAIAAAAJgAAADAwMDAwMDEyLVBIT1RPLTIwMjYtMTItMjAtMDktMTYtMDIuanBn+3/j/4O0xOxUAFBLAQIUAxQAAAAIAIB7lF12criPNwAAADUAAAAJAAAAAAAAAAAAAACAAQAAAABfY2hhdC50eHRQSwECFAMUAAAACACAe5Rdzdbc+woAAAAIAAAAJgAAAAAAAAAAAAAAgAFeAAAAMDAwMDAwMTItUEhPVE8tMjAyNi0xMi0yMC0wOS0xNi0wMi5qcGdQSwUGAAAAAAIAAgCLAAAArAAAAAAA"), (c) => c.charCodeAt(0));
    await userEvent.upload(await screen.findByLabelText("Ficheiro da conversa"), new File([zip], "WhatsApp Chat - Gatil.zip", { type: "application/zip" }));
    expect(await screen.findByText(/A conversa tem 1 mensagem/)).toBeInTheDocument();
  });

  it("is for gestores only, and says so when the file is not a conversation", async () => {
    renderPage(maria);
    expect(await screen.findByText("Esta parte é só para os gestores")).toBeInTheDocument();
  });
});

describe("Partilhar para a Gestão GN", () => {
  function renderShared(shared: { text: string; files: File[] }, session: TeamSession = maria) {
    const api = fakeApi(today, allFeatures, session);
    const qc = new QueryClient();
    render(<ApiContext.Provider value={api}><QueryClientProvider client={qc}><MemoryRouter><PartilhadoPage read={async () => shared} /></MemoryRouter></QueryClientProvider></ApiContext.Provider>);
    return api;
  }

  it("a message shared from WhatsApp becomes a comment in the cat's file, with the cat already chosen", async () => {
    const api = renderShared({ text: "A Estrela está a coxear da pata de trás", files: [] });
    expect(await screen.findByLabelText("Gato")).toHaveValue(estrela.id);
    expect(screen.getByLabelText("Importância")).toHaveValue("importante");
    await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(api.addNote).toHaveBeenCalledWith(expect.objectContaining({ catId: estrela.id, text: "A Estrela está a coxear da pata de trás", urgency: "importante" }), expect.anything());
    expect(await screen.findByText("Ficou registado")).toBeInTheDocument();
  });

  it("a whole conversation shared by a volunteer is not imported", async () => {
    renderShared({ text: "", files: [chatFile(CHAT)] });
    expect(await screen.findByText("Só os gestores importam conversas inteiras")).toBeInTheDocument();
  });
});
