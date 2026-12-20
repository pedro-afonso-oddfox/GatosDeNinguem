import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import axe from "axe-core";
import { Shell } from "../src/App";
import { fakeApi } from "./fakeApi";

const today = new Date("2026-11-02T09:00:00.000Z"); // a Monday, so the week view is 2–8 Nov

function renderAt(path: string, api = fakeApi(today)) {
  const utils = render(
    <MemoryRouter initialEntries={[path]}>
      <Shell api={api} today={today} />
    </MemoryRouter>,
  );
  return { ...utils, api };
}

async function axeViolations(container: Element) {
  // jsdom cannot run axe inside frames (the email preview); the frame itself is still checked for a title.
  const r = await axe.run(container, { iframes: false, rules: { "color-contrast": { enabled: false }, region: { enabled: false } } });
  return r.violations.map((v) => v.id);
}

describe("Hoje", () => {
  it("summarises what needs attention", async () => {
    const { container } = renderAt("/");
    expect(await screen.findByText("Maria Silva")).toBeInTheDocument();
    expect(await screen.findByText(/Levar a Pimenta à revisão/)).toBeInTheDocument();
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe("SEO", () => {
  it("lists pages with problems and opens the editor with a live Google preview", async () => {
    const user = userEvent.setup();
    const { api } = renderAt("/seo");
    expect(await screen.findByText(/erros e .* avisos/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Editar Adotar um gato" }));

    const title = screen.getByLabelText("Título no Google");
    await user.clear(title);
    await user.type(title, "Adotar gatos em Viana do Castelo");
    const preview = screen.getByRole("figure", { name: "Pré-visualização no Google" });
    expect(within(preview).getByText("Adotar gatos em Viana do Castelo")).toBeInTheDocument();
    expect(screen.getByText("32 de 60 caracteres")).toBeInTheDocument();

    await user.click(screen.getByLabelText(/Esconder esta página do Google/));
    await user.click(screen.getByRole("button", { name: "Guardar" }));
    await screen.findByText("Guardado");
    expect(api.saveSeo).toHaveBeenCalledWith({ kind: "pagina", id: "page-adotar" }, expect.objectContaining({ title: "Adotar gatos em Viana do Castelo", noindex: true }));
  });

  it("refuses invalid JSON-LD with a clear message", async () => {
    const user = userEvent.setup();
    const { api } = renderAt("/seo");
    await user.click(await screen.findByRole("button", { name: "Editar Adotar um gato" }));
    await user.type(screen.getByLabelText(/JSON-LD/), "{{ não é json");
    await user.click(screen.getByRole("button", { name: "Guardar" }));
    expect(screen.getByText(/não é JSON válido/)).toBeInTheDocument();
    expect(api.saveSeo).not.toHaveBeenCalled();
  });

  it("adds a redirect from an old address", async () => {
    const user = userEvent.setup();
    renderAt("/seo");
    await user.click(await screen.findByRole("tab", { name: "Redirecionamentos" }));
    await user.type(screen.getByLabelText("Endereço antigo"), "/gatos/resgates");
    await user.type(screen.getByLabelText("Novo endereço"), "/finais-felizes");
    await user.click(screen.getByRole("button", { name: "Adicionar redirecionamento" }));
    expect(await screen.findByRole("cell", { name: "/gatos/resgates" })).toBeInTheDocument();
  });
});

describe("Escalas", () => {
  it("shows the month with free places, opens a day, signs up a volunteer and marks presence", async () => {
    const user = userEvent.setup();
    const { container } = renderAt("/escalas");
    const calendar = await screen.findByRole("group", { name: "Calendário dos turnos" });
    expect(within(calendar).getByText("Novembro de 2026")).toBeInTheDocument();
    await user.click(await within(calendar).findByRole("button", { name: /^quinta-feira, 5 de novembro: 1 turno, 1 vaga por preencher$/ }));
    const day = screen.getByRole("dialog", { name: "Quinta-feira, 5 de novembro" });
    const shift = within(day).getByRole("article", { name: /Levar a Pimenta à revisão/ });
    expect(within(shift).getByText("1 vaga")).toBeInTheDocument();
    await user.click(within(shift).getByRole("button", { name: "Inscrever voluntário" }));
    await user.type(within(shift).getByLabelText("Nome"), "Luís Costa");
    await user.type(within(shift).getByLabelText("Telefone"), "933333333");
    await user.click(within(shift).getByRole("button", { name: "Inscrever" }));
    const updated = await screen.findByRole("article", { name: /Levar a Pimenta à revisão/ });
    await waitFor(() => expect(within(updated).getByText("Completo")).toBeInTheDocument());
    await user.click(within(updated).getByRole("button", { name: "Marcar presença de Luís Costa" }));
    expect(await within(await screen.findByRole("article", { name: /Levar a Pimenta/ })).findByText("Esteve presente")).toBeInTheDocument();
    expect(await axeViolations(container)).toEqual([]);
  });

  it("creates a weekly cleaning series", async () => {
    const user = userEvent.setup();
    renderAt("/escalas");
    await user.click(await screen.findByRole("tab", { name: "Criar turnos" }));
    await user.click(screen.getByText("Turnos que se repetem todas as semanas"));
    await user.type(screen.getByLabelText("Nome da tarefa"), "Limpeza de quarta");
    await user.click(screen.getByLabelText("Quarta"));
    await user.click(screen.getByLabelText("Sábado"));
    await user.type(screen.getByLabelText("A partir de"), "2026-11-02");
    await user.type(screen.getByLabelText(/^Até/), "2026-11-30");
    await user.click(screen.getByRole("button", { name: "Criar série de turnos" }));
    await user.click(await screen.findByRole("button", { name: /^quarta-feira, 4 de novembro: 1 turno/ }));
    expect(within(screen.getByRole("dialog", { name: "Quarta-feira, 4 de novembro" })).getByText("Limpeza de quarta")).toBeInTheDocument();
  });

  it("creates a shift on an empty day straight from the calendar", async () => {
    const user = userEvent.setup();
    renderAt("/escalas");
    await user.click(await screen.findByRole("button", { name: /^terça-feira, 10 de novembro$/ }));
    const day = screen.getByRole("dialog", { name: "Terça-feira, 10 de novembro" });
    expect(within(day).getByText("Não há turnos neste dia.")).toBeInTheDocument();
    await user.click(within(day).getByRole("button", { name: "Criar turno neste dia" }));
    expect(screen.getByLabelText("Dia")).toHaveValue("2026-11-10");
  });

  it("flags godparents waiting for news", async () => {
    const user = userEvent.setup();
    renderAt("/escalas");
    await user.click(await screen.findByRole("tab", { name: "Padrinhos" }));
    expect(await screen.findByText(/1 padrinho espera notícias/)).toBeInTheDocument();
  });

  it("shows how each godparent pays and writes them a letter about their cat", async () => {
    const user = userEvent.setup();
    const { api } = renderAt("/escalas");
    await user.click(await screen.findByRole("tab", { name: "Padrinhos" }));
    expect(await screen.findByText("Débito ativo")).toBeInTheDocument();
    expect(screen.getByText(/20,00\s€ recebidos/)).toBeInTheDocument();
    expect(screen.getAllByText("Transferência ou MB WAY")).toHaveLength(2);
    await user.click(screen.getByLabelText("tobias (espera notícias)"));
    await user.type(screen.getByLabelText("Novidade"), "O Tobias ganhou peso e anda muito brincalhão.");
    await user.type(screen.getByLabelText("O seu nome"), "Rui Sousa");
    await user.click(screen.getByRole("button", { name: "Enviar aos padrinhos" }));
    expect(await screen.findByText(/Chegou a 2 padrinhos/)).toBeInTheDocument();
    expect(api.sendSponsorLetter).toHaveBeenCalledWith({ catSlug: "tobias", text: "O Tobias ganhou peso e anda muito brincalhão.", by: { name: "Rui Sousa" } });
  });

  it("turns down a request to sponsor and removes a godparent, after asking to be sure", async () => {
    const user = userEvent.setup();
    const sure = vi.spyOn(window, "confirm").mockReturnValue(true);
    const { api } = renderAt("/escalas");
    await user.click(await screen.findByRole("tab", { name: "Padrinhos" }));
    await user.click(await screen.findByRole("button", { name: "Recusar pedido Carla Dias" }));
    expect(sure).toHaveBeenLastCalledWith(expect.stringContaining("Recusar o pedido de Carla Dias"));
    expect(vi.mocked(api.closeSponsorship).mock.calls.at(-1)!.slice(0, 2)).toEqual(["sp-9", "recusar"]);
    expect(await screen.findByText("Pedido recusado")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText(/quer apadrinhar/)).not.toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Remover padrinho Ana Ribeiro" }));
    expect(sure).toHaveBeenLastCalledWith(expect.stringContaining("O débito mensal no banco também para."));
    expect(vi.mocked(api.closeSponsorship).mock.calls.at(-1)!.slice(0, 2)).toEqual(["sp-3", "remover"]);
    expect(await screen.findByText("Padrinho removido")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("button", { name: "Remover padrinho Ana Ribeiro" })).not.toBeInTheDocument());
    expect(screen.getByText("Pedidos recusados e padrinhos removidos (2)")).toBeInTheDocument();
    sure.mockRestore();
  });

  it("keeps a godparent when the team says no to the question", async () => {
    const user = userEvent.setup();
    const sure = vi.spyOn(window, "confirm").mockReturnValue(false);
    const { api } = renderAt("/escalas");
    await user.click(await screen.findByRole("tab", { name: "Padrinhos" }));
    await user.click(await screen.findByRole("button", { name: "Remover padrinho Marta Gomes" }));
    expect(api.closeSponsorship).not.toHaveBeenCalled();
    sure.mockRestore();
  });

  it("lists people who asked to be a foster family, and the team marks the call", async () => {
    const user = userEvent.setup();
    const { api } = renderAt("/escalas");
    await user.click(await screen.findByRole("tab", { name: "Famílias temporárias" }));
    expect(await screen.findByText("1 pessoa quer ser família temporária")).toBeInTheDocument();
    expect(screen.getByText(/gatinhos bebés, durante um ou dois meses/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Já liguei a Sofia Martins" }));
    await waitFor(async () => expect((await api.fosterApplications())[0]!.status).toBe("contactada"));
    expect(await screen.findByText("Contactada")).toBeInTheDocument();
  });
});

describe("Gatos", () => {
  it("adds a cat and derives its web address from the name", async () => {
    const user = userEvent.setup();
    renderAt("/gatos");
    await user.click(await screen.findByRole("button", { name: "Adicionar gato" }));
    await user.type(screen.getByLabelText("Nome"), "Estrela da Meadela");
    expect(screen.getByText("Endereço: /gatos/estrela-da-meadela")).toBeInTheDocument();
  });

  it("uploads a new photo, makes it the main one and removes the old one", async () => {
    const user = userEvent.setup();
    const { api, container } = renderAt("/gatos");
    await user.click(await screen.findByRole("button", { name: "Editar Carvão" }));
    const photo = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], "carvao.jpg", { type: "image/jpeg" });
    await user.upload(screen.getByLabelText("Escolher fotografias para adicionar"), photo);

    const second = await screen.findByRole("listitem", { name: "Fotografia 2" });
    expect(within(second).getByLabelText("Descrição da fotografia 2")).toHaveValue("Carvão, foto 2");
    expect(api.uploadPhoto).toHaveBeenCalledWith({ type: "image/jpeg", data: "/9j/4A==" });

    await user.click(within(second).getByRole("button", { name: /Tornar principal/ }));
    const first = screen.getByRole("listitem", { name: "Fotografia 1" });
    expect(within(first).getByText("Foto principal")).toBeInTheDocument();
    await user.click(within(screen.getByRole("listitem", { name: "Fotografia 2" })).getByRole("button", { name: /Apagar/ }));
    expect(screen.queryByRole("listitem", { name: "Fotografia 2" })).not.toBeInTheDocument();
    expect(await axeViolations(container)).toEqual([]);

    await user.click(screen.getByRole("button", { name: "Guardar gato" }));
    await screen.findByRole("button", { name: "Adicionar gato" });
    const carvao = (await api.cats()).find((c) => c.name === "Carvão")!;
    expect(carvao.photos).toEqual([{ url: "/demo/novo-1.jpg", alt: "Carvão, foto 2" }]);
  });

  it("does not save a cat without photos", async () => {
    const user = userEvent.setup();
    renderAt("/gatos");
    await user.click(await screen.findByRole("button", { name: "Editar Carvão" }));
    for (const b of screen.getAllByRole("button", { name: /Apagar/ })) await user.click(b);
    await user.click(screen.getByRole("button", { name: "Guardar gato" }));
    expect(await screen.findByText("Adicione pelo menos uma fotografia.")).toBeInTheDocument();
  });

  it("lets the team write a special temperament with «Outro»", async () => {
    const user = userEvent.setup();
    const { api, container } = renderAt("/gatos");
    await user.click(await screen.findByRole("button", { name: "Editar Carvão" }));
    expect(screen.queryByLabelText("Outro feitio")).not.toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Outro (escrever)" }));
    await user.click(screen.getByRole("button", { name: "Guardar gato" }));
    expect(await screen.findByText(/Descreva o feitio em «Outro feitio»/)).toBeInTheDocument();
    await user.type(screen.getByLabelText("Outro feitio"), "Desconfiado, só se aproxima de quem conhece");
    expect(await axeViolations(container)).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Guardar gato" }));
    await screen.findByRole("button", { name: "Adicionar gato" });
    const carvao = (await api.cats()).find((c) => c.name === "Carvão")!;
    expect(carvao).toMatchObject({ energy: "outro", energyNote: "Desconfiado, só se aproxima de quem conhece" });
  });
});

describe("Finais felizes", () => {
  it("edits an adopted cat's happy ending and only shows the family's name with their permission", async () => {
    const user = userEvent.setup();
    const { api, container } = renderAt("/gatos");
    await user.click(await screen.findByRole("button", { name: "Editar Lua" }));
    expect(screen.getByRole("heading", { name: "Final feliz" })).toBeInTheDocument();
    expect(screen.getByLabelText("Como está agora?")).toHaveValue("A Lua passa as tardes ao sol na janela da sala. Foi a melhor decisão que tomámos.");
    expect(screen.getByText(/Sem esta autorização/)).toBeInTheDocument();
    expect(await axeViolations(container)).toEqual([]);

    const text = screen.getByLabelText("Como está agora?");
    await user.clear(text);
    await user.type(text, "A Lua já manda na casa toda.");
    const name = screen.getByLabelText("Nome de quem adotou (opcional)");
    await user.clear(name);
    await user.type(name, "Família Lopes");
    await user.type(screen.getByLabelText("Terra (opcional)"), "Darque");
    await user.click(screen.getByLabelText("A família autorizou mostrar o nome e a terra no site"));
    await user.click(screen.getByRole("button", { name: "Guardar gato" }));
    await screen.findByRole("button", { name: "Adicionar gato" });
    const lua = (await api.cats()).find((c) => c.name === "Lua")!;
    expect(lua.happyEnding).toEqual({ text: "A Lua já manda na casa toda.", adopterConsent: true, adopterName: "Família Lopes", adopterTown: "Darque" });
  });

  it("lets the team choose the adoption day, also one from the past", async () => {
    const user = userEvent.setup();
    const { api } = renderAt("/gatos");
    await user.click(await screen.findByRole("button", { name: "Editar Lua" }));
    const day = screen.getByLabelText("Adotada a");
    expect(day).toHaveValue("2026-08-02");

    // The calendar does not offer days after today.
    expect(day.getAttribute("max")).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    fireEvent.change(day, { target: { value: "2019-05-03" } });
    await user.click(screen.getByRole("button", { name: "Guardar gato" }));
    expect(await screen.findByText(/antes do dia em que chegou ao gatil/)).toBeInTheDocument();

    fireEvent.change(day, { target: { value: "2025-05-03" } });
    await user.click(screen.getByRole("button", { name: "Guardar gato" }));
    await screen.findByRole("button", { name: "Adicionar gato" });
    expect((await api.cats()).find((c) => c.name === "Lua")!.adoptedAt).toBe("2025-05-03T12:00:00.000Z");
  });

  it("keeps the adoption moment when the day is not changed", async () => {
    const user = userEvent.setup();
    const { api } = renderAt("/gatos");
    await user.click(await screen.findByRole("button", { name: "Editar Bolacha" }));
    expect(screen.getByLabelText("Adotada a")).toHaveValue("2026-09-14");
    await user.click(screen.getByRole("button", { name: "Guardar gato" }));
    await screen.findByRole("button", { name: "Adicionar gato" });
    expect((await api.cats()).find((c) => c.name === "Bolacha")!.adoptedAt).toBe("2026-09-14T10:00:00.000Z");
  });

  it("opens a new cat already adopted, for a happy ending from before the new site", async () => {
    const user = userEvent.setup();
    const { container } = renderAt("/gatos");
    await user.click(await screen.findByRole("button", { name: "Adicionar final feliz" }));
    expect(screen.getByRole("heading", { name: "Novo final feliz" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Já foi adotado" })).toBeChecked();
    expect(screen.getByRole("heading", { name: "Final feliz" })).toBeInTheDocument();
    expect(await axeViolations(container)).toEqual([]);
  });

  it("only asks for a happy ending once the cat is adopted", async () => {
    const user = userEvent.setup();
    renderAt("/gatos");
    await user.click(await screen.findByRole("button", { name: "Editar Carvão" }));
    expect(screen.queryByRole("heading", { name: "Final feliz" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Já foi adotado" }));
    expect(screen.getByRole("heading", { name: "Final feliz" })).toBeInTheDocument();
  });
});

describe("Gatos do Instagram", () => {
  it("turns a post into a draft, fills the form from its text and saves it once checked", async () => {
    const user = userEvent.setup();
    const { api, container } = renderAt("/gatos");
    await user.click(await screen.findByRole("button", { name: "Procurar publicações novas" }));
    expect(await screen.findByText("Chegaram 2 publicações novas")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Do Instagram (1 por rever)" })).toBeInTheDocument();
    expect(screen.getByText(/Outras publicações que não parecem gatos/)).toBeInTheDocument();
    expect(await axeViolations(container)).toEqual([]);

    await user.click(screen.getByRole("button", { name: "Rever e criar gato Pipoca" }));
    expect(screen.getByRole("heading", { name: "Novo gato do Instagram" })).toBeInTheDocument();
    expect(screen.getByLabelText("Nome")).toHaveValue("Pipoca");
    expect(screen.getByLabelText("Idade (anos)")).toHaveValue(2);
    expect(screen.getByLabelText("Vacinado")).toBeChecked();
    expect(screen.getByLabelText("Esterilizado")).not.toBeChecked();
    expect(screen.getByRole("radio", { name: "Procura família" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Fêmea" })).toBeChecked();
    expect(screen.getByLabelText("Descrição da fotografia 1")).toHaveValue("Pipoca, foto 1");

    await user.click(screen.getByRole("button", { name: "Guardar gato" }));
    await screen.findByRole("button", { name: "Adicionar gato" });
    const pipoca = (await api.cats()).find((c) => c.name === "Pipoca")!;
    expect(pipoca).toMatchObject({ slug: "pipoca", status: "para-adocao", vaccinated: true, photos: [{ url: "/demo/ig-1.jpg", alt: "Pipoca, foto 1" }] });
    expect(api.closeInstagramDraft).toHaveBeenCalledWith("ig-1");
    expect(await screen.findByText("Não há gatos do Instagram por rever.")).toBeInTheDocument();
  });

  it("puts aside a post that is not a cat", async () => {
    const user = userEvent.setup();
    const { api } = renderAt("/gatos");
    await user.click(await screen.findByRole("button", { name: "Procurar publicações novas" }));
    await screen.findByText("Chegaram 2 publicações novas");
    await user.click(screen.getByText(/Outras publicações que não parecem gatos/));
    await user.click(screen.getByRole("button", { name: "Pôr de lado todas estas" }));
    await waitFor(() => expect(screen.queryByText(/Outras publicações que não parecem gatos/)).not.toBeInTheDocument());
    expect(api.closeOtherInstagramPosts).toHaveBeenCalled();
  });
});

describe("Fotos do gatil", () => {
  it("hides a photo, changes the speed and saves the carousel", async () => {
    const user = userEvent.setup();
    const { api, container } = renderAt("/fotos");
    expect(await screen.findByText(/6 de 6 visíveis/)).toBeInTheDocument();
    await user.click(screen.getByLabelText("Mostrar no site (fotografia 3)"));
    expect(screen.getByText(/5 de 6 visíveis/)).toBeInTheDocument();
    const seconds = screen.getByLabelText("Segundos em cada fotografia");
    await user.clear(seconds);
    await user.type(seconds, "8");
    expect(await axeViolations(container)).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Guardar fotos" }));
    expect(await screen.findByText("Guardado")).toBeInTheDocument();
    const home = (await api.pages()).find((p) => p.path === "/")!;
    expect(home.carousel).toEqual({ autoplay: true, intervalSeconds: 8 });
    expect(home.gallery.map((p) => !!p.hidden)).toEqual([false, false, true, false, false, false]);
  });
});

describe("Promoção de eventos", () => {
  it("asks for a JPG photo for Instagram, then approves the Open Day promotion", async () => {
    const user = userEvent.setup();
    const { api, container } = renderAt("/promocao");
    expect(await screen.findByText("Por ligar: Facebook")).toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: /Rever e aprovar Open Day/ }));
    expect((screen.getByLabelText(/Texto das publicações/) as HTMLTextAreaElement).value).toContain("📍 Gatil, Santa Marta de Portuzelo");
    expect(screen.getByText("Antes de aprovar")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Aprovar/ })).toBeDisabled();

    await user.upload(container.querySelector<HTMLInputElement>('input[type="file"]')!, new File(["x"], "open-day.jpg", { type: "image/jpeg" }));
    await waitFor(() => expect(screen.queryByText("Antes de aprovar")).not.toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: "Aprovar: sai domingo, 8 de novembro" }));
    await waitFor(() => expect(api.promotionAction).toHaveBeenCalledWith("promo-post-2", "aprovar"));
    expect(api.editPromotion).toHaveBeenCalledWith("promo-post-2", expect.objectContaining({ imageUrl: expect.stringMatching(/\.jpg$/), scheduledFor: "2026-11-08T10:00:00.000Z" }));
    expect(await screen.findByText("Agendada")).toBeInTheDocument();
    expect(await axeViolations(container)).toEqual([]);
  });

  it("creates a vet emergency that goes out on the social networks every few days, then marks it resolved", async () => {
    const user = userEvent.setup();
    const { api, container } = renderAt("/promocao?ver=pedidos");
    await user.click(await screen.findByRole("button", { name: "Novo pedido de ajuda" }));
    await user.type(screen.getByLabelText("Título"), "O Tobias precisa de uma cirurgia");
    await user.type(screen.getByLabelText(/O que se passa/), "Partiu um dente e tem uma infeção: a cirurgia custa 380 €.");
    await user.selectOptions(screen.getByLabelText("Gato (opcional)"), "Tobias");
    expect(screen.getByLabelText("Donativos")).toBeChecked();
    expect((screen.getByLabelText("Repetir de quantos em quantos dias") as HTMLInputElement).value).toBe("2");
    expect(await axeViolations(container)).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Criar pedido" }));
    await waitFor(() => expect(api.createPost).toHaveBeenCalled());
    const input = vi.mocked(api.createPost).mock.calls[0]![0];
    expect(input).toMatchObject({ category: "urgente", cta: { href: "/ajudar/doar" }, appeal: { kind: "emergencia-veterinaria", catId: "cat-1", everyDays: 2, asks: ["donativos", "padrinhos", "familia-temporaria"] } });
    // Starts today at the trigger's time (12:00 in Lisbon).
    expect(input.appeal!.startsAt).toMatch(/T1[12]:00:00\.000Z$/);
    expect(input.slug).toMatch(/^o-tobias-precisa-de-uma-cirurgia-\d{4}-\d{2}-\d{2}$/);

    await user.click(await screen.findByRole("button", { name: /Marcar como resolvido.*O Tobias precisa de uma cirurgia/ }));
    await waitFor(() => expect(api.updatePost).toHaveBeenCalledWith(expect.any(String), { appeal: expect.objectContaining({ resolvedAt: expect.any(String) }) }));
    expect(await screen.findByText("Resolvido")).toBeInTheDocument();
  });

  it("changes when the cat of the day goes out", async () => {
    const user = userEvent.setup();
    const { api, container } = renderAt("/promocao?ver=gatilhos");
    const hour = await screen.findByLabelText("Hora", { selector: "#gatilho-gato-do-dia-hora" });
    await user.clear(hour);
    await user.type(hour, "20:30");
    await user.click(screen.getByLabelText("Ligado", { selector: "#gatilho-a-espera-on" }));
    expect(await axeViolations(container)).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Guardar gatilhos" }));
    await waitFor(() => expect(api.saveSocialRules).toHaveBeenCalled());
    const saved = vi.mocked(api.saveSocialRules).mock.calls[0]![0];
    expect(saved["gato-do-dia"].hour).toBe("20:30");
    expect(saved["a-espera"].on).toBe(true);
    expect(await screen.findByText("Gatilhos guardados")).toBeInTheDocument();
  });

  it("asks for the day and place when a news post is an event", async () => {
    const user = userEvent.setup();
    const { api } = renderAt("/noticias");
    await user.click(await screen.findByRole("button", { name: "Escrever notícia" }));
    await user.type(screen.getByLabelText("Título"), "Magusto solidário no gatil");
    await user.click(screen.getByLabelText("Evento"));
    await user.type(screen.getByLabelText("Resumo"), "Castanhas e a Loja Solidária aberta.");
    await user.type(screen.getByLabelText(/^Texto(?! \()/), "Venha passar a tarde connosco.");
    expect(screen.getByRole("button", { name: "Publicar" })).toBeDisabled();
    await user.type(screen.getByLabelText("Dia"), "2026-11-11");
    await user.type(screen.getByLabelText("Começa às"), "15:00");
    const create = vi.spyOn(api, "createPost");
    await user.click(screen.getByRole("button", { name: "Publicar" }));
    await waitFor(() => expect(create).toHaveBeenCalledWith(expect.objectContaining({ category: "evento", event: { startsAt: "2026-11-11T15:00:00.000Z", endsAt: undefined, location: "Gatil, Santa Marta de Portuzelo" } })));
  });
});

describe("Avisos de gatos novos", () => {
  it("shows who asked, what went out, and sends again after a problem", async () => {
    const user = userEvent.setup();
    const { api, container } = renderAt("/avisos");
    expect(await screen.findByText("Os emails ainda não estão ligados")).toBeInTheDocument();
    expect(screen.getByText("2 pessoas recebem avisos")).toBeInTheDocument();
    expect(screen.getByText("marta@exemplo.pt")).toBeInTheDocument();
    expect(screen.getByText("Por confirmar")).toBeInTheDocument();
    expect(screen.getByText("Chrome ou Android")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Enviar outra vez" }));
    await waitFor(() => expect(api.resendCatAlert).toHaveBeenCalledWith("cat-1"));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Enviar outra vez" })).not.toBeInTheDocument());

    vi.spyOn(window, "confirm").mockReturnValue(true);
    await user.click(screen.getAllByRole("button", { name: "Remover" })[1]!);
    await waitFor(() => expect(api.removeAlertSubscriber).toHaveBeenCalledWith("av-2"));
    await waitFor(() => expect(screen.queryByText("joao@exemplo.pt")).not.toBeInTheDocument());
    expect(await axeViolations(container)).toEqual([]);
  });
  it("sets how often the strolling cat comes, or turns it off", async () => {
    const user = userEvent.setup();
    const { api } = renderAt("/avisos");
    const seconds = await screen.findByLabelText("Segundos até voltar");
    expect(seconds).toHaveValue(60);
    await user.clear(seconds);
    await user.type(seconds, "120");
    await user.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByText("Guardado")).toBeInTheDocument();
    expect((await api.pages()).find((p) => p.path === "/")!.strollingCat).toEqual({ on: true, everySeconds: 120 });
    await user.click(screen.getByLabelText("Mostrar o gato que passeia"));
    expect(screen.queryByLabelText("Segundos até voltar")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(async () => expect((await api.pages()).find((p) => p.path === "/")!.strollingCat).toEqual({ on: false, everySeconds: 120 }));
  });
  it("edits the automatic confirmation email for one kind of request, with a preview and an example", async () => {
    const user = userEvent.setup();
    const { api, container } = renderAt("/avisos");
    await user.click(await screen.findByRole("button", { name: /Quero apadrinhar/ }));
    const form = screen.getByLabelText("Assunto do email").closest("form")!;
    const frame = () => within(form).getByTitle("Como fica o email").getAttribute("srcdoc") ?? "";
    expect(frame()).toContain("Obrigado por querer apadrinhar Tobias");
    expect(frame()).toContain("/email/logo.png");

    const subject = within(form).getByLabelText("Assunto do email");
    await user.clear(subject);
    await user.type(subject, "Obrigado, {{nome}!");
    expect(frame()).toContain("Obrigado, Maria!");
    expect(within(form).getByRole("button", { name: "Enviar-me um exemplo" })).toBeDisabled();
    await user.click(within(form).getByRole("button", { name: "Guardar" }));
    expect(await within(form).findByText("Guardado")).toBeInTheDocument();
    expect((await api.confirmationTemplates()).templates.apadrinhar.pt.subject).toBe("Obrigado, {nome}!");

    await user.click(within(form).getByRole("button", { name: "Francês" }));
    expect(within(form).getByLabelText("Assunto do email")).toHaveValue("Merci de vouloir parrainer {gato}");
    await user.click(within(form).getByRole("button", { name: "Enviar-me um exemplo" }));
    await waitFor(() => expect(api.sendConfirmationExample).toHaveBeenCalledWith("apadrinhar", "fr"));
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe("Idiomas", () => {
  it("shows a cat's machine translation, and correcting it marks it as checked by the team", async () => {
    const user = userEvent.setup();
    const api = fakeApi(today);
    const carvao = (await api.cats()).find((c) => c.name === "Carvão")!;
    await api.updateCat(carvao.id, { translations: { en: { summary: "Machine summary", story: "Machine story", auto: true } } });
    const { container } = renderAt("/gatos", api);
    await user.click(await screen.findByRole("button", { name: "Editar Carvão" }));
    const panel = screen.getByRole("group", { name: "Noutros idiomas" });
    expect(within(panel).getByText("Tradução automática, por rever")).toBeInTheDocument();
    const summary = within(panel).getByLabelText("Resumo (inglês)");
    expect(summary).toHaveValue("Machine summary");
    await user.clear(summary);
    await user.type(summary, "Checked summary");
    expect(within(panel).getByText("Revista pela equipa")).toBeInTheDocument();
    expect(await axeViolations(container)).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Guardar gato" }));
    await screen.findByRole("button", { name: "Adicionar gato" });
    const saved = (await api.cats()).find((c) => c.name === "Carvão")!;
    expect(saved.translations?.en).toMatchObject({ summary: "Checked summary", story: "Machine story", auto: false });
  });

  it("says whether translation is on and fills in what is missing", async () => {
    const user = userEvent.setup();
    renderAt("/idiomas");
    expect(await screen.findByText("Tradução automática ligada")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Traduzir o que falta" }));
    expect(await screen.findByText("Traduzidos 3 textos.")).toBeInTheDocument();
  });
});

describe("Menu lateral", () => {
  it("groups the sections, marks the current page and opens and closes on phones", async () => {
    const user = userEvent.setup();
    const { container } = renderAt("/escalas");
    const nav = screen.getByRole("navigation", { name: "Menu da gestão" });
    for (const group of ["Dia a dia", "Gatos e site", "Divulgação", "Loja e apoios"]) {
      expect(within(nav).getByRole("list", { name: group })).toBeInTheDocument();
    }
    expect(within(within(nav).getByRole("list", { name: "Dia a dia" })).getByRole("link", { name: "Escalas" })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: "Hoje" })).not.toHaveAttribute("aria-current");

    const toggle = screen.getByRole("button", { name: "Menu" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    await user.click(toggle);
    expect(screen.getByRole("button", { name: "Fechar" })).toHaveAttribute("aria-expanded", "true");
    await user.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: "Menu" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("button", { name: "Menu" })).toHaveFocus();

    await user.click(screen.getByRole("button", { name: "Menu" }));
    await user.click(within(nav).getByRole("link", { name: "Gatos" }));
    expect(await screen.findByRole("button", { name: "Menu" })).toHaveAttribute("aria-expanded", "false");
    expect(within(nav).getByRole("link", { name: "Gatos" })).toHaveAttribute("aria-current", "page");
    expect(await axeViolations(container)).toEqual([]);
  });
});
