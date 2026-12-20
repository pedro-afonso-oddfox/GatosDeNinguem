import { describe, expect, it } from "vitest";
import { addDrafts, closeDraft, draftsFromPosts, guessCatFromCaption, looksLikeCatPost, storyFromCaption, type InstagramInbox } from "./instagram";

const mia = `Olá, sou a Mia! 🐾
Tenho 2 anos e procuro uma família para sempre. Sou muito meiga e brincalhona, dou-me bem com outros gatos.
Já estou esterilizada, vacinada e tenho chip.

Interessados enviem mensagem privada.
#adocao #gatosdeninguem #vianadocastelo`;

describe("reading a cat from an Instagram caption", () => {
  it("finds the name, sex, age, health and character", () => {
    const g = guessCatFromCaption(mia.replace("dou-me bem com", "dá-se bem com"));
    expect(g).toMatchObject({
      name: "Mia", sex: "femea", ageYears: 2, status: "para-adocao", energy: "ativo",
      sterilized: true, vaccinated: true, microchipped: true, goodWithCats: true,
      traits: ["meigo", "brincalhão"],
    });
    expect(g.summary).toBe("Olá, sou a Mia! 🐾 Tenho 2 anos e procuro uma família para sempre.");
    expect(g.story).not.toContain("#adocao");
    expect(g.story).toContain("Interessados enviem mensagem privada.");
  });

  it("reads a name on the first line, months as a kitten and a missing vaccine", () => {
    const g = guessCatFromCaption("TOBIAS 🐈\nEste menino de 5 meses procura um lar. Ainda não está vacinado. É calmo e gosta de colo.");
    expect(g).toMatchObject({ name: "Tobias", sex: "macho", ageYears: 0, vaccinated: false, energy: "calmo", status: "para-adocao" });
    expect(g.traits).toEqual(["calmo", "gosta de colo"]);
    expect(g.sterilized).toBeUndefined();
  });

  it("recognises happy endings and reserved cats", () => {
    expect(guessCatFromCaption("O Bolinhas foi adotado! Final feliz 💛").status).toBe("adotado");
    expect(guessCatFromCaption("A Luna está reservada, obrigado a todos.").status).toBe("reservado");
  });

  it("leaves out what the caption does not say", () => {
    const g = guessCatFromCaption("Obrigado a todos os que vieram à feira de sábado!");
    expect(g.name).toBeUndefined();
    expect(g.status).toBeUndefined();
    expect(g.ageYears).toBeUndefined();
    expect(looksLikeCatPost("Obrigado a todos os que vieram à feira de sábado!")).toBe(false);
  });

  it("does not take a sentence start for a name", () => {
    expect(guessCatFromCaption("Gatos de Ninguém precisa de ração. Ajudem!").name).toBeUndefined();
  });

  it("keeps the story's own lines and drops hashtag lines", () => {
    expect(storyFromCaption("Linha um #gato\n\n\n#a #b\nLinha dois")).toBe("Linha um\n\nLinha dois");
  });
});

describe("Instagram drafts", () => {
  const photo = { url: "https://api.gatosdeninguem.pt/uploads/x.jpg", alt: "Mia, foto 1" };
  const post = (id: string, caption: string, postedAt = "2026-12-19T10:00:00+0000") => ({ id, caption, postedAt, permalink: `https://www.instagram.com/p/${id}/`, photos: [photo] });

  it("drafts only posts never seen, flags lookalikes and names already in Gatos", () => {
    const inbox: InstagramInbox = { drafts: [], done: ["antigo"] };
    const drafts = draftsFromPosts([post("antigo", mia), post("p1", mia), post("p2", "Feira no sábado!"), { ...post("p3", mia), photos: [] }], inbox, [{ id: "cat-mia", name: "Mia" }]);
    expect(drafts.map((d) => d.id)).toEqual(["p1", "p2"]);
    expect(drafts[0]).toMatchObject({ looksLikeCat: true, sameNameCatId: "cat-mia", guess: { name: "Mia" } });
    expect(drafts[1]!.looksLikeCat).toBe(false);
  });

  it("keeps the newest first and never brings back a closed post", () => {
    const now = new Date("2026-12-20T16:00:00Z");
    let inbox = addDrafts({ drafts: [], done: [], lastError: "falhou" }, draftsFromPosts([post("a", mia, "2026-12-01T10:00:00+0000")], { drafts: [], done: [] }, []), now);
    inbox = addDrafts(inbox, draftsFromPosts([post("a", mia), post("b", mia, "2026-12-10T10:00:00+0000")], inbox, []), now);
    expect(inbox.drafts.map((d) => d.id)).toEqual(["b", "a"]);
    expect(inbox.lastError).toBeUndefined();
    expect(inbox.lastCheckedAt).toBe(now.toISOString());

    inbox = closeDraft(inbox, "b");
    expect(inbox.drafts.map((d) => d.id)).toEqual(["a"]);
    expect(draftsFromPosts([post("b", mia)], inbox, [])).toEqual([]);
  });
});
