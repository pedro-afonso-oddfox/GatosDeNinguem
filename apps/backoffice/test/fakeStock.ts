import { vi } from "vitest";
import { applyStockMove, starterStock, type StockItem, type StockMove } from "@gn/domain";
import type { StockApi } from "../src/lib/stockApi";

/** In-memory stock: areia running low, ração fine, one article never counted. */
export function fakeStock(now: Date): StockApi {
  const at = now.toISOString();
  let n = 0;
  const id = () => `st-${++n}`;
  let items: StockItem[] = [
    { id: "areia", name: "Areia aglomerante", category: "areia", unit: "sacos", quantity: 2, minimum: 6, askDonations: true, updatedAt: at, updatedBy: { name: "Rui" }, countedAt: at },
    { id: "racao", name: "Ração seca adulto", category: "comida", unit: "kg", quantity: 40, minimum: 20, askDonations: true, updatedAt: at, updatedBy: { name: "Rui" }, countedAt: at },
    { id: "mantas", name: "Mantas e camas", category: "camas", unit: "unidades", quantity: 0, minimum: 10, askDonations: true, updatedAt: at, updatedBy: { name: "Rui" } },
  ];
  const moves: StockMove[] = [];
  return {
    stockItems: async () => structuredClone(items),
    stockMoves: async () => structuredClone(moves),
    createStockItem: vi.fn(async (input, by) => { const item = { ...input, id: id(), updatedAt: at, updatedBy: by ?? { name: "Equipa" }, countedAt: at }; items = [...items, item]; return item; }),
    updateStockItem: vi.fn(async (sid, changes) => { items = items.map((i) => (i.id === sid ? { ...i, ...changes } : i)); return items.find((i) => i.id === sid)!; }),
    moveStock: vi.fn(async (sid, input, by) => {
      const cur = items.find((i) => i.id === sid)!;
      const after = applyStockMove(cur.quantity, input);
      moves.unshift({ ...input, id: id(), itemId: sid, itemName: cur.name, before: cur.quantity, after, at, by: by ?? { name: "Equipa" } });
      items = items.map((i) => (i.id === sid ? { ...i, quantity: after, countedAt: at } : i));
      return items.find((i) => i.id === sid)!;
    }),
    addStarterStock: vi.fn(async () => { items = [...items, ...starterStock.map((s) => ({ ...s, id: id(), updatedAt: at, updatedBy: { name: "Equipa" } }))]; return { added: starterStock.length }; }),
    deleteStockItem: vi.fn(async (sid) => { items = items.filter((i) => i.id !== sid); }),
  };
}
