import type { TeamMember, TeamMemberInput, TeamRole, TeamSession } from "@gn/domain";

/** The people who use the management app, and who is using it now. */
export interface EquipaApi {
  teamMe(): Promise<TeamSession>;
  team(): Promise<TeamMember[]>;
  addTeamMember(input: TeamMemberInput): Promise<TeamMember>;
  /** `null` takes the person out of the team. */
  changeTeamRole(id: string, role: TeamRole | null): Promise<unknown>;
}

type Call = <T>(method: string, path: string, body?: unknown) => Promise<T>;

export const equipaHttp = (call: Call): EquipaApi => ({
  teamMe: () => call("GET", "/equipa/eu"),
  team: () => call("GET", "/equipa"),
  addTeamMember: (input) => call("POST", "/equipa", input),
  changeTeamRole: (id, role) => call("PATCH", `/equipa/${id}`, { role }),
});

/** Signing in with a personal code, before there is a session. */
async function post<T>(baseUrl: string, path: string, body: unknown): Promise<T> {
  const res = await fetch(`${baseUrl}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { message?: string }).message ?? "Não foi possível entrar. Tente outra vez.");
  return data as T;
}
export const requestTeamCode = (baseUrl: string, contact: string) =>
  post<{ status: "codigo-enviado"; sentTo: "email" | "telemovel"; demoCode?: string }>(baseUrl, "/equipa/codigo", { contact });
export const enterTeam = (baseUrl: string, contact: string, code: string) =>
  post<{ token: string; session: TeamSession }>(baseUrl, "/equipa/entrar", { contact, code });
