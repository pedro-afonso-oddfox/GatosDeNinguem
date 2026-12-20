import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, Query, Req, UseGuards } from "@nestjs/common";
import { authorSchema, stockItemInputSchema, stockMoveInputSchema, type Author } from "@gn/domain";
import { z } from "zod";
import { AdminGuard, teamOf, Voluntarios } from "../common/admin.guard";
import { API_OPTIONS, type ApiOptions } from "../common/options";
import { parseBody } from "../common/validation";
import { PromotionService } from "../promocao/promotion.service";
import { StockService } from "./stock.service";

const withBy = z.object({ by: authorSchema.optional() });
/** The person signed in; with the emergency key, the name typed in the app. */
const author = (req: unknown, by?: Author): Author => {
  const t = teamOf(req);
  return t?.accountId ? { name: t.name, accountId: t.accountId } : by ?? { name: t?.name ?? "Equipa" };
};

/** Gatil stock. The whole team uses it; the public only sees what is missing. */
@Controller("stock")
export class StockController {
  private readonly stock: StockService;
  constructor(@Inject(API_OPTIONS) private readonly options: ApiOptions, @Inject(PromotionService) promotions: PromotionService) {
    this.stock = new StockService(options, promotions);
  }

  /** Public: the "O que nos falta agora" list on the site (only what may be donated). */
  @Get("precisamos")
  needs() {
    return this.stock.publicNeeds();
  }

  @Get()
  @UseGuards(AdminGuard)
  @Voluntarios()
  list() {
    return this.options.repository.listStockItems();
  }

  @Get("movimentos")
  @UseGuards(AdminGuard)
  @Voluntarios()
  moves(@Query("artigo") itemId?: string) {
    return this.options.repository.listStockMoves({ itemId, limit: 100 });
  }

  @Post()
  @HttpCode(201)
  @UseGuards(AdminGuard)
  @Voluntarios()
  create(@Body() body: unknown, @Req() req: unknown) {
    const { by, ...input } = parseBody(withBy.and(stockItemInputSchema), body);
    return this.stock.create(input, author(req, by));
  }

  @Post("lista-habitual")
  @HttpCode(201)
  @UseGuards(AdminGuard)
  @Voluntarios()
  starter(@Body() body: unknown, @Req() req: unknown) {
    const { by } = parseBody(withBy, body ?? {});
    return this.stock.addStarterList(author(req, by));
  }

  @Patch(":id")
  @UseGuards(AdminGuard)
  @Voluntarios()
  update(@Param("id") id: string, @Body() body: unknown, @Req() req: unknown) {
    const { by, ...changes } = parseBody(withBy.and(stockItemInputSchema.partial()), body);
    return this.stock.update(id, changes, author(req, by));
  }

  @Post(":id/movimentos")
  @HttpCode(201)
  @UseGuards(AdminGuard)
  @Voluntarios()
  move(@Param("id") id: string, @Body() body: unknown, @Req() req: unknown) {
    const { by, ...input } = parseBody(withBy.and(stockMoveInputSchema), body);
    return this.stock.move(id, input, author(req, by));
  }

  /** Only gestores remove articles: volunteers set them to zero. */
  @Delete(":id")
  @HttpCode(204)
  @UseGuards(AdminGuard)
  async remove(@Param("id") id: string) {
    await this.stock.remove(id);
  }
}
