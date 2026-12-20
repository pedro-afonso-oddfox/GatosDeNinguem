import { describe, expect, it } from "vitest";
import { alertNotification, alertShareText } from "./alerta-partilha";

const alert = {
  catName: "Estrela", kind: "nota" as const, important: true, urgent: true,
  message: "URGENTE: Sobre Estrela: “Não come desde ontem e está muito parada.”",
  by: { name: "Maria Silva" }, createdAt: "2026-12-20T09:15:00.000Z",
};
const where = { area: "carlota" as const, spot: "jaula" as const, cage: "1" };

describe("gatil alerts outside the app", () => {
  it("a notification names the cat, where it is and who reported it", () => {
    const n = alertNotification(alert, where);
    expect(n.title).toBe("🚨 Urgente: Estrela");
    expect(n.body).toContain("📍 Contentor Carlota, jaula 1");
    expect(n.body).toContain("— Maria Silva, às 09:15");
  });

  it("the WhatsApp message reads on its own", () => {
    const text = alertShareText(alert, where, "https://gestao.gatosdeninguem.pt/cuidados/cat-4");
    expect(text.split("\n")[0]).toBe("*🚨 Urgente: Estrela*");
    expect(text).toContain("Onde está: Contentor Carlota, jaula 1");
    expect(text).toContain("Reportado por: Maria Silva");
    expect(text).toContain("domingo, 20 de dezembro, 09:15");
    expect(text).toContain("Ver na app: https://gestao.gatosdeninguem.pt/cuidados/cat-4");
  });

  it("help requests for medication read as such", () => {
    expect(alertNotification({ ...alert, kind: "tarefa", urgent: undefined, message: "Precisa-se…" }).title).toBe("💊 Estrela precisa de ajuda");
  });
});
