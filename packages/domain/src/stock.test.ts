import { describe, expect, it } from "vitest";
import { applyStockMove, quantityLabel, stockLevel, stockNeeds, stockNeedsText, type StockItem } from "./stock";

const item = (over: Partial<StockItem>): StockItem => ({
  id: "i", name: "Areia aglomerante", category: "areia", unit: "sacos", quantity: 10, minimum: 6, askDonations: true,
  updatedAt: "2026-12-20T10:00:00.000Z", updatedBy: { name: "Ana" }, countedAt: "2026-12-20T10:00:00.000Z", ...over,
});

describe("gatil stock", () => {
  it("adds, takes and counts, never below zero", () => {
    expect(applyStockMove(10, { reason: "usado", amount: 3 })).toBe(7);
    expect(applyStockMove(10, { reason: "doado", amount: 5 })).toBe(15);
    expect(applyStockMove(2, { reason: "usado", amount: 5 })).toBe(0);
    expect(applyStockMove(10, { reason: "contagem", amount: 4 })).toBe(4);
    expect(applyStockMove(1.5, { reason: "usado", amount: 0.3 })).toBe(1.2);
  });

  it("knows what is running out", () => {
    expect(stockLevel(item({ quantity: 7 }))).toBe("ok");
    expect(stockLevel(item({ quantity: 6 }))).toBe("pouco");
    expect(stockLevel(item({ quantity: 0 }))).toBe("acabou");
  });

  it("asks the public only for what may be donated, what ran out first", () => {
    const needs = stockNeeds([
      item({ id: "a", quantity: 4 }),
      item({ id: "b", name: "Lixívia", category: "limpeza", unit: "litros", quantity: 0, minimum: 5 }),
      item({ id: "c", name: "Antibiótico", category: "medicacao", quantity: 0, minimum: 2, askDonations: false }),
      item({ id: "d", quantity: 20 }),
      item({ id: "e", quantity: 0, countedAt: undefined }), // from the starting list, never counted
    ], { publicOnly: true });
    expect(needs.map((n) => n.id)).toEqual(["b", "a"]);
    expect(needs[1]).toMatchObject({ missing: 8, level: "pouco" });
    expect(stockNeedsText(needs)).toBe("🧴 Lixívia: acabou\n🪣 Areia aglomerante");
  });

  it("writes quantities in plain words", () => {
    expect(quantityLabel(1, "sacos")).toBe("1 saco");
    expect(quantityLabel(2.5, "kg")).toBe("2,5 kg");
  });
});
