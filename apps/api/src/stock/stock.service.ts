import { NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import {
  applyStockMove, starterStock, stockCategoryLabel, stockNeeds, stockNeedsText,
  type Author, type Post, type StockItem, type StockItemInput, type StockMoveInput,
} from "@gn/domain";
import type { ApiOptions } from "../common/options";
import type { PromotionService } from "../promocao/promotion.service";

/** The one help request that always says what the gatil lacks. Created, updated and closed by the stock itself. */
export const STOCK_APPEAL_ID = "stock-o-que-falta";
const STOCK_APPEAL_SLUG = "o-que-falta-no-gatil";

export class StockService {
  constructor(private readonly options: ApiOptions, private readonly promotions: PromotionService) {}
  private get repo() { return this.options.repository; }
  now() { return this.options.now?.() ?? new Date(); }

  async item(id: string) {
    const item = await this.repo.getStockItem(id);
    if (!item) throw new NotFoundException("Artigo não encontrado.");
    return item;
  }

  async create(input: StockItemInput, by: Author) {
    const at = this.now().toISOString();
    const item: StockItem = { ...input, id: randomUUID(), updatedAt: at, updatedBy: by, countedAt: at };
    await this.repo.saveStockItem(item);
    await this.syncAppeal();
    return item;
  }

  /** The usual list of a gatil, still to be counted: nothing is asked for until someone says how much there is. */
  async addStarterList(by: Author) {
    const have = new Set((await this.repo.listStockItems()).map((i) => i.name.toLowerCase()));
    const at = this.now().toISOString();
    let added = 0;
    for (const s of starterStock) {
      if (have.has(s.name.toLowerCase())) continue;
      await this.repo.saveStockItem({ ...s, id: randomUUID(), updatedAt: at, updatedBy: by });
      added++;
    }
    return { added };
  }

  async update(id: string, changes: Partial<StockItemInput>, by: Author) {
    const current = await this.item(id);
    const at = this.now().toISOString();
    const counted = changes.quantity !== undefined && changes.quantity !== current.quantity;
    const next: StockItem = { ...current, ...changes, updatedAt: at, updatedBy: by, countedAt: counted || changes.quantity !== undefined ? at : current.countedAt };
    await this.repo.saveStockItem(next);
    if (counted) await this.repo.addStockMove({ id: randomUUID(), itemId: id, itemName: next.name, reason: "contagem", amount: next.quantity, before: current.quantity, after: next.quantity, at, by });
    await this.syncAppeal();
    return next;
  }

  /** "Gastou-se 2 sacos", "Chegaram 10 kg de uma doação", "Contei: há 4". */
  async move(id: string, input: StockMoveInput, by: Author) {
    const current = await this.item(id);
    const at = this.now().toISOString();
    const after = applyStockMove(current.quantity, input);
    const next: StockItem = { ...current, quantity: after, updatedAt: at, updatedBy: by, countedAt: at };
    await this.repo.saveStockItem(next);
    await this.repo.addStockMove({ ...input, id: randomUUID(), itemId: id, itemName: current.name, before: current.quantity, after, at, by });
    await this.syncAppeal();
    return next;
  }

  async remove(id: string) {
    await this.repo.deleteStockItem(id);
    await this.syncAppeal();
  }

  /**
   * Keeps the "O que nos falta no gatil" help request in step with the stock: it appears (and is posted on the
   * social networks by the "Falta de recursos" trigger) when something that may be donated runs low, changes when
   * the list changes, and is marked resolved when nothing is missing.
   */
  async syncAppeal() {
    const needs = stockNeeds(await this.repo.listStockItems(), { publicOnly: true });
    const current = await this.repo.getPost(STOCK_APPEAL_ID);
    const at = this.now().toISOString();
    let next: Post | undefined;
    if (needs.length === 0) {
      if (current?.appeal && !current.appeal.resolvedAt) next = { ...current, appeal: { ...current.appeal, resolvedAt: at }, updatedAt: at };
    } else {
      const list = stockNeedsText(needs);
      const names = needs.map((n) => n.name);
      const summary = `Precisamos de: ${names.join(", ")}.`;
      const reopen = !current?.appeal || !!current.appeal.resolvedAt;
      if (reopen || current!.body.split("\n\n")[1] !== list) {
        const base = {
          id: STOCK_APPEAL_ID,
          slug: STOCK_APPEAL_SLUG,
          title: "O que nos falta no gatil",
          category: "precisamos" as const,
          summary: summary.length > 240 ? `${summary.slice(0, 237)}…` : summary,
          body: `Estas coisas estão a acabar no gatil. Qualquer ajuda conta!\n\n${list}\n\nVeja como as entregar na página Doar. Obrigado! 🐾`,
          cta: { label: "Como doar", href: "/doar" },
          seo: current?.seo ?? {},
          translations: {},
        };
        const needsText = needs.map((n) => `${n.name}`).join(", ");
        next = {
          ...(current ?? {}),
          ...base,
          publishedAt: reopen ? at : current!.publishedAt,
          appeal: {
            kind: "falta-recursos",
            asks: ["bens"],
            needs: needsText.length > 300 ? `${needsText.slice(0, 297)}…` : needsText,
            startsAt: reopen ? at : current!.appeal!.startsAt,
            everyDays: current?.appeal?.everyDays ?? 4,
          },
          updatedAt: at,
        } as Post;
      }
    }
    if (!next) return;
    await this.repo.savePost(next);
    await this.promotions.postSaved(next).catch((err) => console.error("Could not plan the stock help request", err));
    await this.options.onContentChanged({ type: "post", path: `/noticias/${next.slug}` }).catch(() => undefined);
  }

  /** What the site shows under "O que nos falta agora". */
  async publicNeeds() {
    return stockNeeds(await this.repo.listStockItems(), { publicOnly: true }).map((n) => ({ ...n, categoryLabel: stockCategoryLabel[n.category] }));
  }
}
