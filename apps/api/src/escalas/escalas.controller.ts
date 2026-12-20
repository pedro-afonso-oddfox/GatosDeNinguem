import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, Inject, NotFoundException, Param, Patch, Post, Query, UseGuards } from "@nestjs/common";
import {
  cancelSignUp,
  checkIn,
  expandWeeklyRule,
  fosterApplicationSchema,
  fosterCanHostLabel,
  fosterHowLongLabel,
  fosterApplicationStatus,
  fosterPlacementSchema,
  freeSpots,
  openNeeds,
  shiftInputSchema,
  signUp,
  signUpErrorMessage,
  sponsorsDueUpdate,
  sponsorshipFromRequest,
  sponsorshipRequestSchema,
  sponsorshipSchema,
  volunteerSignupInputSchema,
  weeklyRuleSchema,
  type Shift,
} from "@gn/domain";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { AdminGuard, Voluntarios } from "../common/admin.guard";
import { API_OPTIONS, type ApiOptions } from "../common/options";
import { parseBody } from "../common/validation";
import { confirmRequester, notifyAssociation } from "../common/association-mail";
import { volunteerIdFromPhone } from "../common/volunteer";
import { SponsorService } from "../padrinhos/sponsor.service";
import { PatinhasService } from "../patinhas/service";

/** Public view of a shift: volunteers see how many places are left, never other people's details. */
const toPublic = ({ signups, ...shift }: Shift) => ({ ...shift, taken: signups.length, free: freeSpots({ capacity: shift.capacity, signups }) });


@Controller("escalas")
export class EscalasController {
  constructor(
    @Inject(API_OPTIONS) private readonly options: ApiOptions,
    @Inject(PatinhasService) private readonly patinhas: PatinhasService,
    @Inject(SponsorService) private readonly sponsors: SponsorService,
  ) {}
  private get repo() { return this.options.repository; }
  private now() { return this.options.now?.() ?? new Date(); }

  // ----- public -----

  /** Upcoming shifts with free places and cats waiting for a foster home. */
  @Get("vagas")
  async publicNeeds() {
    const now = this.now();
    const needs = openNeeds(await this.repo.listShifts({ from: now.toISOString() }), await this.repo.listFosterPlacements(), now, 30);
    return needs.map((n) =>
      n.kind === "turno"
        ? { kind: n.kind, shift: toPublic(n.shift) }
        : { kind: n.kind, catSlug: n.placement.catSlug, startDate: n.placement.startDate, notes: n.placement.notes },
    );
  }

  @Post("turnos/:id/inscricao")
  @HttpCode(201)
  async publicSignUp(@Param("id") id: string, @Body() body: unknown) {
    const input = parseBody(volunteerSignupInputSchema, body);
    const shift = await this.repo.getShift(id);
    if (!shift) throw new NotFoundException("Turno não encontrado.");
    const result = signUp(shift, { volunteerId: volunteerIdFromPhone(input.phone), name: input.name, phone: input.phone }, this.now());
    if (!result.ok) throw new ConflictException(signUpErrorMessage[result.error]);
    await this.repo.saveShifts([result.shift]);
    return toPublic(result.shift);
  }

  // ----- back office -----

  @Get("turnos")
  @Voluntarios()
  @UseGuards(AdminGuard)
  shifts(@Query("de") from?: string, @Query("ate") to?: string) {
    return this.repo.listShifts({ from, to });
  }

  @Post("turnos")
  @Voluntarios()
  @HttpCode(201)
  @UseGuards(AdminGuard)
  async createShift(@Body() body: unknown) {
    const shift: Shift = { ...parseBody(shiftInputSchema, body), id: randomUUID(), signups: [] };
    await this.repo.saveShifts([shift]);
    return shift;
  }

  /** "Todos os sábados das 10h às 12h": creates every shift in the series at once. */
  @Post("turnos/semanais")
  @Voluntarios()
  @HttpCode(201)
  @UseGuards(AdminGuard)
  async createWeekly(@Body() body: unknown) {
    const rule = parseBody(weeklyRuleSchema, body);
    let shifts: Shift[];
    try {
      shifts = expandWeeklyRule(rule, randomUUID(), randomUUID);
    } catch (err) {
      throw new BadRequestException((err as Error).message);
    }
    await this.repo.saveShifts(shifts);
    return { created: shifts.length, shifts };
  }

  @Patch("turnos/:id")
  @Voluntarios()
  @UseGuards(AdminGuard)
  async updateShift(@Param("id") id: string, @Body() body: unknown) {
    const current = await this.repo.getShift(id);
    if (!current) throw new NotFoundException("Turno não encontrado.");
    const merged = parseBody(shiftInputSchema, { ...current, ...(body as object) });
    if (merged.capacity < current.signups.length) {
      throw new ConflictException(`Já há ${current.signups.length} pessoas inscritas. Cancele inscrições antes de reduzir as vagas.`);
    }
    const next: Shift = { ...current, ...merged };
    await this.repo.saveShifts([next]);
    return next;
  }

  @Delete("turnos/:id")
  @Voluntarios()
  @HttpCode(204)
  @UseGuards(AdminGuard)
  async deleteShift(@Param("id") id: string) {
    await this.repo.deleteShift(id);
  }

  @Post("turnos/:id/inscricoes")
  @Voluntarios()
  @HttpCode(201)
  @UseGuards(AdminGuard)
  async addSignUp(@Param("id") id: string, @Body() body: unknown) {
    const input = parseBody(volunteerSignupInputSchema.omit({ consent: true }), body);
    const shift = await this.repo.getShift(id);
    if (!shift) throw new NotFoundException("Turno não encontrado.");
    const result = signUp(shift, { volunteerId: volunteerIdFromPhone(input.phone), ...input }, this.now());
    if (!result.ok) throw new ConflictException(signUpErrorMessage[result.error]);
    await this.repo.saveShifts([result.shift]);
    return result.shift;
  }

  @Delete("turnos/:id/inscricoes/:volunteerId")
  @Voluntarios()
  @UseGuards(AdminGuard)
  async removeSignUp(@Param("id") id: string, @Param("volunteerId") volunteerId: string) {
    const shift = await this.repo.getShift(id);
    if (!shift) throw new NotFoundException("Turno não encontrado.");
    const next = cancelSignUp(shift, volunteerId);
    await this.repo.saveShifts([next]);
    return next;
  }

  @Post("turnos/:id/inscricoes/:volunteerId/presenca")
  @Voluntarios()
  @UseGuards(AdminGuard)
  async markPresent(@Param("id") id: string, @Param("volunteerId") volunteerId: string) {
    const shift = await this.repo.getShift(id);
    if (!shift) throw new NotFoundException("Turno não encontrado.");
    const next = checkIn(shift, volunteerId, this.now());
    await this.repo.saveShifts([next]);
    // Being there is the verification: the volunteer's account gets the shift's Patinhas.
    await this.patinhas.awardShift(next, volunteerId);
    return next;
  }

  @Get("familias-temporarias")
  @UseGuards(AdminGuard)
  placements() {
    return this.repo.listFosterPlacements();
  }

  @Post("familias-temporarias")
  @HttpCode(201)
  @UseGuards(AdminGuard)
  async savePlacement(@Body() body: unknown) {
    const input = parseBody(fosterPlacementSchema.extend({ id: fosterPlacementSchema.shape.id.optional() }), body);
    return this.repo.saveFosterPlacement({ ...input, id: input.id ?? randomUUID() });
  }

  /** "Quero ser família temporária" form. Public; the team calls back. A hidden "website_url" field catches spam bots. */
  @Post("familias-temporarias/candidatura")
  @HttpCode(201)
  async applyToFoster(@Body() body: unknown) {
    if (body && typeof body === "object" && (body as Record<string, unknown>).website_url) return { ok: true };
    const input = parseBody(fosterApplicationSchema, body);
    await this.repo.saveFosterApplication({ ...input, id: randomUUID(), receivedAt: this.now().toISOString(), status: "nova" });
    await notifyAssociation(this.options, "Família temporária", [
      ["Nome", input.name],
      ["Telefone", input.phone],
      ["Email", input.email],
      ["Onde vive", input.town],
      ["Pode acolher", fosterCanHostLabel[input.canHost]],
      ["Durante quanto tempo", fosterHowLongLabel[input.howLong]],
      ["Outros animais", input.otherAnimals],
      ["Mensagem", input.message],
    ], input.email);
    await confirmRequester(this.options, "familia-temporaria", body, input.email, { nome: input.name });
    return { ok: true };
  }

  @Get("familias-temporarias/candidaturas")
  @UseGuards(AdminGuard)
  fosterApplications() {
    return this.repo.listFosterApplications();
  }

  /** The team moves a request along: contactada, aprovada or arquivada. */
  @Patch("familias-temporarias/candidaturas/:id")
  @UseGuards(AdminGuard)
  async updateFosterApplication(@Param("id") id: string, @Body() body: unknown) {
    const { status } = parseBody(z.object({ status: z.enum(fosterApplicationStatus) }), body);
    const current = (await this.repo.listFosterApplications()).find((a) => a.id === id);
    if (!current) throw new NotFoundException("Pedido não encontrado.");
    return this.repo.saveFosterApplication({ ...current, status });
  }

  /**
   * "Quero apadrinhar" form. Public; saved as a pending sponsorship. With automatic debit, the answer carries the address of
   * the provider's secure page, and the sponsorship starts by itself once the mandate is signed; otherwise the team confirms it.
   * A hidden "website_url" field catches spam bots.
   */
  @Post("padrinhos/pedido")
  @HttpCode(201)
  async requestSponsorship(@Body() body: unknown) {
    if (body && typeof body === "object" && (body as Record<string, unknown>).website_url) return { ok: true };
    const input = parseBody(sponsorshipRequestSchema, body);
    const cat = await this.repo.getCatBySlug(input.catSlug);
    if (!cat || cat.status === "adotado") throw new NotFoundException("Este gato já não precisa de padrinho. Escolha outro, por favor.");
    const sponsorship = await this.repo.saveSponsorship(sponsorshipFromRequest(input, randomUUID(), this.now().toISOString().slice(0, 10)));
    await notifyAssociation(this.options, "Quero apadrinhar", [
      ["Nome", input.name],
      ["Gato", cat.name],
      ["Valor por mês", `${input.monthlyAmount} €`],
      ["Pagamento", input.payment === "debito" ? "Débito direto" : input.payment === "transferencia" ? "Transferência mensal (o site mostrou o IBAN e como a criar)" : "Prefere que a associação o contacte para combinar"],
      ["Email", input.email],
      ["Telefone", input.phone],
      ["Quer notícias por email", input.newsByEmail],
      ["Mensagem", input.message],
    ], input.email);
    await confirmRequester(this.options, "apadrinhar", body, input.email, { nome: input.name, gato: cat.name });
    if (input.payment !== "debito" || !this.sponsors.debitReady) return { ok: true };
    try {
      return { ok: true, ...(await this.sponsors.startDebit(sponsorship)) };
    } catch (err) {
      // The request is saved: the team still sees it and gets in touch.
      console.error("Could not open the debit page", err);
      return { ok: true };
    }
  }

  @Get("padrinhos")
  @UseGuards(AdminGuard)
  async sponsorships() {
    const all = await this.repo.listSponsorships();
    const due = new Set(sponsorsDueUpdate(all, this.now().toISOString().slice(0, 10)).map((s) => s.id));
    return all.map((s) => ({ ...s, needsUpdate: due.has(s.id) }));
  }

  @Post("padrinhos")
  @HttpCode(201)
  @UseGuards(AdminGuard)
  async saveSponsorship(@Body() body: unknown) {
    const input = parseBody(sponsorshipSchema.extend({ id: sponsorshipSchema.shape.id.optional() }), body);
    return this.repo.saveSponsorship({ ...input, id: input.id ?? randomUUID() });
  }

  /** "Recusar": the team turns down a request made on the site. It leaves the list; nothing is charged. */
  @Post("padrinhos/:id/recusar")
  @HttpCode(200)
  @UseGuards(AdminGuard)
  async refuseSponsorship(@Param("id") id: string, @Body() body: unknown) {
    const { by } = parseBody(closeSponsorshipSchema, body ?? {});
    return this.sponsors.close(id, "recusado", by);
  }

  /** "Remover": ends a godparent's sponsorship. A monthly debit stops at the bank too. */
  @Post("padrinhos/:id/remover")
  @HttpCode(200)
  @UseGuards(AdminGuard)
  async removeSponsorship(@Param("id") id: string, @Body() body: unknown) {
    const { by } = parseBody(closeSponsorshipSchema, body ?? {});
    return this.sponsors.close(id, "removido", by);
  }
}

const closeSponsorshipSchema = z.object({ by: z.string().trim().max(120).optional() });
