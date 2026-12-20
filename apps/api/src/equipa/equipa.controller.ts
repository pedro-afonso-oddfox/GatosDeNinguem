import { Body, ConflictException, Controller, ForbiddenException, Get, HttpCode, Inject, NotFoundException, Param, Patch, Post, Req, UseGuards } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { contactField, parseContact, teamMemberInputSchema, teamRoleChangeSchema, type Account, type TeamMember } from "@gn/domain";
import { z } from "zod";
import { AdminGuard, teamOf, Voluntarios } from "../common/admin.guard";
import { parseBody } from "../common/validation";
import { PatinhasService } from "../patinhas/service";

const codeSchema = z.object({ contact: contactField });
const enterSchema = z.object({ contact: contactField, code: z.preprocess((v) => (typeof v === "string" ? v.replace(/\s/g, "") : v), z.string().regex(/^\d{6}$/, "O código tem 6 números")) });
const NOT_IN_TEAM = "Este contacto não tem acesso à gestão. Peça a um gestor da associação para o adicionar à equipa.";

const member = (a: Account): TeamMember => ({ id: a.id, name: a.name, email: a.email, phone: a.phone, role: a.teamRole! });
const byContact = (contact: string) => {
  const c = parseContact(contact)!;
  return c.kind === "email" ? { email: c.value } : { phone: c.value };
};

/**
 * The team of the management app: each person signs in with their own email or mobile and a 6-digit code,
 * and gestores decide who is in the team and with which role.
 */
@Controller("equipa")
export class EquipaController {
  constructor(@Inject(PatinhasService) private readonly accounts: PatinhasService) {}

  /** Step 1: only people already in the team get a code. */
  @Post("codigo")
  @HttpCode(200)
  async requestCode(@Body() body: unknown) {
    const { contact } = parseBody(codeSchema, body);
    const account = await this.accounts.repo.findAccount(byContact(contact));
    if (!account?.teamRole) throw new ForbiddenException(NOT_IN_TEAM);
    const r = await this.accounts.requestCode({ contact });
    return r.status === "codigo-enviado" ? { status: r.status, sentTo: r.sentTo, demoCode: r.demoCode } : r;
  }

  /** Step 2: the session token goes in "Authorization: Bearer" from then on. */
  @Post("entrar")
  @HttpCode(200)
  async enter(@Body() body: unknown) {
    const input = parseBody(enterSchema, body);
    const { token, account } = await this.accounts.verifyCode(input);
    if (!account.teamRole) {
      await this.accounts.signOut(`Bearer ${token}`);
      throw new ForbiddenException(NOT_IN_TEAM);
    }
    return { token, session: { name: account.name, role: account.teamRole, accountId: account.id } };
  }

  /** Who is signed in, so the app shows only what this role may use. */
  @Get("eu")
  @UseGuards(AdminGuard)
  @Voluntarios()
  me(@Req() req: unknown) {
    return teamOf(req);
  }

  @Get()
  @UseGuards(AdminGuard)
  async list() {
    const all = await this.accounts.repo.listAccounts();
    return all.filter((a) => a.teamRole).map(member).sort((a, b) => a.name.localeCompare(b.name, "pt"));
  }

  /** Adds someone (a new account if their contact has none yet) or changes the role of who is already there. */
  @Post()
  @HttpCode(201)
  @UseGuards(AdminGuard)
  async add(@Body() body: unknown) {
    const input = parseBody(teamMemberInputSchema, body);
    const existing = await this.accounts.repo.findAccount(byContact(input.contact));
    const now = this.accounts.now().toISOString();
    const account: Account = existing
      ? { ...existing, teamRole: input.role }
      : { id: randomUUID(), name: input.name, ...byContact(input.contact), showOnWall: false, createdAt: now, consentAt: now, teamRole: input.role };
    await this.accounts.repo.saveAccount(account);
    return member(account);
  }

  /** `role: null` takes the person out of the team (their account on the site stays). */
  @Patch(":id")
  @UseGuards(AdminGuard)
  async change(@Param("id") id: string, @Body() body: unknown, @Req() req: unknown) {
    const { role } = parseBody(teamRoleChangeSchema, body);
    const account = await this.accounts.repo.getAccount(id);
    if (!account?.teamRole) throw new NotFoundException("Pessoa não encontrada na equipa.");
    if (teamOf(req)?.accountId === id && role !== "gestor") throw new ConflictException("Não pode tirar o seu próprio acesso de gestor. Peça a outro gestor.");
    const next = { ...account, teamRole: role ?? undefined };
    await this.accounts.repo.saveAccount(next);
    return role ? member(next) : { id, removed: true };
  }
}
