import { z } from "zod";
import { authorSchema } from "./cuidados";

/**
 * Stock of everything the gatil uses: food, medication, litter, cleaning products, beds, cages...
 * Each article has a minimum; below it, the article goes on the "Precisamos de" list on the site and social networks.
 */
export const stockCategorySchema = z.enum(["comida", "medicacao", "areia", "limpeza", "camas", "arranhadores", "jaulas", "outros"]);
export type StockCategory = z.infer<typeof stockCategorySchema>;
export const stockCategoryLabel: Record<StockCategory, string> = {
  comida: "Comida",
  medicacao: "Medicação e veterinário",
  areia: "Areia",
  limpeza: "Limpeza",
  camas: "Camas e mantas",
  arranhadores: "Arranhadores e brinquedos",
  jaulas: "Jaulas e transportadoras",
  outros: "Outros",
};
export const stockCategoryIcon: Record<StockCategory, string> = {
  comida: "🥫", medicacao: "💊", areia: "🪣", limpeza: "🧴", camas: "🛏️", arranhadores: "🧶", jaulas: "🧳", outros: "📦",
};

export const stockUnitSchema = z.enum(["kg", "sacos", "latas", "saquetas", "embalagens", "unidades", "litros", "caixas"]);
export type StockUnit = z.infer<typeof stockUnitSchema>;

export const stockItemInputSchema = z.object({
  name: z.string().trim().min(2, "Escreva o nome do artigo").max(80),
  category: stockCategorySchema,
  unit: stockUnitSchema,
  quantity: z.number({ invalid_type_error: "Escreva um número" }).min(0, "Não pode ser negativo").max(100_000),
  /** At or below this, the gatil asks for donations. */
  minimum: z.number({ invalid_type_error: "Escreva um número" }).min(0).max(100_000),
  /** Some things are never asked to the public (e.g. prescription medication). */
  askDonations: z.boolean().default(true),
  /** e.g. "Ração húmida para gatinhos, marca indiferente". Shown in the donation request. */
  notes: z.string().trim().max(200).optional(),
});
export type StockItemInput = z.infer<typeof stockItemInputSchema>;

export const stockItemSchema = stockItemInputSchema.extend({
  id: z.string(),
  updatedAt: z.string().datetime(),
  updatedBy: authorSchema,
  /** When someone last said how much there is. Articles from the starting list have none until counted, and ask for nothing. */
  countedAt: z.string().datetime().optional(),
});
export type StockItem = z.infer<typeof stockItemSchema>;

/** Every change of quantity, so the team knows who used or brought what. */
export const stockMoveReasonSchema = z.enum(["usado", "chegou", "doado", "contagem"]);
export type StockMoveReason = z.infer<typeof stockMoveReasonSchema>;
export const stockMoveReasonLabel: Record<StockMoveReason, string> = { usado: "Gastou-se", chegou: "Chegou (comprado)", doado: "Chegou (doação)", contagem: "Contagem" };

export const stockMoveInputSchema = z.object({
  reason: stockMoveReasonSchema,
  /** For "contagem", the new total; otherwise how much came in or went out (always positive). */
  amount: z.number({ invalid_type_error: "Escreva um número" }).min(0).max(100_000),
  note: z.string().trim().max(200).optional(),
});
export type StockMoveInput = z.infer<typeof stockMoveInputSchema>;

export const stockMoveSchema = stockMoveInputSchema.extend({
  id: z.string(),
  itemId: z.string(),
  itemName: z.string(),
  before: z.number(),
  after: z.number(),
  at: z.string().datetime(),
  by: authorSchema,
});
export type StockMove = z.infer<typeof stockMoveSchema>;

/** The new quantity after a change. Never below zero. */
export function applyStockMove(quantity: number, move: Pick<StockMoveInput, "reason" | "amount">): number {
  if (move.reason === "contagem") return Math.max(0, move.amount);
  const next = move.reason === "usado" ? quantity - move.amount : quantity + move.amount;
  return Math.max(0, Math.round(next * 100) / 100);
}

export type StockLevel = "acabou" | "pouco" | "ok";
export function stockLevel(item: Pick<StockItem, "quantity" | "minimum">): StockLevel {
  if (item.quantity <= 0) return "acabou";
  return item.quantity <= item.minimum ? "pouco" : "ok";
}
export const stockLevelLabel: Record<StockLevel, string> = { acabou: "Acabou", pouco: "Está a acabar", ok: "Chega" };

const unitLabel = (n: number, unit: StockUnit) => (n === 1 && unit !== "kg" && unit !== "litros" ? ({ sacos: "saco", latas: "lata", saquetas: "saqueta", embalagens: "embalagem", unidades: "unidade", caixas: "caixa" } as Record<string, string>)[unit] ?? unit : unit);
export const quantityLabel = (n: number, unit: StockUnit) => `${String(n).replace(".", ",")} ${unitLabel(n, unit)}`;

/** What the gatil needs to get back above each minimum (to double the minimum, so the request is not made again next week). */
export type StockNeed = { id: string; name: string; category: StockCategory; unit: StockUnit; missing: number; level: Exclude<StockLevel, "ok">; notes?: string };
export function stockNeeds(items: StockItem[], opts: { publicOnly?: boolean } = {}): StockNeed[] {
  const order: Record<StockLevel, number> = { acabou: 0, pouco: 1, ok: 2 };
  return items
    .filter((i) => i.countedAt && stockLevel(i) !== "ok" && (!opts.publicOnly || i.askDonations))
    .map((i) => ({ id: i.id, name: i.name, category: i.category, unit: i.unit, notes: i.notes, level: stockLevel(i) as StockNeed["level"], missing: Math.max(1, Math.ceil(Math.max(i.minimum * 2, 1) - i.quantity)) }))
    .sort((a, b) => order[a.level] - order[b.level] || a.name.localeCompare(b.name, "pt"));
}

/** The text of the "Precisamos de" request on the site and social networks. */
export function stockNeedsText(needs: StockNeed[]): string {
  return needs.map((n) => `${stockCategoryIcon[n.category]} ${n.name}${n.notes ? ` (${n.notes})` : ""}${n.level === "acabou" ? ": acabou" : ""}`).join("\n");
}

/** A starting list for a new gatil; the team adjusts quantities and minimums. */
export const starterStock: StockItemInput[] = [
  { name: "Ração seca adulto", category: "comida", unit: "kg", quantity: 0, minimum: 20, askDonations: true },
  { name: "Ração seca gatinhos", category: "comida", unit: "kg", quantity: 0, minimum: 5, askDonations: true },
  { name: "Comida húmida (latas/saquetas)", category: "comida", unit: "unidades", quantity: 0, minimum: 60, askDonations: true },
  { name: "Areia aglomerante", category: "areia", unit: "sacos", quantity: 0, minimum: 6, askDonations: true },
  { name: "Lixívia", category: "limpeza", unit: "litros", quantity: 0, minimum: 5, askDonations: true },
  { name: "Detergente para o chão", category: "limpeza", unit: "litros", quantity: 0, minimum: 3, askDonations: true },
  { name: "Sacos do lixo", category: "limpeza", unit: "embalagens", quantity: 0, minimum: 4, askDonations: true },
  { name: "Resguardos / tapetes absorventes", category: "limpeza", unit: "embalagens", quantity: 0, minimum: 2, askDonations: true },
  { name: "Mantas e camas", category: "camas", unit: "unidades", quantity: 0, minimum: 10, askDonations: true },
  { name: "Arranhadores", category: "arranhadores", unit: "unidades", quantity: 0, minimum: 2, askDonations: true },
  { name: "Desparasitante interno", category: "medicacao", unit: "caixas", quantity: 0, minimum: 2, askDonations: false },
  { name: "Transportadoras", category: "jaulas", unit: "unidades", quantity: 0, minimum: 3, askDonations: true },
];
