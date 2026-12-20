import { ForbiddenException, Inject, Injectable, SetMetadata, UnauthorizedException, type CanActivate, type ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { timingSafeEqual } from "node:crypto";
import type { TeamSession } from "@gn/domain";
import { PatinhasService } from "../patinhas/service";
import { API_OPTIONS, type ApiOptions } from "./options";

const VOLUNTEERS = "equipa:voluntarios";
/** On a route or a whole controller: volunteers of the team may use it too. Without it, only gestores. */
export const Voluntarios = () => SetMetadata(VOLUNTEERS, true);

/** The person using the management app, set on the request by AdminGuard. */
export const teamOf = (req: unknown): TeamSession | undefined => (req as { team?: TeamSession }).team;

/**
 * The management app (back office). Two ways in:
 * - a personal session of an account with a team role (signed in with a code by email or mobile, /equipa/entrar);
 * - the shared ADMIN_TOKEN, kept as an emergency key for gestores (and for the first gestor to add the others).
 * Changes made with a personal session are always recorded under that person's name, whatever the form sent.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(
    @Inject(API_OPTIONS) private readonly options: ApiOptions,
    @Inject(PatinhasService) private readonly accounts: PatinhasService,
    @Inject(Reflector) private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const header: string | undefined = req.headers?.authorization;
    const team = await this.who(header);
    if (!team) throw new UnauthorizedException("Precisa de iniciar sessão para fazer alterações.");
    if (team.role !== "gestor" && !this.reflector.getAllAndOverride<boolean>(VOLUNTEERS, [context.getHandler(), context.getClass()])) {
      throw new ForbiddenException("Só os gestores podem ver ou mudar isto.");
    }
    req.team = team;
    if (team.accountId && req.body && typeof req.body === "object" && !Array.isArray(req.body) && req.body.by && typeof req.body.by === "object") {
      req.body.by = { name: team.name, accountId: team.accountId };
    }
    return true;
  }

  private async who(header: string | undefined): Promise<TeamSession | undefined> {
    const token = header?.replace(/^Bearer\s+/i, "") ?? "";
    const given = Buffer.from(token);
    const expected = Buffer.from(this.options.adminToken);
    if (given.length === expected.length && timingSafeEqual(given, expected)) return { name: "Chave de emergência", role: "gestor", emergency: true };
    if (!token) return undefined;
    const account = await this.accounts.accountFromHeader(header).catch(() => undefined);
    return account?.teamRole ? { name: account.name, role: account.teamRole, accountId: account.id } : undefined;
  }
}
