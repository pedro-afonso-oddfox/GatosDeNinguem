import type { Author, StockItem, StockItemInput, StockMove, StockMoveInput } from "@gn/domain";

/** The gatil's stock: food, litter, cleaning products, beds, cages... */
export interface StockApi {
  stockItems(): Promise<StockItem[]>;
  stockMoves(itemId?: string): Promise<StockMove[]>;
  createStockItem(input: StockItemInput, by?: Author): Promise<StockItem>;
  updateStockItem(id: string, changes: Partial<StockItemInput>, by?: Author): Promise<StockItem>;
  moveStock(id: string, input: StockMoveInput, by?: Author): Promise<StockItem>;
  addStarterStock(by?: Author): Promise<{ added: number }>;
  deleteStockItem(id: string): Promise<void>;
}

type Call = <T>(method: string, path: string, body?: unknown) => Promise<T>;

export const stockHttp = (call: Call): StockApi => ({
  stockItems: () => call("GET", "/stock"),
  stockMoves: (itemId) => call("GET", `/stock/movimentos${itemId ? `?artigo=${encodeURIComponent(itemId)}` : ""}`),
  createStockItem: (input, by) => call("POST", "/stock", { ...input, by }),
  updateStockItem: (id, changes, by) => call("PATCH", `/stock/${id}`, { ...changes, by }),
  moveStock: (id, input, by) => call("POST", `/stock/${id}/movimentos`, { ...input, by }),
  addStarterStock: (by) => call("POST", "/stock/lista-habitual", { by }),
  deleteStockItem: (id) => call("DELETE", `/stock/${id}`),
});
