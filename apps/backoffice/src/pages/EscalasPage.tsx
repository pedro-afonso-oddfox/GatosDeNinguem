import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { debitStatusLabel, debitStatusTone, fosterApplicationStatusLabel, fosterCanHostLabel, fosterHowLongLabel, freeSpots, shiftTypeLabel, type ShiftType } from "@gn/domain";
import { AnimatedLogo, Badge, Button, Checkbox, ChoiceList, Modal, MonthCalendar, Notice, TextArea, TextField, addMonths, useModalHistory, type CalendarDay } from "@gn/ui";
import { errorMessage, useApi } from "../lib/api";
import { AuthorField, useAuthor, useTeam } from "../lib/equipa";
import { SinglePhoto, type AdjustedPhoto } from "../components/SinglePhoto";
import { LETTER_PREVIEWS } from "../lib/previews";
import { dayLabel, lisbonDate, lisbonToUtc, timeLabel } from "../lib/dates";
import type { Shift, Sponsorship, StoredFosterApplication } from "../lib/types";

type Tab = "calendario" | "novo" | "familias" | "padrinhos";

export function EscalasPage({ today = new Date() }: { today?: Date }) {
  const [tab, setTab] = useState<Tab>("calendario");
  const [newDate, setNewDate] = useState("");
  // Foster families and godparents are people's personal data: gestores only.
  const { isGestor } = useTeam();
  return (
    <div className="gn-stack gn-stack--m">
      <h1>Escalas</h1>
      <div className="tabs" role="tablist" aria-label="Escalas">
        {(
          [
            ["calendario", "Calendário"],
            ["novo", "Criar turnos"],
            ["familias", "Famílias temporárias"],
            ["padrinhos", "Padrinhos"],
          ] as const
        ).filter(([key]) => isGestor || key === "calendario" || key === "novo").map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} className="tabs__tab" onClick={() => { setNewDate(""); setTab(key); }}>{label}</button>
        ))}
      </div>
      {tab === "calendario" ? <MonthAgenda today={today} onCreate={(date) => { setNewDate(date); setTab("novo"); }} />
        : tab === "novo" ? <CreateShifts key={newDate} initialDate={newDate} onDone={() => setTab("calendario")} />
        : tab === "familias" ? <Fosters /> : <Sponsors />}
    </div>
  );
}

const monthRange = (month: string) => ({ from: lisbonToUtc(`${month}-01`, "00:00"), to: lisbonToUtc(`${addMonths(month, 1)}-01`, "00:00") });

/**
 * The month on one screen. Days with places to fill are marked; pressing any day opens a window with that day's
 * shifts (sign up a volunteer, mark presence, remove) and "Criar turno neste dia".
 */
function MonthAgenda({ today, onCreate }: { today: Date; onCreate: (date: string) => void }) {
  const api = useApi();
  const todayKey = lisbonDate(today.toISOString());
  const [month, setMonth] = useState(todayKey.slice(0, 7));
  const [selected, setSelected] = useState<string>();
  const modal = useModalHistory();
  const query = useQuery({ queryKey: ["shifts", month], queryFn: () => api.shifts(monthRange(month)) });

  const byDay = new Map<string, Shift[]>();
  for (const s of query.data ?? []) {
    const day = lisbonDate(s.startsAt);
    byDay.set(day, [...(byDay.get(day) ?? []), s]);
  }
  const days: Record<string, CalendarDay> = {};
  for (const [date, list] of byDay) {
    const free = list.reduce((n, s) => n + freeSpots(s), 0);
    const count = list.length === 1 ? "1 turno" : `${list.length} turnos`;
    days[date] = free > 0
      ? { tone: "open", short: free === 1 ? "1 vaga" : `${free} vagas`, summary: `${count}, ${free === 1 ? "1 vaga por preencher" : `${free} vagas por preencher`}` }
      : { tone: "full", short: "Completo", summary: `${count}, completo` };
  }
  const openPlaces = (query.data ?? []).filter((s) => lisbonDate(s.startsAt) >= todayKey).reduce((n, s) => n + freeSpots(s), 0);
  const dayShifts = selected ? byDay.get(selected) ?? [] : [];
  const title = selected ? capital(dayLabel(lisbonToUtc(selected, "12:00"))) : "";

  return (
    <div className="gn-stack gn-stack--m">
      {query.isPending ? <AnimatedLogo variant="loader" size={110} /> : null}
      {query.isError ? <Notice tone="error" title="Não foi possível carregar">{errorMessage(query.error)}</Notice> : null}
      {query.data && query.data.length === 0 ? <Notice tone="info" title="Sem turnos neste mês">Carregue num dia para criar um turno.</Notice> : null}
      {query.data && openPlaces > 0 ? <Notice tone="warning" title={`${openPlaces} ${openPlaces === 1 ? "vaga por preencher" : "vagas por preencher"} este mês`}>Partilhe no grupo de voluntários.</Notice> : null}
      <MonthCalendar
        label="Calendário dos turnos"
        month={month}
        onMonthChange={setMonth}
        today={todayKey}
        days={days}
        allowEmpty
        onSelectDay={(d) => { setSelected(d); modal.show(); }}
        legend={[{ tone: "open", label: "Com vagas por preencher" }, { tone: "full", label: "Completo" }]}
      />
      <Modal open={modal.open} onClose={modal.hide} title={title}>
        {dayShifts.length === 0 ? <p>Não há turnos neste dia.</p> : dayShifts.map((s) => <ShiftCard key={s.id} shift={s} monthKey={month} />)}
        <div className="action-row">
          <Button variant={dayShifts.length === 0 ? "primary" : "secondary"} onClick={() => { const d = selected!; modal.hide(); onCreate(d); }}>Criar turno neste dia</Button>
        </div>
      </Modal>
    </div>
  );
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function ShiftCard({ shift, monthKey }: { shift: Shift; monthKey: string }) {
  const api = useApi();
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ["shifts", monthKey] });
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const add = useMutation({ mutationFn: () => api.addSignUp(shift.id, { name, phone }), onSuccess: () => { setAdding(false); setName(""); setPhone(""); return refresh(); } });
  const present = useMutation({ mutationFn: (vid: string) => api.markPresent(shift.id, vid), onSuccess: refresh });
  const remove = useMutation({ mutationFn: (vid: string) => api.removeSignUp(shift.id, vid), onSuccess: refresh });
  const free = freeSpots(shift);

  return (
    <article className="shift" aria-label={`${shift.title}, ${timeLabel(shift.startsAt)}`}>
      <div className="shift__head">
        <p className="shift__time">{timeLabel(shift.startsAt)}–{timeLabel(shift.endsAt)}</p>
        <Badge tone={free === 0 ? "success" : "warning"}>{free === 0 ? "Completo" : `${free} ${free === 1 ? "vaga" : "vagas"}`}</Badge>
      </div>
      <p className="shift__title">{shift.title}</p>
      <p className="small muted">{shiftTypeLabel[shift.type]} · {shift.location}{shift.clinic ? ` · ${shift.clinic}` : ""}{shift.eventName ? ` · ${shift.eventName}` : ""}</p>
      {shift.notes ? <p className="small">{shift.notes}</p> : null}
      {shift.signups.length > 0 ? (
        <ul className="signups">
          {shift.signups.map((s) => (
            <li key={s.volunteerId}>
              <span><strong>{s.name}</strong> · {s.phone}</span>
              <span className="action-row">
                {s.checkedInAt ? <Badge tone="success">Esteve presente</Badge> : <Button variant="secondary" onClick={() => present.mutate(s.volunteerId)}>Marcar presença<span className="gn-sr-only"> de {s.name}</span></Button>}
                <Button variant="quiet" onClick={() => remove.mutate(s.volunteerId)}>Retirar<span className="gn-sr-only"> {s.name}</span></Button>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {free > 0 && !adding ? <div><Button variant="secondary" onClick={() => setAdding(true)}>Inscrever voluntário</Button></div> : null}
      {adding ? (
        <form className="gn-stack gn-stack--s" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
          <TextField id={`n-${shift.id}`} label="Nome" value={name} onChange={(e) => setName(e.target.value)} />
          <TextField id={`p-${shift.id}`} label="Telefone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          {add.isError ? <Notice tone="error" title="Não foi possível inscrever">{errorMessage(add.error)}</Notice> : null}
          <div className="action-row">
            <Button type="submit">Inscrever</Button>
            <Button variant="quiet" onClick={() => setAdding(false)}>Cancelar</Button>
          </div>
        </form>
      ) : null}
    </article>
  );
}

const typeOptions = (Object.keys(shiftTypeLabel) as ShiftType[]).map((t) => ({ value: t, label: shiftTypeLabel[t] }));
const weekdayOptions = [
  [1, "Segunda"], [2, "Terça"], [3, "Quarta"], [4, "Quinta"], [5, "Sexta"], [6, "Sábado"], [0, "Domingo"],
] as const;

function CreateShifts({ onDone, initialDate = "" }: { onDone: () => void; initialDate?: string }) {
  const api = useApi();
  const qc = useQueryClient();
  const [mode, setMode] = useState<"um" | "semanal">("um");
  const [type, setType] = useState<ShiftType>("limpeza");
  const [title, setTitle] = useState("");
  const [location, setLocation] = useState("Gatil, Santa Marta de Portuzelo");
  const [date, setDate] = useState(initialDate);
  const [until, setUntil] = useState("");
  const [startTime, setStartTime] = useState("10:00");
  const [endTime, setEndTime] = useState("12:00");
  const [capacity, setCapacity] = useState("3");
  const [weekdays, setWeekdays] = useState<number[]>([6]);
  const [catSlug, setCatSlug] = useState("");
  const [clinic, setClinic] = useState("");
  const [eventName, setEventName] = useState("");
  const [notes, setNotes] = useState("");

  const create = useMutation({
    mutationFn: async () => {
      const common = { type, title, location, capacity: Number(capacity), notes: notes || undefined };
      if (mode === "semanal") return api.createWeekly({ ...common, weekdays, startTime, endTime, from: date, until });
      return api.createShift({
        ...common,
        startsAt: lisbonToUtc(date, startTime),
        endsAt: lisbonToUtc(date, endTime),
        catSlug: type === "transporte-vet" ? catSlug || undefined : undefined,
        clinic: type === "transporte-vet" ? clinic || undefined : undefined,
        eventName: type === "evento" ? eventName || undefined : undefined,
      });
    },
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: ["shifts"] }); onDone(); },
  });

  return (
    <form className="gn-stack gn-stack--m" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
      <ChoiceList name="modo" legend="Que turnos quer criar?" value={mode} onChange={setMode} options={[{ value: "um", label: "Um turno" }, { value: "semanal", label: "Turnos que se repetem todas as semanas", hint: "Por exemplo: limpeza todos os sábados" }]} />
      <ChoiceList name="tipo" legend="Tipo de tarefa" value={type} onChange={setType} options={typeOptions} />
      <TextField id="t-title" label="Nome da tarefa" hint="Aparece aos voluntários." value={title} onChange={(e) => setTitle(e.target.value)} />
      <TextField id="t-location" label="Local" value={location} onChange={(e) => setLocation(e.target.value)} />
      {mode === "semanal" ? (
        <fieldset className="gn-choices">
          <legend className="gn-choices__legend">Em que dias?</legend>
          <div className="weekday-grid">
            {weekdayOptions.map(([n, label]) => (
              <Checkbox key={n} id={`dia-${n}`} label={label} checked={weekdays.includes(n)} onChange={(c) => setWeekdays((w) => (c ? [...w, n] : w.filter((x) => x !== n)))} />
            ))}
          </div>
        </fieldset>
      ) : null}
      <TextField id="t-date" label={mode === "semanal" ? "A partir de" : "Dia"} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      {mode === "semanal" ? <TextField id="t-until" label="Até" hint="No máximo 26 semanas." type="date" value={until} onChange={(e) => setUntil(e.target.value)} /> : null}
      <div className="row-2">
        <TextField id="t-start" label="Começa às" type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
        <TextField id="t-end" label="Acaba às" type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
      </div>
      <TextField id="t-capacity" label="Quantas pessoas são precisas?" type="number" inputMode="numeric" value={capacity} onChange={(e) => setCapacity(e.target.value)} />
      {type === "transporte-vet" && mode === "um" ? (
        <>
          <TextField id="t-cat" label="Gato (endereço curto, ex.: pimenta)" value={catSlug} onChange={(e) => setCatSlug(e.target.value)} />
          <TextField id="t-clinic" label="Clínica" value={clinic} onChange={(e) => setClinic(e.target.value)} />
        </>
      ) : null}
      {type === "evento" && mode === "um" ? <TextField id="t-event" label="Nome do evento" hint="Junta vários turnos do mesmo evento." value={eventName} onChange={(e) => setEventName(e.target.value)} /> : null}
      <TextField id="t-notes" label="Notas (opcional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
      {create.isError ? <Notice tone="error" title="Não foi criado">{errorMessage(create.error)}</Notice> : null}
      <div><Button type="submit" disabled={!title || !date || (mode === "semanal" && (!until || weekdays.length === 0)) || create.isPending}>{mode === "semanal" ? "Criar série de turnos" : "Criar turno"}</Button></div>
    </form>
  );
}

function Fosters() {
  const api = useApi();
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["fosters"], queryFn: () => api.fosterPlacements() });
  const save = useMutation({ mutationFn: api.saveFosterPlacement, onSuccess: () => qc.invalidateQueries({ queryKey: ["fosters"] }) });
  const [catSlug, setCatSlug] = useState("");
  const [startDate, setStartDate] = useState("");
  const [notes, setNotes] = useState("");
  const statusLabel = { "procura-familia": "Procura família", ativa: "Em família temporária", terminada: "Terminada" } as const;

  return (
    <div className="gn-stack gn-stack--m">
      <FosterApplications />
      <h2>Gatos em família temporária</h2>
      {list.data?.map((p) => (
        <article key={p.id} className="shift">
          <div className="shift__head">
            <p className="shift__title">{p.catSlug}</p>
            <Badge tone={p.status === "procura-familia" ? "warning" : p.status === "ativa" ? "success" : "neutral"}>{statusLabel[p.status]}</Badge>
          </div>
          <p className="small muted">Desde {p.startDate}{p.expectedEndDate ? ` até ${p.expectedEndDate}` : ""}{p.familyName ? ` · ${p.familyName}` : ""}</p>
          {p.notes ? <p className="small">{p.notes}</p> : null}
          {p.status === "ativa" ? <div><Button variant="secondary" onClick={() => save.mutate({ ...p, status: "terminada" })}>Terminar acolhimento</Button></div> : null}
        </article>
      ))}
      <form className="gn-stack gn-stack--s" onSubmit={(e) => { e.preventDefault(); save.mutate({ catSlug, startDate, notes: notes || undefined, status: "procura-familia" }); }}>
        <h2>Pedir família temporária</h2>
        <TextField id="f-cat" label="Gato (endereço curto, ex.: estrela)" value={catSlug} onChange={(e) => setCatSlug(e.target.value)} />
        <TextField id="f-start" label="A partir de" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        <TextField id="f-notes" label="O que a família precisa de saber" value={notes} onChange={(e) => setNotes(e.target.value)} />
        {save.isError ? <Notice tone="error" title="Não foi guardado">{errorMessage(save.error)}</Notice> : null}
        <div><Button type="submit" disabled={!catSlug || !startDate}>Publicar pedido</Button></div>
      </form>
    </div>
  );
}


/** People who asked on the site to be a foster family. The team calls, then marks how it went. */
function FosterApplications() {
  const api = useApi();
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["foster-applications"], queryFn: () => api.fosterApplications() });
  const move = useMutation({
    mutationFn: ({ id, status }: { id: string; status: StoredFosterApplication["status"] }) => api.setFosterApplicationStatus(id, status),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["foster-applications"] }),
  });
  const open = (list.data ?? []).filter((a) => a.status !== "arquivada");
  return (
    <section className="gn-stack gn-stack--s" aria-labelledby="pedidos-fat">
      <h2 id="pedidos-fat">{open.length === 1 ? "1 pessoa quer ser família temporária" : `${open.length} pessoas querem ser família temporária`}</h2>
      <p className="small muted">Pedidos feitos no site. Ligue à pessoa, combine uma visita se for preciso e marque como correu.</p>
      {list.isError ? <Notice tone="error" title="Erro">{errorMessage(list.error)}</Notice> : null}
      <ul className="gn-stack gn-stack--s">
        {open.map((a) => (
          <li key={a.id} className="gn-card"><div className="gn-card__body gn-stack gn-stack--s">
            <div className="shift__head">
              <p><strong>{a.name}</strong>, {a.town}</p>
              <Badge tone={a.status === "nova" ? "warning" : a.status === "aprovada" ? "success" : "info"}>{fosterApplicationStatusLabel[a.status]}</Badge>
            </div>
            <p className="small">{[a.phone, a.email].filter(Boolean).join(" · ")} · pedido a {lisbonDate(a.receivedAt)}</p>
            <p className="small">Pode acolher: {fosterCanHostLabel[a.canHost].toLowerCase()}, durante {fosterHowLongLabel[a.howLong].toLowerCase()}.{a.otherAnimals ? ` Outros animais: ${a.otherAnimals}.` : ""}</p>
            {a.message ? <p className="small">“{a.message}”</p> : null}
            <div className="action-row">
              {a.status === "nova" ? <Button onClick={() => move.mutate({ id: a.id, status: "contactada" })}>Já liguei<span className="gn-sr-only"> a {a.name}</span></Button> : null}
              {a.status !== "aprovada" ? <Button variant="secondary" onClick={() => move.mutate({ id: a.id, status: "aprovada" })}>Aprovar<span className="gn-sr-only"> {a.name}</span></Button> : null}
              <Button variant="secondary" onClick={() => move.mutate({ id: a.id, status: "arquivada" })}>Arquivar<span className="gn-sr-only"> {a.name}</span></Button>
            </div>
          </div></li>
        ))}
      </ul>
      {move.isError ? <Notice tone="error" title="Não foi guardado">{errorMessage(move.error)}</Notice> : null}
    </section>
  );
}

function Sponsors() {
  const api = useApi();
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["sponsors"], queryFn: () => api.sponsorships() });
  const confirm = useMutation({
    mutationFn: ({ needsUpdate: _n, pending: _p, ...s }: Sponsorship & { needsUpdate: boolean }) => api.saveSponsorship({ ...s, active: true, startDate: lisbonDate(new Date().toISOString()) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["sponsors"] }),
  });
  const [author] = useAuthor();
  const close = useMutation({
    mutationFn: ({ id, action }: { id: string; action: "recusar" | "remover" }) => api.closeSponsorship(id, action, author?.name),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["sponsors"] }),
  });
  const refuse = (s: Sponsorship) => {
    if (window.confirm(`Recusar o pedido de ${s.sponsorName} para apadrinhar ${s.catSlug}? O pedido sai da lista.`)) close.mutate({ id: s.id, action: "recusar" });
  };
  const remove = (s: Sponsorship) => {
    const debit = s.debit && s.debit.status !== "cancelado" ? " O débito mensal no banco também para." : "";
    if (window.confirm(`Remover ${s.sponsorName} como padrinho de ${s.catSlug}?${debit} Deixa de receber notícias.`)) close.mutate({ id: s.id, action: "remover" });
  };
  // Requests waiting for the godparent to finish the debit on the bank page need nothing from the team yet.
  const asked = list.data?.filter((s) => s.pending && s.debit?.status !== "a-configurar") ?? [];
  const waitingDebit = list.data?.filter((s) => s.pending && s.debit?.status === "a-configurar") ?? [];
  const due = list.data?.filter((s) => s.needsUpdate) ?? [];
  const failed = list.data?.filter((s) => s.active && s.debit?.status === "falhou") ?? [];
  const gone = list.data?.filter((s) => s.closed).sort((a, b) => b.closed!.at.localeCompare(a.closed!.at)) ?? [];
  const sponsoredCats = [...new Set(list.data?.filter((s) => s.active).map((s) => s.catSlug) ?? [])];
  return (
    <div className="gn-stack gn-stack--m">
      {asked.length > 0 ? (
        <section className="gn-stack gn-stack--s" aria-labelledby="pedidos-padrinhos">
          <h2 id="pedidos-padrinhos">{asked.length === 1 ? "1 pedido novo de apadrinhamento" : `${asked.length} pedidos novos de apadrinhamento`}</h2>
          <p className="small muted">Pedidos feitos no site para pagar por transferência ou MB WAY. Contacte a pessoa para combinar a contribuição e confirme quando estiver tudo certo. Quem escolhe débito direto fica ativo sozinho.</p>
          <ul className="gn-stack gn-stack--s">
            {asked.map((s) => (
              <li key={s.id} className="gn-card"><div className="gn-card__body gn-stack gn-stack--s">
                <p><strong>{s.sponsorName}</strong> quer apadrinhar <strong>{s.catSlug}</strong> com {euros(s.monthlyAmount)} por mês.</p>
                <p className="small">{[s.email, s.phone].filter(Boolean).join(" · ")} · pedido a {s.startDate}</p>
                {s.message ? <p className="small">“{s.message}”</p> : null}
                <div className="action-row">
                  <Button onClick={() => confirm.mutate(s)} disabled={confirm.isPending || close.isPending}>Confirmar padrinho<span className="gn-sr-only"> {s.sponsorName}</span></Button>
                  <Button variant="secondary" onClick={() => refuse(s)} disabled={confirm.isPending || close.isPending}>Recusar pedido<span className="gn-sr-only"> {s.sponsorName}</span></Button>
                </div>
              </div></li>
            ))}
          </ul>
          {confirm.error ? <Notice tone="error" title="Não foi confirmado">{errorMessage(confirm.error)}</Notice> : null}
        </section>
      ) : null}
      {close.error ? <Notice tone="error" title="Não foi possível">{errorMessage(close.error)}</Notice> : null}
      {close.data ? <Notice tone="success" title={close.data.closed?.reason === "recusado" ? "Pedido recusado" : "Padrinho removido"}>{close.data.sponsorName} já não aparece na lista{close.data.debit ? " e o débito mensal parou" : ""}.</Notice> : null}
      {failed.length > 0 ? (
        <Notice tone="warning" title={failed.length === 1 ? "1 débito falhou" : `${failed.length} débitos falharam`}>
          O banco volta a tentar. Se continuar, ligue à pessoa: {failed.map((s) => `${s.sponsorName} (${s.catSlug})`).join(", ")}.
        </Notice>
      ) : null}
      {due.length > 0 ? <Notice tone="warning" title={`${due.length} ${due.length === 1 ? "padrinho espera" : "padrinhos esperam"} notícias`}>Escreva uma novidade, com fotografia, abaixo. Chega a todos os padrinhos do gato.</Notice> : null}
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th scope="col">Padrinho</th><th scope="col">Gato</th><th scope="col">Por mês</th><th scope="col">Pagamento</th><th scope="col">Últimas notícias</th><th scope="col"><span className="gn-sr-only">Ações</span></th></tr></thead>
          <tbody>
            {list.data?.filter((s) => !s.closed && (!s.pending || s.debit?.status === "a-configurar")).map((s) => (
              <tr key={s.id}>
                <td>{s.sponsorName}{s.email ? <><br /><span className="small muted">{s.email}</span></> : null}</td>
                <td>{s.catSlug}</td>
                <td>{euros(s.monthlyAmount)}</td>
                <td>
                  {s.debit ? <Badge tone={debitStatusTone[s.debit.status]}>{debitStatusLabel[s.debit.status]}</Badge> : s.active ? "Transferência ou MB WAY" : "Terminado"}
                  {s.debit && s.debit.paidCents > 0 ? <><br /><span className="small muted">{euros(s.debit.paidCents / 100)} recebidos</span></> : null}
                </td>
                <td>{!s.active ? "—" : s.needsUpdate ? <Badge tone="warning">Enviar notícias</Badge> : s.lastUpdateSentAt}</td>
                <td>
                  {s.active ? <Button variant="quiet" onClick={() => remove(s)} disabled={close.isPending}>Remover padrinho<span className="gn-sr-only"> {s.sponsorName}</span></Button>
                    : s.pending ? <Button variant="quiet" onClick={() => refuse(s)} disabled={close.isPending}>Recusar pedido<span className="gn-sr-only"> {s.sponsorName}</span></Button> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {gone.length > 0 ? (
        <details>
          <summary className="small">Pedidos recusados e padrinhos removidos ({gone.length})</summary>
          <ul className="small">
            {gone.map((s) => (
              <li key={s.id}>{s.sponsorName} · {s.catSlug} · {s.closed!.reason === "recusado" ? "pedido recusado" : "removido"} a {lisbonDate(s.closed!.at)}{s.closed!.by ? ` por ${s.closed!.by}` : ""}</li>
            ))}
          </ul>
        </details>
      ) : null}
      {waitingDebit.length > 0 ? <p className="small muted">{waitingDebit.length === 1 ? "1 pessoa ainda não terminou" : `${waitingDebit.length} pessoas ainda não terminaram`} o débito na página do banco. Ficam ativas sozinhas quando terminarem.</p> : null}
      {sponsoredCats.length > 0 ? <WriteLetter cats={sponsoredCats} due={new Set(due.map((s) => s.catSlug))} /> : null}
    </div>
  );
}

const euros = (n: number) => n.toLocaleString("pt-PT", { style: "currency", currency: "EUR" });

/** "Escrever novidade": a short letter, with a photo if there is one, to every godparent of a cat. */
function WriteLetter({ cats, due }: { cats: string[]; due: Set<string> }) {
  const api = useApi();
  const qc = useQueryClient();
  const [author] = useAuthor();
  const [catSlug, setCatSlug] = useState(cats.find((c) => due.has(c)) ?? cats[0]!);
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState<AdjustedPhoto>();
  const photoUrl = photo?.url;
  const send = useMutation({
    mutationFn: () => api.sendSponsorLetter({ catSlug, text, ...(photoUrl ? { photoUrl } : {}), by: author! }),
    onSuccess: () => { setText(""); setPhoto(undefined); void qc.invalidateQueries({ queryKey: ["sponsors"] }); },
  });
  return (
    <section className="gn-stack gn-stack--s" aria-labelledby="escrever-novidade">
      <h2 id="escrever-novidade">Escrever novidade aos padrinhos</h2>
      <p className="small muted">Aparece na área pessoal de cada padrinho do gato e segue por email a quem o pediu. Mudanças de sítio, consultas e medicação já lhes chegam sozinhas.</p>
      <form className="gn-stack gn-stack--s" onSubmit={(e) => { e.preventDefault(); send.mutate(); }}>
        <ChoiceList name="carta-gato" legend="Gato" value={catSlug} onChange={setCatSlug} options={cats.map((c) => ({ value: c, label: due.has(c) ? `${c} (espera notícias)` : c }))} />
        <TextArea id="carta-texto" label="Novidade" hint="Duas ou três frases chegam: como está, o que fez, uma coisa de que gosta." value={text} onChange={(e) => setText(e.target.value)} />
        <SinglePhoto label="Fotografia (opcional)" value={photo} onChange={setPhoto} previews={LETTER_PREVIEWS} withFocus={false} />
        <AuthorField id="carta-autor" />
        <div className="action-row">
          <Button type="submit" disabled={send.isPending || !author || text.trim().length < 10}>{send.isPending ? "A enviar…" : "Enviar aos padrinhos"}</Button>
        </div>
      </form>
      {send.data ? <Notice tone="success" title="Enviada">Chegou a {send.data.sponsors === 1 ? "1 padrinho" : `${send.data.sponsors} padrinhos`} (por email a {send.data.emailed}).</Notice> : null}
      {send.error ? <Notice tone="error" title="Não foi enviada">{errorMessage(send.error)}</Notice> : null}
    </section>
  );
}
