import { BadGatewayException, Body, Controller, Get, HttpCode, Inject, Post, Req, ServiceUnavailableException, UseGuards } from "@nestjs/common";
import { chatLedgerUpdateSchema, chatReadRequestSchema, mergeChatLedger, shelterAreaLabel, statusLabel } from "@gn/domain";
import { AdminGuard, teamOf } from "../common/admin.guard";
import { API_OPTIONS, type ApiOptions } from "../common/options";
import { parseBody } from "../common/validation";

/**
 * Importing the team's WhatsApp group (gestores only: the export holds people's names and numbers).
 *
 * - What was already imported, so the same growing conversation can be imported again and only new messages come up.
 *   Only fingerprints are kept, never the messages.
 * - With an AI key (ANTHROPIC_API_KEY), reading the new messages: they pass through here to the AI provider, with
 *   authors already replaced by "Pessoa 1, 2…" and phone numbers and emails hidden, and are not stored.
 */
@Controller("whatsapp")
@UseGuards(AdminGuard)
export class WhatsAppController {
  constructor(@Inject(API_OPTIONS) private readonly options: ApiOptions) {}

  @Get("importacao")
  ledger() {
    return this.options.repository.getChatLedger();
  }

  @Post("importacao")
  async update(@Body() body: unknown, @Req() req: unknown) {
    const update = parseBody(chatLedgerUpdateSchema, body);
    const repo = this.options.repository;
    const now = this.options.now ? this.options.now() : new Date();
    const merged = mergeChatLedger(await repo.getChatLedger(), update, now, teamOf(req)?.name ?? "Equipa");
    return repo.saveChatLedger(merged);
  }

  /** Whether the conversation is read by AI or by the simple word search. */
  @Get("ia")
  ai() {
    return { on: !!this.options.chatReader, provider: this.options.chatReader?.name ?? null };
  }

  /** Reads one part of the new messages with AI and returns what it proposes. Nothing is saved. */
  @Post("ler")
  @HttpCode(200)
  async read(@Body() body: unknown) {
    const reader = this.options.chatReader;
    if (!reader) throw new ServiceUnavailableException("A leitura com IA não está ligada.");
    const request = parseBody(chatReadRequestSchema, body);
    const repo = this.options.repository;
    const [cats, care, stock] = await Promise.all([repo.listCats(), repo.listCatCare(), repo.listStockItems()]);
    const where = new Map(care.map((c) => [c.catId, c.location.area]));
    const ctx = {
      cats: cats.map((c) => ({ name: c.name, status: statusLabel[c.status], area: where.has(c.id) ? shelterAreaLabel[where.get(c.id)!] : undefined })),
      stock: stock.map((s) => ({ name: s.name, unit: s.unit })),
    };
    try {
      return { items: await reader.read(request, ctx) };
    } catch (err) {
      console.error("Could not read the WhatsApp messages with AI", err);
      throw new BadGatewayException("A IA não conseguiu ler as mensagens agora.");
    }
  }
}
