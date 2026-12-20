import { Body, Controller, Get, Inject, Post, Req, UseGuards } from "@nestjs/common";
import { chatLedgerUpdateSchema, mergeChatLedger } from "@gn/domain";
import { AdminGuard, teamOf } from "../common/admin.guard";
import { API_OPTIONS, type ApiOptions } from "../common/options";
import { parseBody } from "../common/validation";

/**
 * What was already imported from the team's WhatsApp group, so the same growing conversation can be imported again
 * and only the new messages come up. Gestores only: the export holds people's names and numbers.
 * The messages themselves never reach the API: only their fingerprints and the updates a gestor confirms.
 */
@Controller("whatsapp/importacao")
@UseGuards(AdminGuard)
export class WhatsAppController {
  constructor(@Inject(API_OPTIONS) private readonly options: ApiOptions) {}

  @Get()
  ledger() {
    return this.options.repository.getChatLedger();
  }

  @Post()
  async update(@Body() body: unknown, @Req() req: unknown) {
    const update = parseBody(chatLedgerUpdateSchema, body);
    const repo = this.options.repository;
    const now = this.options.now ? this.options.now() : new Date();
    const merged = mergeChatLedger(await repo.getChatLedger(), update, now, teamOf(req)?.name ?? "Equipa");
    return repo.saveChatLedger(merged);
  }
}
