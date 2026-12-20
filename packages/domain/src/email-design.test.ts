import { describe, expect, it } from "vitest";
import { designedEmail } from "./email-design";

describe("designed emails", () => {
  it("shows a code, a photo, links, a button and an unsubscribe link, with a matching plain text", () => {
    const m = designedEmail("Assunto", {
      siteUrl: "https://gatos.pt", heading: "O seu código", highlight: "123456",
      body: "Veja em https://gatos.pt/conta.\n\nObrigado <3", photo: { url: "https://gatos.pt/f.jpg", alt: "Mimi" },
      button: { label: "Abrir", url: "https://gatos.pt/x" }, note: "Porque pediu.", unsubscribeUrl: "https://api.gatos.pt/sair?t=1&id=2",
    });
    expect(m.html).toContain("123456</span>");
    expect(m.html).toContain('<a href="https://gatos.pt/conta"');
    expect(m.html).toContain("Obrigado &lt;3");
    expect(m.html).toContain('<img src="https://gatos.pt/f.jpg" width="560" alt="Mimi"');
    expect(m.html).toContain('href="https://gatos.pt/x"');
    expect(m.html).toContain("sair?t=1&amp;id=2");
    expect(m.html).toContain('src="https://gatos.pt/email/logo.png"');
    expect(m.text).toContain("Abrir: https://gatos.pt/x");
    expect(m.text).toContain("Deixar de receber estes emails: https://api.gatos.pt/sair?t=1&id=2");
  });
});
