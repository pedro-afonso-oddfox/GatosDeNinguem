import { Controller, Get, HttpCode, Inject, Param, Post, Req, UseGuards } from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import { AdminGuard, Voluntarios } from "../common/admin.guard";
import { API_OPTIONS, type ApiOptions } from "../common/options";
import { InstagramService } from "./instagram.service";

/**
 * Gatos › Do Instagram: cat drafts made from the association's posts. Volunteers may add cats, so they may also
 * check the drafts; nothing here is personal data.
 */
@Voluntarios()
@Controller("instagram")
@UseGuards(AdminGuard)
export class InstagramController {
  constructor(@Inject(InstagramService) private readonly instagram: InstagramService, @Inject(API_OPTIONS) private readonly options: ApiOptions) {}

  @Get()
  inbox() { return this.instagram.inbox(); }

  /** Looks for new posts now (it also runs every hour on its own). */
  @Post("verificar")
  @HttpCode(200)
  check(@Req() req: FastifyRequest) {
    return this.instagram.check(this.options.publicUrl ?? `${req.protocol}://${req.headers.host}`);
  }

  /** Saved as a cat, or dismissed: the post never comes back. */
  @Post("rascunhos/:id/fechar")
  @HttpCode(200)
  close(@Param("id") id: string) { return this.instagram.close(id); }

  @Post("outras/fechar")
  @HttpCode(200)
  closeOthers() { return this.instagram.closeOthers(); }
}
