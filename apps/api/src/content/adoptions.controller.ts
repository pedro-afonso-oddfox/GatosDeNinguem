import { Body, Controller, Get, HttpCode, Inject, Post, UseGuards } from "@nestjs/common";
import { adoptionInterestSchema } from "@gn/domain";
import { randomUUID } from "node:crypto";
import { AdminGuard } from "../common/admin.guard";
import { API_OPTIONS, type ApiOptions } from "../common/options";
import { parseBody } from "../common/validation";
import { confirmRequester, notifyAssociation } from "../common/association-mail";

const bestTimeLabel = { manha: "De manhã", tarde: "À tarde", noite: "À noite", qualquer: "A qualquer hora" } as const;

@Controller("adoptions")
export class AdoptionsController {
  constructor(@Inject(API_OPTIONS) private readonly options: ApiOptions) {}

  /** "Quero conhecer" form. Public; a hidden "website_url" field catches spam bots. */
  @Post("interest")
  @HttpCode(201)
  async interest(@Body() body: unknown) {
    if (body && typeof body === "object" && (body as Record<string, unknown>).website_url) return { ok: true };
    const interest = parseBody(adoptionInterestSchema, body);
    await this.options.repository.saveAdoptionInterest({ ...interest, id: randomUUID(), receivedAt: new Date().toISOString() });
    const cat = interest.catSlug ? await this.options.repository.getCatBySlug(interest.catSlug) : undefined;
    await notifyAssociation(this.options, "Quero conhecer", [
      ["Nome", interest.name],
      ["Gato", cat?.name ?? interest.catSlug],
      ["Telefone", interest.phone],
      ["Email", interest.email],
      ["Onde vive", interest.town],
      ["Melhor hora para ligar", bestTimeLabel[interest.bestTime]],
      ["Mensagem", interest.message],
    ], interest.email);
    await confirmRequester(this.options, "adocao", body, interest.email, { nome: interest.name, gato: cat?.name });
    return { ok: true };
  }

  @Get("interest")
  @UseGuards(AdminGuard)
  list() { return this.options.repository.listAdoptionInterests(); }
}
