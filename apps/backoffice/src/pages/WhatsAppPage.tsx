import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  chatNoteText, finishingKeys, hasCages, MAX_NOTE_PHOTOS, messageMoment, newMessages, noteUrgencies, noteUrgencyLabel, parseWhatsAppChat, proposeUpdates,
  quantityLabel, shelterAreaLabel, shelterAreas,
  type ChatMessage, type ChatProposal, type NoteUrgency, type ShelterArea,
} from "@gn/domain";
import { AnimatedLogo, Badge, Button, Checkbox, Notice } from "@gn/ui";
import { errorMessage, useApi } from "../lib/api";
import { readChatFile } from "../lib/conversa";
import { useAuthor } from "../lib/equipa";
import { preparePhoto } from "../lib/photos";

type Loaded = { messages: ChatMessage[]; photos: Map<string, File>; fresh: ChatMessage[]; repeated: number };
type Outcome = "guardado" | "ignorado";

const kindLabel: Record<ChatProposal["kind"], string> = { nota: "Comentário na ficha", local: "Mudança de sítio", stock: "Stock" };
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
  const [loaded, setLoaded] = useState<Loaded>();
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string>();
  const [onlyTeam, setOnlyTeam] = useState(false);
  const [done, setDone] = useState<Record<string, Outcome>>({});
  const [finished, setFinished] = useState<{ saved: number; at?: string }>();
  const fileInput = useRef<HTMLInputElement>(null);

  const ready = shelter.data && stock.data && ledger.data;

  async function load(file: Blob) {
    setError(undefined); setFinished(undefined); setDone({}); setReading(true);
    try {
      const { text, photos } = await readChatFile(file);
      const messages = parseWhatsAppChat(text);
      if (!messages.length) throw new Error("Este ficheiro não parece uma conversa exportada do WhatsApp. No grupo, use «Exportar conversa».");
      const current = await qc.fetchQuery({ queryKey: ["chat-ledger"], queryFn: () => api.chatLedger(), staleTime: 0 });
      const { fresh, repeated } = newMessages(messages, current);
      setLoaded({ messages, photos, fresh, repeated });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setReading(false);
    }
  }

  // A conversation shared to the app from WhatsApp (Android) opens straight away.
  const started = useRef(false);
  useEffect(() => {
    if (initialFile && ready && !started.current) { started.current = true; void load(initialFile); }
  });

  const proposals = useMemo(() => {
    if (!loaded || !shelter.data || !stock.data) return [];
    const teamNames = (team.data ?? []).flatMap((m) => [m.name, m.phone ?? ""].filter(Boolean));
    return proposeUpdates(loaded.fresh, { cats: shelter.data.map((r) => r.cat), stock: stock.data, team: teamNames, onlyTeam });
  }, [loaded, shelter.data, stock.data, team.data, onlyTeam]);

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

  if (shelter.isError || stock.isError || ledger.isError) return <Notice tone="error" title="Não foi possível abrir esta página">{errorMessage(shelter.error ?? stock.error ?? ledger.error)}</Notice>;
  if (!ready) return <AnimatedLogo variant="loader" size={110} />;

  const open = proposals.filter((p) => !done[p.id]);
  const last = ledger.data.upTo ? dayTime({ date: ledger.data.upTo.slice(0, 10), time: ledger.data.upTo.slice(11) }) : undefined;

  return (
    <div className="gn-stack gn-stack--l">
      <h1>Importar do WhatsApp</h1>
      <p className="gn-lead">Traga para a gestão o que se diz no grupo do WhatsApp: gatos doentes, medicação, mudanças de sítio e o que está a acabar. Nada muda sem confirmar.</p>

      {finished ? (
        <Notice tone="success" title="Importação terminada">
          <p>{finished.saved === 1 ? "Guardou 1 atualização." : `Guardou ${finished.saved} atualizações.`} Da próxima vez, só aparecem as mensagens novas{finished.at ? ` (depois de ${dayTime({ date: finished.at.slice(0, 10), time: finished.at.slice(11) })})` : ""}.</p>
        </Notice>
      ) : null}

      {!loaded ? (
        <section className="bo-card gn-stack gn-stack--s" aria-labelledby="wa-escolher">
          <h2 id="wa-escolher">1. Escolha a conversa exportada</h2>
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
            <p>Avise o grupo de que as mensagens sobre os gatos passam a ficar registadas na gestão.</p>
          </details>
        </section>
      ) : (
        <>
          <section className="bo-card gn-stack gn-stack--s" aria-labelledby="wa-resumo">
            <h2 id="wa-resumo">2. O que encontrámos</h2>
            <p>
              A conversa tem {loaded.messages.length === 1 ? "1 mensagem" : `${loaded.messages.length} mensagens`}: <strong>{loaded.repeated === 1 ? "1 já importada" : `${loaded.repeated} já importadas`}</strong> e <strong>{loaded.fresh.length === 1 ? "1 nova" : `${loaded.fresh.length} novas`}</strong>.{" "}
              {proposals.length ? `Destas, ${proposals.length === 1 ? "1 pode atualizar" : `${proposals.length} podem atualizar`} a gestão.` : "Nenhuma fala de gatos ou do stock."}
            </p>
            <Checkbox id="wa-equipa" label="Só mensagens de pessoas com acesso à gestão" checked={onlyTeam} onChange={setOnlyTeam} />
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
                        } else {
                          await api.moveStock(edit.itemId, { reason: "contagem", amount: edit.count, note: `Do WhatsApp: ${p.message.author}, ${dayTime(p.message)}` }, author);
                          void qc.invalidateQueries({ queryKey: ["stock"] });
                        }
                        await settle(p, "guardado");
                      }}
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
              <Button onClick={() => void finish()}>Terminar importação</Button>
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
  | { kind: "stock"; itemId: string; count: number };

function ProposalCard({ proposal: p, outcome, photos, cats, stock, onSave, onIgnore }: {
  proposal: ChatProposal; outcome?: Outcome; photos: File[];
  cats: { id: string; name: string }[]; stock: { id: string; name: string; unit: import("@gn/domain").StockUnit }[];
  onSave: (edit: Edit) => Promise<void>; onIgnore: () => void;
}) {
  const [catId, setCatId] = useState(p.catId ?? "");
  const [urgency, setUrgency] = useState<NoteUrgency>(p.urgency ?? "normal");
  const [area, setArea] = useState<ShelterArea>(p.area ?? "paquito");
  const [inCage, setInCage] = useState(!!p.inCage);
  const [count, setCount] = useState(String(p.count ?? 0));
  const [withPhotos, setWithPhotos] = useState(true);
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

  async function save() {
    setBusy(true); setError(undefined);
    try {
      const n = Number(count.replace(",", "."));
      if (p.kind === "stock" && !(n >= 0)) throw new Error("Escreva quantos há agora.");
      if (p.kind !== "stock" && !catId) throw new Error("Escolha o gato.");
      await onSave(p.kind === "nota" ? { kind: "nota", catId, urgency, withPhotos } : p.kind === "local" ? { kind: "local", catId, area, inCage } : { kind: "stock", itemId: p.stockItemId!, count: n });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="wa-proposta" aria-labelledby={`${base}-t`}>
      <p className="wa-proposta__tipo"><Badge tone={p.urgency === "importante" ? "warning" : "neutral"}>{kindLabel[p.kind]}</Badge> <span id={`${base}-t`}>{p.why}</span></p>
      <blockquote className="wa-msg">
        <p className="wa-msg__quem"><strong>{p.message.author}</strong> · {dayTime(p.message)}</p>
        <p className="wa-msg__texto">{p.message.text}</p>
        {previews.length ? <div className="wa-msg__fotos">{previews.map((src, i) => <img key={src} src={src} alt={`Fotografia ${i + 1} enviada por ${p.message.author}`} />)}</div> : null}
      </blockquote>

      <div className="wa-campos">
        {p.kind !== "stock" ? (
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
      </div>

      {error ? <Notice tone="error" title="Não foi possível guardar">{error}</Notice> : null}
      <div className="wa-botoes">
        <Button onClick={() => void save()} disabled={busy}>{busy ? "A guardar…" : "Guardar"}</Button>
        <Button variant="secondary" onClick={onIgnore} disabled={busy}>Ignorar</Button>
      </div>
    </article>
  );
}
