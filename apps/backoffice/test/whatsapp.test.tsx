import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { allFeatures, seedCats, type ChatReadRequest, type TeamSession } from "@gn/domain";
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
    expect(await screen.findByText(/A conversa tem 4 mensagens/)).toHaveTextContent("0 já importadas e 4 novas. Destas, saíram 2 propostas para a gestão.");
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

  it("can read again, from a chosen day, messages already imported (for something ignored by mistake)", async () => {
    renderPage();
    await userEvent.upload(await screen.findByLabelText("Ficheiro da conversa"), chatFile(CHAT));
    await userEvent.click(await screen.findByRole("button", { name: "Terminar importação" }));
    await screen.findByText(/Importação terminada/);
    await userEvent.upload(screen.getByLabelText("Ficheiro da conversa"), chatFile(CHAT));
    expect(await screen.findByText(/A conversa tem 4 mensagens/)).toHaveTextContent("4 já importadas e 0 novas");
    await userEvent.click(screen.getByText("Ler outra vez mensagens já importadas"));
    expect(screen.getByLabelText("A partir do dia")).toHaveValue("2026-12-20");
    await userEvent.click(screen.getByRole("button", { name: "Ler outra vez desde este dia" }));
    await waitFor(() => expect(screen.getByText(/A conversa tem 4 mensagens/)).toHaveTextContent("0 já importadas e 4 novas. Destas, saíram 2 propostas para a gestão."));
  });

  it("with AI on, sends pseudonymous messages and turns its answer into appointments, treatments, adoptions, shifts and new cats", async () => {
    const api = fakeApi(today, allFeatures, pedro);
    const simba = seedCats.find((c) => c.name !== "Estrela" && c.status !== "adotado")!;
    const AI_CHAT = `20/12/2026, 10:00 - Maria Silva: A Estrela tem consulta amanhã às 15h na Clinicão, é a vacina. Liguem-me 912 345 678
20/12/2026, 10:05 - João: O vet receitou Amoxicilina meio comprimido de 12 em 12h durante 7 dias à Estrela
20/12/2026, 10:10 - Ana: A família do ${simba.name} vem buscá-lo sábado!
20/12/2026, 10:12 - Ana: Precisamos de 3 pessoas para limpar no domingo das 10h às 12h
20/12/2026, 10:20 - Rui: Apareceu uma gatinha bebé na estrada, chamamos-lhe Bolinha`;
    const none = { cat: null, urgency: null, area: null, inCage: null, stockItem: null, count: null, date: null, time: null, endTime: null, clinic: null, reason: null, medicine: null, dose: null, times: null, days: null, withFood: null, instructions: null, adoptionStatus: null, shiftType: null, people: null, title: null, summary: null, needs: null, appealKind: null, sex: null, ageYears: null };
    api.chatAi = vi.fn(async () => ({ on: true, provider: "Claude (Anthropic)" }));
    api.readChat = vi.fn(async (request: ChatReadRequest) => {
      const k = request.messages.map((m) => m.key);
      return { items: [
        { ...none, key: k[0]!, kind: "consulta" as const, why: "Consulta da Estrela amanhã às 15h.", cat: "Estrela", date: "2026-12-21", time: "15:00", clinic: "Clinicão", reason: "Vacina" },
        { ...none, key: k[1]!, kind: "medicacao" as const, why: "Amoxicilina para a Estrela.", cat: "Estrela", medicine: "Amoxicilina", dose: "1/2 comprimido", times: ["08:00", "20:00"], days: 7 },
        { ...none, key: k[2]!, kind: "adocao" as const, why: `${simba.name} reservado.`, cat: simba.name, adoptionStatus: "reservado" as const },
        { ...none, key: k[3]!, kind: "turno" as const, why: "Limpeza no domingo.", shiftType: "limpeza" as const, title: "Limpeza do gatil", date: "2026-12-27", time: "10:00", endTime: "12:00", people: 3 },
        { ...none, key: k[4]!, kind: "gato-novo" as const, why: "Chegou a Bolinha.", cat: "Bolinha", sex: "femea" as const, summary: "Bebé encontrada na estrada" },
      ] };
    });
    render(<MemoryRouter initialEntries={["/whatsapp"]}><Shell api={api} today={today} /></MemoryRouter>);
    expect(await screen.findByText("Leitura com IA")).toBeInTheDocument();
    await userEvent.upload(await screen.findByLabelText("Ficheiro da conversa"), chatFile(AI_CHAT));
    expect(await screen.findByText(/saíram 5 propostas/)).toBeInTheDocument();

    const sent = vi.mocked(api.readChat).mock.calls[0]![0];
    expect(sent.messages.map((m) => m.author)).toEqual(["Pessoa 1", "Pessoa 2", "Pessoa 3", "Pessoa 3", "Pessoa 4"]);
    expect(JSON.stringify(sent)).not.toMatch(/Maria|912 345 678/);

    const [consulta, medicacao, adocao, turno, gato] = within(screen.getByRole("list", { name: "Propostas" })).getAllByRole("article");
    expect(within(consulta!).getByLabelText("Gato")).toHaveValue(estrela.id);
    await userEvent.click(within(consulta!).getByRole("button", { name: "Guardar" }));
    expect(api.addAppointment).toHaveBeenCalledWith(expect.objectContaining({ catId: estrela.id, startsAt: "2026-12-21T15:00:00.000Z", clinic: "Clinicão", reason: "Vacina" }), expect.anything());

    expect(within(medicacao!).getByLabelText("Horas das tomas")).toHaveValue("08:00, 20:00");
    await userEvent.click(within(medicacao!).getByRole("button", { name: "Guardar" }));
    expect(api.addMedication).toHaveBeenCalledWith(expect.objectContaining({ catId: estrela.id, name: "Amoxicilina", dose: "1/2 comprimido", times: ["08:00", "20:00"], startDate: "2026-12-20", endDate: "2026-12-26" }), expect.anything());

    await userEvent.click(within(adocao!).getByRole("button", { name: "Guardar" }));
    expect(api.updateCat).toHaveBeenCalledWith(simba.id, { status: "reservado" });

    await userEvent.click(within(turno!).getByRole("button", { name: "Guardar" }));
    expect(api.createShift).toHaveBeenCalledWith(expect.objectContaining({ type: "limpeza", title: "Limpeza do gatil", startsAt: "2026-12-27T10:00:00.000Z", endsAt: "2026-12-27T12:00:00.000Z", capacity: 3 }));

    await userEvent.click(within(gato!).getByRole("button", { name: "Abrir a ficha do gato" }));
    expect(await screen.findByRole("heading", { name: "Gato novo do WhatsApp" })).toBeInTheDocument();
    expect(screen.getByLabelText("Nome")).toHaveValue("Bolinha");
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
