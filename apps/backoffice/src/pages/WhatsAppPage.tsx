import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  chatNoteText, chatReadRequests, finishingKeys, fromTeam, hasCages, MAX_NOTE_PHOTOS, messageMoment, newMessages, noteUrgencies, noteUrgencyLabel, parseWhatsAppChat,
  proposalKindLabel, proposalsFromAi, proposeUpdates, quantityLabel, shelterAreaLabel, shelterAreas, shiftTypeLabel, shiftTypeSchema, statusLabel,
  type ChatMessage, type ChatProposal, type NoteUrgency, type ShelterArea, type ShiftType,
} from "@gn/domain";
import { AnimatedLogo, Badge, Button, Checkbox, Notice, TextField } from "@gn/ui";
import { AppealForm } from "../components/AppealsPanel";
import { errorMessage, useApi } from "../lib/api";
import { readChatFile } from "../lib/conversa";
import { addDays, lisbonDate, lisbonToUtc } from "../lib/dates";
import { useAuthor } from "../lib/equipa";
import { preparePhoto } from "../lib/photos";
import { CatForm } from "./GatosPage";

type Loaded = { messages: ChatMessage[]; photos: Map<string, File>; fresh: ChatMessage[]; repeated: number };
type Outcome = "guardado" | "ignorado";
/** The AI's reading of the new messages, part by part. Parts it could not read fall back to the word search. */
type AiReading = { parts: number; done: number; proposals: ChatProposal[]; failed: ChatMessage[] };

/** What a volunteer group should be told before its messages are read by AI (GDPR: information to the people concerned). */
export const AI_NOTICE = "Olá a todos! 🐾 Para não se perder nada sobre os gatos, a associação vai passar a trazer as mensagens deste grupo para a app de gestão do gatil (consultas, medicação, mudanças de sítio, stock, adoções e turnos). Para isso, as mensagens novas são lidas por um serviço de inteligência artificial (Claude, da empresa Anthropic), sem os nomes de quem escreve e sem números de telefone ou emails. Esse serviço não usa as mensagens para treinar a sua IA e nada fica registado sem um responsável da associação confirmar. Se não quiser que as suas mensagens sejam incluídas, diga-nos e deixamos de as importar. Obrigado!";
const dayTime = (m: Pick<ChatMessage, "date" | "time">) => { const [, mo, d] = m.date.split("-"); return `${d}/${mo} às ${m.time}`; };

/** Photos sent with a message, or on their own by the same person within three minutes of it. */
function photosFor(m: ChatMessage, all: ChatMessage[], files: Map<string, File>): File[] {
  const minutes = (x: ChatMessage) => new Date(`${messageMoment(x)}:00Z`).getTime() / 60_000;
  const near = all.filter((x) => x.author === m.author && Math.abs(minutes(x) - minutes(m)) <= 3 && (x === m || !x.text));
  return near.flatMap((x) => x.attachments).map((n) => files.get(n)).filter((f): f is File => !!f).slice(0, MAX_NOTE_PHOTOS);
}

/**
 * "Importar do WhatsApp": a gestor exports the team's group conversation and picks the file here. Only new messages
 * that talk about a cat, its health or the stock come up, each as a proposal to save or ignore. Nothing changes
 * until it is confirmed, and the same conversation can be imported again next time: what was dealt with stays out.
 */
export function WhatsAppPage({ initialFile }: { initialFile?: File }) {
  const api = useApi();
  const qc = useQueryClient();
  const [author] = useAuthor();
  const shelter = useQuery({ queryKey: ["shelter"], queryFn: () => api.shelter() });
  const stock = useQuery({ queryKey: ["stock"], queryFn: () => api.stockItems() });
  const team = useQuery({ queryKey: ["team"], queryFn: () => api.team() });
  const ledger = useQuery({ queryKey: ["chat-ledger"], queryFn: () => api.chatLedger() });
  const ai = useQuery({ queryKey: ["chat-ai"], queryFn: () => api.chatAi(), retry: false });
  const [aiRead, setAiReading] = useState<AiReading>();
  const [form, setForm] = useState<{ proposal: ChatProposal; kind: "gato" | "pedido"; photos?: { url: string; alt: string }[] }>();
  const [loaded, setLoaded] = useState<Loaded>();
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string>();
  const [onlyTeam, setOnlyTeam] = useState(false);
  const [done, setDone] = useState<Record<string, Outcome>>({});
  const [finished, setFinished] = useState<{ saved: number; at?: string }>();
  const fileInput = useRef<HTMLInputElement>(null);
  const lastFile = useRef<Blob | undefined>(undefined);
  const [since, setSince] = useState("");

  const ready = shelter.data && stock.data && ledger.data && !ai.isLoading;

  /**
   * Reads the file. With `from` (a day), the messages since that day are read again even if already imported:
   * for proposals ignored by mistake in an earlier import.
   */
  async function load(file: Blob, from?: string) {
    lastFile.current = file;
    setError(undefined); setFinished(undefined); setDone({}); setReading(true);
    try {
      const current = await qc.fetchQuery({ queryKey: ["chat-ledger"], queryFn: () => api.chatLedger(), staleTime: 0 });
      const pick = (all: ChatMessage[]) => {
        if (!from) return newMessages(all, current);
        const fresh = all.filter((m) => m.date >= from);
        return { fresh, repeated: all.length - fresh.length };
      };
      // Only the photos of messages not imported yet are opened: a big group's export has thousands.
      const { text, photos } = await readChatFile(file, { photosWanted: (t) => new Set(pick(parseWhatsAppChat(t)).fresh.flatMap((m) => m.attachments)) });
      const messages = parseWhatsAppChat(text);
      if (!messages.length) throw new Error("Este ficheiro não parece uma conversa exportada do WhatsApp. No grupo, use «Exportar conversa».");
      const { fresh, repeated } = pick(messages);
      setLoaded({ messages, photos, fresh, repeated });
      setAiReading(undefined);
      if (ai.data?.on && fresh.length) void readWithAi(fresh);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setReading(false);
    }
  }

  /** Sends the new messages to the AI part by part (pseudonymous, without contacts) and keeps what it proposes. */
  async function readWithAi(fresh: ChatMessage[]) {
    const today = lisbonDate(new Date().toISOString());
    const requests = chatReadRequests(fresh, today);
    let state: AiReading = { parts: requests.length, done: 0, proposals: [], failed: [] };
    setAiReading(state);
    const cats = (shelter.data ?? []).map((r) => r.cat);
    for (const request of requests) {
      const keys = new Set(request.messages.map((m) => m.key));
      const part = fresh.filter((m) => keys.has(m.key));
      try {
        const { items } = await api.readChat(request);
        state = { ...state, done: state.done + 1, proposals: [...state.proposals, ...proposalsFromAi(items, part, { cats, stock: stock.data ?? [] })] };
      } catch {
        state = { ...state, done: state.done + 1, failed: [...state.failed, ...part] };
      }
      setAiReading(state);
    }
  }

  // A conversation shared to the app from WhatsApp (Android) opens straight away.
  const started = useRef(false);
  useEffect(() => {
    if (initialFile && ready && !started.current) { started.current = true; void load(initialFile); }
  });

  const aiBusy = !!aiRead && aiRead.done < aiRead.parts;
  const proposals = useMemo(() => {
    if (!loaded || !shelter.data || !stock.data) return [];
    const teamNames = (team.data ?? []).flatMap((m) => [m.name, m.phone ?? ""].filter(Boolean));
    const ctx = { cats: shelter.data.map((r) => r.cat), stock: stock.data, team: teamNames, onlyTeam };
    if (!aiRead) return proposeUpdates(loaded.fresh, ctx);
    // With AI: what it proposed, plus the word search for any part it could not read.
    const all = [...aiRead.proposals, ...proposeUpdates(aiRead.failed, ctx)];
    return onlyTeam ? all.filter((p) => fromTeam(p.message.author, teamNames)) : all;
  }, [loaded, shelter.data, stock.data, team.data, onlyTeam, aiRead]);

  /** Once every proposal from a message is saved or ignored, the message is remembered as imported. */
  async function settle(p: ChatProposal, outcome: Outcome) {
    const next = { ...done, [p.id]: outcome };
    setDone(next);
    const siblings = proposals.filter((x) => x.message.key === p.message.key);
    if (siblings.every((x) => next[x.id])) await api.markChat({ keys: [p.message.key] }).catch(() => undefined);
  }

  async function finish() {
    if (!loaded) return;
    const saved = Object.values(done).filter((o) => o === "guardado").length;
    const update = finishingKeys(loaded.messages);
    await api.markChat({ ...update, keys: [...update.keys, ...proposals.filter((p) => done[p.id]).map((p) => p.message.key)] });
    void qc.invalidateQueries({ queryKey: ["chat-ledger"] });
    setFinished({ saved, at: update.upTo });
    setLoaded(undefined);
  }

  /** Saves a proposal that needs its own full form (a new cat, a help request). */
  async function openForm(p: ChatProposal) {
    if (p.kind === "gato-novo") {
      const photos: { url: string; alt: string }[] = [];
      for (const f of loaded ? photosFor(p.message, loaded.messages, loaded.photos) : []) {
        photos.push({ url: (await api.uploadPhoto(await preparePhoto(f))).url, alt: `${p.newCat?.name ?? "Gato"}, foto ${photos.length + 1}` });
      }
      setForm({ proposal: p, kind: "gato", photos });
    } else {
      setForm({ proposal: p, kind: "pedido" });
    }
  }

  if (form) {
    const p = form.proposal;
    const close = () => setForm(undefined);
    const fromChat = <Notice title="Rascunho feito a partir do WhatsApp"><p>Confirme e complete o que a mensagem diz. Nada fica guardado até carregar no botão no fim.</p><blockquote className="wa-msg"><p className="wa-msg__quem"><strong>{p.message.author}</strong> · {dayTime(p.message)}</p><p className="wa-msg__texto">{p.message.text}</p></blockquote></Notice>;
    if (form.kind === "gato") {
      const c = p.newCat ?? {};
      return <CatForm prefill={{ name: c.name ?? "", sex: c.sex, ageYears: c.ageYears, summary: c.summary ?? "", story: p.message.text, status: "a-recuperar", photos: form.photos ?? [] }} origin={{ title: "Gato novo do WhatsApp", notice: fromChat }} onClose={close} onSaved={() => settle(p, "guardado")} />;
    }
    const a = p.appeal;
    return (
      <div className="gn-stack gn-stack--m">
        <div><Button variant="quiet" onClick={close}>← Voltar às propostas</Button></div>
        <h1>Pedido de ajuda do WhatsApp</h1>
        {fromChat}
        <AppealForm draft={{ kind: a?.kind, title: a?.title, summary: a?.summary, catId: p.catId, needs: a?.needs, when: a?.when }} onDone={close} onSaved={() => settle(p, "guardado")} />
      </div>
    );
  }

  if (shelter.isError || stock.isError || ledger.isError) return <Notice tone="error" title="Não foi possível abrir esta página">{errorMessage(shelter.error ?? stock.error ?? ledger.error)}</Notice>;
  if (!ready) return <AnimatedLogo variant="loader" size={110} />;

  const open = proposals.filter((p) => !done[p.id]);
  const last = ledger.data.upTo ? dayTime({ date: ledger.data.upTo.slice(0, 10), time: ledger.data.upTo.slice(11) }) : undefined;

  return (
    <div className="gn-stack gn-stack--l">
      <h1>Importar do WhatsApp</h1>
      <p className="gn-lead">Traga para a gestão o que se diz no grupo do WhatsApp: gatos doentes, consultas, medicação, mudanças de sítio, o que está a acabar, adoções e turnos. Nada muda sem confirmar.</p>

      {finished ? (
        <Notice tone="success" title="Importação terminada">
          <p>{finished.saved === 1 ? "Guardou 1 atualização." : `Guardou ${finished.saved} atualizações.`} Da próxima vez, só aparecem as mensagens novas{finished.at ? ` (depois de ${dayTime({ date: finished.at.slice(0, 10), time: finished.at.slice(11) })})` : ""}.</p>
        </Notice>
      ) : null}

      {!loaded ? (
        <section className="bo-card gn-stack gn-stack--s" aria-labelledby="wa-escolher">
          <h2 id="wa-escolher">1. Escolha a conversa exportada</h2>
          {ai.data?.on ? (
            <p><Badge tone="success">Leitura com IA</Badge> As mensagens novas são lidas por IA ({ai.data.provider}), que propõe cada registo no sítio certo. Antes de saírem da app, os nomes de quem escreve são trocados por «Pessoa 1, 2…» e os telefones e emails ficam escondidos.</p>
          ) : (
            <p><Badge tone="neutral">Leitura simples</Badge> Sem a IA ligada, só apanha comentários sobre gatos que já existem, mudanças de sítio e stock.</p>
          )}
          {last ? <p>A última importação foi até <strong>{last}</strong>{ledger.data.lastImportBy ? `, por ${ledger.data.lastImportBy}` : ""}. Pode exportar a conversa inteira: o que já foi importado não volta a aparecer.</p> : <p>Ainda não importou nenhuma conversa.</p>}
          <div>
            <Button onClick={() => fileInput.current?.click()} disabled={reading}>{reading ? "A ler a conversa…" : "Escolher o ficheiro da conversa"}</Button>
          </div>
          <input ref={fileInput} className="gn-sr-only" type="file" accept=".txt,.zip,text/plain,application/zip" aria-label="Ficheiro da conversa" tabIndex={-1} onChange={(e) => { const f = e.target.files?.[0]; if (f) void load(f); e.target.value = ""; }} />
          {error ? <Notice tone="error" title="Não foi possível ler a conversa">{error}</Notice> : null}
          <details className="wa-como">
            <summary>Como exportar a conversa do grupo</summary>
            <p><strong>Android:</strong> abra o grupo, toque em <strong>⋮</strong> › <strong>Mais</strong> › <strong>Exportar conversa</strong> e escolha <strong>Incluir multimédia</strong> para trazer as fotos. Na lista de partilha, escolha <strong>Gestão GN</strong> (abre aqui sozinha) ou guarde o ficheiro.</p>
            <p><strong>iPhone:</strong> abra o grupo, toque no nome do grupo em cima › <strong>Exportar conversa</strong> › <strong>Anexar multimédia</strong> › <strong>Guardar em Ficheiros</strong>. Depois toque no botão acima e escolha esse ficheiro.</p>
            {ai.data?.on ? (
              <>
                <p><strong>Antes da primeira importação</strong>, avise o grupo. Pode copiar este aviso:</p>
                <blockquote className="wa-msg"><p className="wa-msg__texto">{AI_NOTICE}</p></blockquote>
                <div><Button variant="secondary" onClick={() => void navigator.clipboard?.writeText(AI_NOTICE)}>Copiar o aviso</Button></div>
              </>
            ) : <p>Avise o grupo de que as mensagens sobre os gatos passam a ficar registadas na gestão.</p>}
          </details>
        </section>
      ) : (
        <>
          <section className="bo-card gn-stack gn-stack--s" aria-labelledby="wa-resumo">
            <h2 id="wa-resumo">2. O que encontrámos</h2>
            <p>
              A conversa tem {loaded.messages.length === 1 ? "1 mensagem" : `${loaded.messages.length} mensagens`}: <strong>{loaded.repeated === 1 ? "1 já importada" : `${loaded.repeated} já importadas`}</strong> e <strong>{loaded.fresh.length === 1 ? "1 nova" : `${loaded.fresh.length} novas`}</strong>.{" "}
              {aiBusy ? null : proposals.length ? `Destas, saíram ${proposals.length === 1 ? "1 proposta" : `${proposals.length} propostas`} para a gestão.` : "Nenhuma traz nada para registar."}
            </p>
            {aiBusy ? <p role="status"><AnimatedLogo variant="loader" size={40} /> A IA está a ler as mensagens novas{aiRead!.parts > 1 ? ` (parte ${aiRead!.done + 1} de ${aiRead!.parts})` : ""}. Pode demorar um minuto.</p> : null}
            {aiRead && !aiBusy && aiRead.failed.length ? <Notice tone="warning" title="A IA não conseguiu ler tudo">{aiRead.failed.length === 1 ? "1 mensagem foi lida" : `${aiRead.failed.length} mensagens foram lidas`} só com a leitura simples. Pode importar a conversa outra vez mais tarde.</Notice> : null}
            <Checkbox id="wa-equipa" label="Só mensagens de pessoas com acesso à gestão" checked={onlyTeam} onChange={setOnlyTeam} />
            {loaded.repeated ? (
              <details className="gn-stack gn-stack--s">
                <summary>Ler outra vez mensagens já importadas</summary>
                <p>Se numa importação anterior alguma mensagem foi ignorada por engano, pode voltar a ler a conversa a partir de um dia. O que já foi registado antes pode aparecer outra vez: nesse caso, carregue em «Ignorar».</p>
                <TextField id="wa-desde" type="date" label="A partir do dia" value={since || defaultSince(loaded.messages)}
                  min={loaded.messages[0]?.date} max={loaded.messages.at(-1)?.date} onChange={(e) => setSince(e.target.value)} />
                <div>
                  <Button variant="secondary" disabled={reading || !lastFile.current} onClick={() => void load(lastFile.current!, since || defaultSince(loaded.messages))}>
                    {reading ? "A ler a conversa…" : "Ler outra vez desde este dia"}
                  </Button>
                </div>
              </details>
            ) : null}
          </section>

          {proposals.length ? (
            <section className="gn-stack" aria-labelledby="wa-propostas">
              <h2 id="wa-propostas">3. Confirme cada uma ({open.length} por ver)</h2>
              <ul className="wa-lista" aria-label="Propostas">
                {proposals.map((p) => (
                  <li key={p.id}>
                    <ProposalCard proposal={p} outcome={done[p.id]} photos={p.kind === "nota" ? photosFor(p.message, loaded.messages, loaded.photos) : []}
                      cats={shelter.data.map((r) => r.cat)} stock={stock.data}
                      onSave={async (edit) => {
                        if (edit.kind === "nota") {
                          const files = edit.withPhotos ? photosFor(p.message, loaded.messages, loaded.photos) : [];
                          const urls: string[] = [];
                          for (const f of files) urls.push((await api.uploadPhoto(await preparePhoto(f))).url);
                          await api.addNote({ catId: edit.catId, text: chatNoteText(p.message), urgency: edit.urgency, date: p.message.date, time: p.message.time, photos: urls.length ? urls : undefined }, author!);
                          void qc.invalidateQueries({ queryKey: ["care-alerts"] });
                        } else if (edit.kind === "local") {
                          const cage = edit.inCage && hasCages(edit.area);
                          await api.moveCat(edit.catId, { area: edit.area, spot: cage ? "jaula" : "solto", reason: `Do WhatsApp: ${p.message.author}, ${dayTime(p.message)}` }, author!);
                          void qc.invalidateQueries({ queryKey: ["shelter"] });
                        } else if (edit.kind === "stock") {
                          await api.moveStock(edit.itemId, { reason: "contagem", amount: edit.count, note: `Do WhatsApp: ${p.message.author}, ${dayTime(p.message)}` }, author);
                          void qc.invalidateQueries({ queryKey: ["stock"] });
                        } else if (edit.kind === "consulta") {
                          const startsAt = lisbonToUtc(edit.date, edit.time);
                          const made = await api.addAppointment({ catId: edit.catId, startsAt, clinic: edit.clinic, reason: edit.reason, notes: `Do WhatsApp: ${p.message.author}, ${dayTime(p.message)}`, needsTransport: edit.needsTransport }, author!);
                          // A visit that already happened is recorded as done, with what the message said.
                          if (startsAt < new Date().toISOString()) await api.updateAppointment(made.id, { status: "feita", outcome: p.message.text.slice(0, 500) }, author!);
                          void qc.invalidateQueries({ queryKey: ["care-alerts"] });
                        } else if (edit.kind === "medicacao") {
                          await api.addMedication({ catId: edit.catId, name: edit.name, dose: edit.dose, times: edit.times, withFood: edit.withFood, instructions: edit.instructions || undefined, startDate: edit.startDate, endDate: edit.days ? addDays(edit.startDate, edit.days - 1) : undefined }, author!);
                          void qc.invalidateQueries({ queryKey: ["shelter"] });
                        } else if (edit.kind === "adocao") {
                          await api.updateCat(edit.catId, { status: edit.status, ...(edit.status === "adotado" ? { adoptedAt: p.message.date } : {}) });
                          await api.addNote({ catId: edit.catId, text: chatNoteText(p.message), urgency: "normal", date: p.message.date, time: p.message.time }, author!);
                          void qc.invalidateQueries({ queryKey: ["cats"] });
                          void qc.invalidateQueries({ queryKey: ["shelter"] });
                        } else if (edit.kind === "turno") {
                          await api.createShift({ type: edit.type, title: edit.title, startsAt: lisbonToUtc(edit.date, edit.start), endsAt: lisbonToUtc(edit.date, edit.end), location: edit.place, capacity: edit.people, notes: `Do WhatsApp: ${p.message.author}, ${dayTime(p.message)}` });
                          void qc.invalidateQueries({ queryKey: ["shifts"] });
                        }
                        await settle(p, "guardado");
                      }}
                      onOpenForm={() => openForm(p)}
                      onIgnore={() => void settle(p, "ignorado")} />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section className="bo-card gn-stack gn-stack--s" aria-labelledby="wa-terminar">
            <h2 id="wa-terminar">{proposals.length ? "4." : "3."} Terminar</h2>
            <p>{open.length ? `Ainda há ${open.length === 1 ? "1 proposta por ver. Se terminar, fica ignorada" : `${open.length} propostas por ver. Se terminar, ficam ignoradas`}.` : "Já viu tudo."} Da próxima vez que importar a conversa, só aparece o que for escrito depois desta.</p>
            <div className="action-row">
              <Button onClick={() => void finish()} disabled={aiBusy}>Terminar importação</Button>
              <Button variant="quiet" onClick={() => setLoaded(undefined)}>Escolher outro ficheiro</Button>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

type Edit =
  | { kind: "nota"; catId: string; urgency: NoteUrgency; withPhotos: boolean }
  | { kind: "local"; catId: string; area: ShelterArea; inCage: boolean }
  | { kind: "stock"; itemId: string; count: number }
  | { kind: "consulta"; catId: string; date: string; time: string; clinic: string; reason: string; needsTransport: boolean }
  | { kind: "medicacao"; catId: string; name: string; dose: string; times: string[]; withFood: boolean; instructions: string; startDate: string; days?: number }
  | { kind: "adocao"; catId: string; status: "para-adocao" | "reservado" | "adotado" }
  | { kind: "turno"; type: ShiftType; title: string; date: string; start: string; end: string; people: number; place: string };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const HOUR = /^([01]\d|2[0-3]):[0-5]\d$/;
const needsCat = (k: ChatProposal["kind"]) => k === "nota" || k === "local" || k === "consulta" || k === "medicacao" || k === "adocao";
const addHours = (t: string, h: number) => { const [hh, mm] = t.split(":").map(Number); return `${String(Math.min(23, hh! + h)).padStart(2, "0")}:${String(mm).padStart(2, "0")}`; };

function ProposalCard({ proposal: p, outcome, photos, cats, stock, onSave, onIgnore, onOpenForm }: {
  proposal: ChatProposal; outcome?: Outcome; photos: File[];
  cats: { id: string; name: string }[]; stock: { id: string; name: string; unit: import("@gn/domain").StockUnit }[];
  onSave: (edit: Edit) => Promise<void>; onIgnore: () => void; onOpenForm: () => Promise<void>;
}) {
  const [catId, setCatId] = useState(p.catId ?? "");
  const [urgency, setUrgency] = useState<NoteUrgency>(p.urgency ?? "normal");
  const [area, setArea] = useState<ShelterArea>(p.area ?? "paquito");
  const [inCage, setInCage] = useState(!!p.inCage);
  const [count, setCount] = useState(String(p.count ?? 0));
  const [withPhotos, setWithPhotos] = useState(true);
  // Vet appointment.
  const [date, setDate] = useState(p.appointment?.date ?? p.shift?.date ?? "");
  const [time, setTime] = useState(p.appointment?.time ?? p.shift?.start ?? "");
  const [clinic, setClinic] = useState(p.appointment?.clinic ?? "");
  const [reason, setReason] = useState(p.appointment?.reason ?? "");
  const [transport, setTransport] = useState(false);
  // Treatment.
  const med = p.medication;
  const [medName, setMedName] = useState(med?.name ?? "");
  const [dose, setDose] = useState(med?.dose ?? "");
  const [times, setTimes] = useState(med?.times.join(", ") ?? "");
  const [startDate, setStartDate] = useState(med?.startDate ?? p.message.date);
  const [days, setDays] = useState(med?.days ? String(med.days) : "");
  const [withFood, setWithFood] = useState(!!med?.withFood);
  const [instructions, setInstructions] = useState(med?.instructions ?? "");
  // Adoption.
  const [status, setStatus] = useState(p.adoption?.status ?? "reservado");
  // Shift.
  const [shiftType, setShiftType] = useState<ShiftType>(p.shift?.type ?? "limpeza");
  const [title, setTitle] = useState(p.shift?.title ?? "");
  const [end, setEnd] = useState(p.shift?.end ?? "");
  const [people, setPeople] = useState(String(p.shift?.people ?? 1));
  const [place, setPlace] = useState(p.shift?.place ?? "Gatil");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const previews = useMemo(() => (typeof URL.createObjectURL === "function" ? photos.map((f) => URL.createObjectURL(f)) : []), [photos]);
  const base = `wa-${p.id.replace(/[^a-z0-9]/gi, "")}`;
  const item = stock.find((s) => s.id === p.stockItemId);

  if (outcome) {
    return (
      <article className="wa-proposta wa-proposta--feita">
        <p><Badge tone={outcome === "guardado" ? "success" : "neutral"}>{outcome === "guardado" ? "Guardado" : "Ignorado"}</Badge> {p.why}</p>
      </article>
    );
  }

  function edit(): Edit {
    if (needsCat(p.kind) && !catId) throw new Error("Escolha o gato.");
    switch (p.kind) {
      case "nota": return { kind: "nota", catId, urgency, withPhotos };
      case "local": return { kind: "local", catId, area, inCage };
      case "stock": {
        const n = Number(count.replace(",", "."));
        if (!(n >= 0)) throw new Error("Escreva quantos há agora.");
        return { kind: "stock", itemId: p.stockItemId!, count: n };
      }
      case "consulta":
        if (!DAY.test(date) || !HOUR.test(time)) throw new Error("Escolha o dia e a hora da consulta.");
        if (clinic.trim().length < 2) throw new Error("Escreva a clínica ou o veterinário.");
        if (reason.trim().length < 2) throw new Error("Escreva o motivo da consulta.");
        return { kind: "consulta", catId, date, time, clinic: clinic.trim(), reason: reason.trim(), needsTransport: transport };
      case "medicacao": {
        // "8h e 20h", "08:00, 20:00", "8, 20" all work.
        const list = times.split(/[,;\s]+/).filter((t) => t && t !== "e").map((t) => {
          const m = /^(\d{1,2})(?:[:hH](\d{2})?)?$/.exec(t);
          return m ? `${m[1]!.padStart(2, "0")}:${m[2] ?? "00"}` : t;
        });
        if (list.some((t) => !HOUR.test(t))) throw new Error("Escreva as horas assim: 08:00, 20:00.");
        if (medName.trim().length < 2) throw new Error("Escreva o medicamento.");
        if (!dose.trim()) throw new Error("Escreva a dose.");
        if (!DAY.test(startDate)) throw new Error("Escolha o primeiro dia.");
        const n = days ? Math.round(Number(days)) : undefined;
        if (n !== undefined && !(n >= 1)) throw new Error("Escreva quantos dias, ou deixe em branco.");
        return { kind: "medicacao", catId, name: medName.trim(), dose: dose.trim(), times: [...new Set(list)].sort(), withFood, instructions: instructions.trim(), startDate, days: n };
      }
      case "adocao": return { kind: "adocao", catId, status };
      case "turno": {
        if (!DAY.test(date) || !HOUR.test(time)) throw new Error("Escolha o dia e a hora de início.");
        const finish = HOUR.test(end) ? end : addHours(time, 2);
        if (finish <= time) throw new Error("A hora de fim tem de ser depois do início.");
        if (title.trim().length < 2) throw new Error("Dê um nome ao turno.");
        if (place.trim().length < 2) throw new Error("Escreva o local.");
        return { kind: "turno", type: shiftType, title: title.trim(), date, start: time, end: finish, people: Math.min(50, Math.max(1, Math.round(Number(people) || 1))), place: place.trim() };
      }
      default: throw new Error("Use o botão para abrir a ficha.");
    }
  }

  async function save() {
    setBusy(true); setError(undefined);
    try {
      if (p.kind === "gato-novo" || p.kind === "pedido-ajuda") await onOpenForm();
      else await onSave(edit());
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const field = (id: string, label: string, value: string, set: (v: string) => void, extra: { type?: string; hint?: string; inputMode?: "numeric" | "text" } = {}) => (
    <TextField id={`${base}-${id}`} label={label} value={value} onChange={(e) => set(e.target.value)} {...extra} />
  );
  const formKind = p.kind === "gato-novo" || p.kind === "pedido-ajuda";

  return (
    <article className="wa-proposta" aria-labelledby={`${base}-t`}>
      <p className="wa-proposta__tipo"><Badge tone={p.urgency === "importante" ? "warning" : "neutral"}>{proposalKindLabel[p.kind]}</Badge> <span id={`${base}-t`}>{p.why}</span></p>
      <blockquote className="wa-msg">
        <p className="wa-msg__quem"><strong>{p.message.author}</strong> · {dayTime(p.message)}</p>
        <p className="wa-msg__texto">{p.message.text}</p>
        {previews.length ? <div className="wa-msg__fotos">{previews.map((src, i) => <img key={src} src={src} alt={`Fotografia ${i + 1} enviada por ${p.message.author}`} />)}</div> : null}
      </blockquote>

      <div className="wa-campos">
        {needsCat(p.kind) ? (
          <div className="gn-field">
            <label className="gn-field__label" htmlFor={`${base}-gato`}>Gato</label>
            <select id={`${base}-gato`} className="gn-input" value={catId} onChange={(e) => setCatId(e.target.value)}>
              <option value="">Escolha…</option>
              {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
        ) : null}
        {p.kind === "nota" ? (
          <div className="gn-field">
            <label className="gn-field__label" htmlFor={`${base}-urg`}>Importância</label>
            <select id={`${base}-urg`} className="gn-input" value={urgency} onChange={(e) => setUrgency(e.target.value as NoteUrgency)}>
              {noteUrgencies.map((u) => <option key={u} value={u}>{noteUrgencyLabel[u]}{u === "urgente" ? " (avisa já toda a gente)" : ""}</option>)}
            </select>
          </div>
        ) : null}
        {p.kind === "nota" && photos.length ? <Checkbox id={`${base}-fotos`} label={photos.length === 1 ? "Juntar a fotografia" : `Juntar as ${photos.length} fotografias`} checked={withPhotos} onChange={setWithPhotos} /> : null}
        {p.kind === "local" ? (
          <>
            <div className="gn-field">
              <label className="gn-field__label" htmlFor={`${base}-sitio`}>Para onde</label>
              <select id={`${base}-sitio`} className="gn-input" value={area} onChange={(e) => setArea(e.target.value as ShelterArea)}>
                {shelterAreas.map((a) => <option key={a} value={a}>{shelterAreaLabel[a]}</option>)}
              </select>
            </div>
            {hasCages(area) ? <Checkbox id={`${base}-jaula`} label="Em jaula" checked={inCage} onChange={setInCage} /> : null}
          </>
        ) : null}
        {p.kind === "stock" ? (
          <div className="gn-field">
            <label className="gn-field__label" htmlFor={`${base}-qtd`}>Quanto há agora de {p.stockName}{item ? ` (${quantityLabel(2, item.unit).replace(/^2 /, "")})` : ""}</label>
            <input id={`${base}-qtd`} className="gn-input wa-qtd" inputMode="decimal" value={count} onChange={(e) => setCount(e.target.value)} />
          </div>
        ) : null}
        {p.kind === "consulta" ? (
          <>
            {field("dia", "Dia", date, setDate, { type: "date" })}
            {field("hora", "Hora", time, setTime, { type: "time" })}
            {field("clinica", "Clínica ou veterinário", clinic, setClinic)}
            {field("motivo", "Motivo", reason, setReason)}
            <Checkbox id={`${base}-transporte`} label="Precisa de alguém para levar o gato (abre um turno em Escalas)" checked={transport} onChange={setTransport} />
          </>
        ) : null}
        {p.kind === "medicacao" ? (
          <>
            {field("med", "Medicamento", medName, setMedName)}
            {field("dose", "Dose", dose, setDose, { hint: "Como o veterinário escreveu, por exemplo «1/2 comprimido»." })}
            {field("horas", "Horas das tomas", times, setTimes, { hint: "Por exemplo: 08:00, 20:00. Em branco: só quando for preciso." })}
            {field("inicio", "Primeiro dia", startDate, setStartDate, { type: "date" })}
            {field("dias", "Durante quantos dias", days, setDays, { inputMode: "numeric", hint: "Em branco se não tem fim marcado." })}
            <Checkbox id={`${base}-comida`} label="Dar com comida" checked={withFood} onChange={setWithFood} />
            {field("instr", "Outras indicações (opcional)", instructions, setInstructions)}
          </>
        ) : null}
        {p.kind === "adocao" ? (
          <div className="gn-field">
            <label className="gn-field__label" htmlFor={`${base}-estado`}>Fica</label>
            <select id={`${base}-estado`} className="gn-input" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
              {(["reservado", "adotado", "para-adocao"] as const).map((s) => <option key={s} value={s}>{statusLabel[s]}</option>)}
            </select>
          </div>
        ) : null}
        {p.kind === "turno" ? (
          <>
            <div className="gn-field">
              <label className="gn-field__label" htmlFor={`${base}-tipo`}>Tipo</label>
              <select id={`${base}-tipo`} className="gn-input" value={shiftType} onChange={(e) => setShiftType(e.target.value as ShiftType)}>
                {shiftTypeSchema.options.map((t) => <option key={t} value={t}>{shiftTypeLabel[t]}</option>)}
              </select>
            </div>
            {field("titulo", "Nome do turno", title, setTitle)}
            {field("dia", "Dia", date, setDate, { type: "date" })}
            {field("hora", "Começa às", time, setTime, { type: "time" })}
            {field("fim", "Acaba às", end, setEnd, { type: "time", hint: "Em branco: duas horas depois." })}
            {field("pessoas", "Quantas pessoas", people, setPeople, { inputMode: "numeric" })}
            {field("local", "Local", place, setPlace)}
          </>
        ) : null}
        {p.kind === "gato-novo" ? <p>{p.newCat?.name ? <>Abre a ficha de um gato novo, <strong>{p.newCat.name}</strong>, já preenchida com o que a mensagem diz.</> : "Abre a ficha de um gato novo, já preenchida com o que a mensagem diz."}{photos.length ? " As fotografias da mensagem vão junto." : ""}</p> : null}
        {p.kind === "pedido-ajuda" ? <p>Abre um pedido de ajuda já preenchido. Só sai no site e nas redes sociais depois de o rever e criar.</p> : null}
      </div>

      {error ? <Notice tone="error" title="Não foi possível guardar">{error}</Notice> : null}
      <div className="wa-botoes">
        <Button onClick={() => void save()} disabled={busy}>{busy ? (formKind ? "A abrir…" : "A guardar…") : p.kind === "gato-novo" ? "Abrir a ficha do gato" : p.kind === "pedido-ajuda" ? "Abrir o pedido de ajuda" : "Guardar"}</Button>
        <Button variant="secondary" onClick={onIgnore} disabled={busy}>Ignorar</Button>
      </div>
    </article>
  );
}

/** A week before the last message, but not before the first one. */
function defaultSince(messages: ChatMessage[]): string {
  const first = messages[0]?.date ?? "";
  const last = messages.at(-1)?.date ?? first;
  const week = addDays(last, -7);
  return week < first ? first : week;
}
