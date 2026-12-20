import { describe, expect, it } from "vitest";
import { confirmationEmail, confirmationKinds, confirmationLang, confirmationLangs, defaultConfirmationTemplates, fillConfirmation, withDefaultConfirmations } from "./confirmacoes";

describe("confirmation emails", () => {
  it("has a text for every kind of request in every language", () => {
    for (const kind of confirmationKinds) for (const lang of confirmationLangs) {
      const t = defaultConfirmationTemplates[kind][lang];
      expect(t.subject.length).toBeGreaterThan(5);
      expect(t.body).toContain("{nome}");
    }
  });

  it("fills in the details and drops a missing one cleanly", () => {
    expect(fillConfirmation("Olá {nome}, obrigado por {gato}!", { nome: "Ana", gato: "Tobias" })).toBe("Olá Ana, obrigado por Tobias!");
    expect(fillConfirmation("Olá {nome} !", {})).toBe("Olá!");
    expect(fillConfirmation("Preço {x}", {})).toBe("Preço {x}");
  });

  it("is in Portuguese unless the page was in another site language", () => {
    expect(confirmationLang("fr")).toBe("fr");
    expect(confirmationLang("de")).toBe("pt");
    expect(confirmationLang(undefined)).toBe("pt");
  });

  it("keeps saved texts, fills kinds added later, and sends nothing when switched off", () => {
    const saved = { contacto: { ...defaultConfirmationTemplates.contacto, on: false } };
    const all = withDefaultConfirmations(saved);
    expect(all.adocao).toEqual(defaultConfirmationTemplates.adocao);
    expect(confirmationEmail(all, "contacto", "pt", { nome: "Ana" })).toBeUndefined();
    expect(confirmationEmail(all, "parceiro", "pt", { nome: "Rui" })?.body).toMatch(/^Olá Rui,/);
  });
});
