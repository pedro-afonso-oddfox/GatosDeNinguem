import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { teamRoleLabel, type TeamMember, type TeamRole } from "@gn/domain";
import { Button, ChoiceList, Notice, TextField } from "@gn/ui";
import { errorMessage, useApi } from "../lib/api";
import { useTeam } from "../lib/equipa";

const roleChoices = [
  { value: "voluntario" as const, label: "Voluntário", hint: "Turnos, medicação, gatos, stock, eventos e redes sociais. Não vê dados pessoais de doadores, adotantes ou padrinhos." },
  { value: "gestor" as const, label: "Gestor", hint: "Tudo, incluindo dados pessoais, definições e quem tem acesso." },
];

/** Gestores only: who can open the management app, and with which role. Each person enters with a code sent to them. */
export function EquipaPage() {
  const api = useApi();
  const client = useQueryClient();
  const { session } = useTeam();
  const team = useQuery({ queryKey: ["team"], queryFn: () => api.team() });
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [role, setRole] = useState<TeamRole>("voluntario");
  const [done, setDone] = useState<string>();
  const refresh = () => client.invalidateQueries({ queryKey: ["team"] });

  const add = useMutation({
    mutationFn: () => api.addTeamMember({ name, contact, role }),
    onSuccess: (m) => { setDone(`${m.name} já pode entrar com ${m.email ?? m.phone}.`); setName(""); setContact(""); setRole("voluntario"); void refresh(); },
  });
  const change = useMutation({
    mutationFn: ({ id, to }: { id: string; to: TeamRole | null }) => api.changeTeamRole(id, to),
    onSuccess: () => { setDone(undefined); void refresh(); },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    add.mutate();
  }

  return (
    <div className="gn-stack gn-stack--l">
      <h1>Pessoas com acesso</h1>
      <p className="gn-lead">Quem está aqui entra na app de gestão com o seu email ou telemóvel. Não há palavras-passe: recebe um código de 6 números.</p>

      <section className="gn-stack gn-stack--m" aria-labelledby="equipa-lista">
        <h2 id="equipa-lista">A equipa</h2>
        {team.isError ? <Notice tone="error" title="Não foi possível abrir a lista">{errorMessage(team.error)}</Notice> : null}
        {change.isError ? <Notice tone="error" title="Não foi possível mudar">{errorMessage(change.error)}</Notice> : null}
        <ul className="equipa">
          {(team.data ?? []).map((m) => <Member key={m.id} member={m} me={m.id === session?.accountId} onChange={(to) => change.mutate({ id: m.id, to })} />)}
        </ul>
      </section>

      <form className="gn-stack gn-stack--m bo-card" onSubmit={submit} aria-labelledby="equipa-nova">
        <h2 id="equipa-nova">Dar acesso a alguém</h2>
        <TextField id="equipa-nome" label="Nome" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
        <TextField id="equipa-contacto" label="Email ou telemóvel" hint="É para aqui que enviamos o código para entrar." autoComplete="off" value={contact} onChange={(e) => setContact(e.target.value)} />
        <ChoiceList name="equipa-papel" legend="O que pode fazer" options={roleChoices} value={role} onChange={setRole} />
        {add.isError ? <Notice tone="error" title="Não foi possível dar acesso">{errorMessage(add.error)}</Notice> : null}
        {done ? <Notice tone="success" title={done}><p>Diga-lhe para abrir a app de gestão e escrever esse contacto.</p></Notice> : null}
        <div><Button type="submit" disabled={name.trim().length < 2 || contact.trim().length < 6 || add.isPending}>{add.isPending ? "A guardar…" : "Dar acesso"}</Button></div>
      </form>
    </div>
  );
}

function Member({ member, me, onChange }: { member: TeamMember; me: boolean; onChange: (to: TeamRole | null) => void }) {
  const [confirm, setConfirm] = useState(false);
  const other: TeamRole = member.role === "gestor" ? "voluntario" : "gestor";
  return (
    <li className="equipa__pessoa">
      <div>
        <p><strong>{member.name}</strong>{me ? " (você)" : ""}</p>
        <p className="small muted">{teamRoleLabel[member.role]} · {member.email ?? member.phone}</p>
      </div>
      {me ? null : confirm ? (
        <div className="action-row">
          <Button variant="urgent" onClick={() => onChange(null)}>Sim, tirar o acesso</Button>
          <Button variant="quiet" onClick={() => setConfirm(false)}>Não</Button>
        </div>
      ) : (
        <div className="action-row">
          <Button variant="secondary" onClick={() => onChange(other)}>Passar a {teamRoleLabel[other].toLowerCase()}</Button>
          <Button variant="quiet" onClick={() => setConfirm(true)}>Tirar acesso</Button>
        </div>
      )}
    </li>
  );
}
