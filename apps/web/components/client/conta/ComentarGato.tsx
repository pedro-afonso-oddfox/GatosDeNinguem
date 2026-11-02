"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  MAX_NOTE_PHOTOS,
  lisbonNow,
  noteSeenAt,
  noteUrgency,
  noteUrgencyHint,
  noteUrgencyLabel,
  noteUrgencies,
  shelterAreaLabel,
  shelterAreas,
  timeAgo,
  type CommentCat,
  type NoteUrgency,
  type ShelterArea,
  type TeamNote,
  type VisitNote,
} from "@gn/domain";
import { Badge, Button, ChoiceList, Modal, Notice, TextArea, useModalHistory } from "@gn/ui";
import { cuidadosClient } from "@/lib/cuidados";

type Act = (run: () => Promise<{ ok: boolean; message?: string }>, done: string) => Promise<boolean>;

const dayShort = new Intl.DateTimeFormat("pt-PT", { day: "numeric", month: "short", timeZone: "UTC" });
const seenLabel = (n: Pick<VisitNote, "date" | "time" | "createdAt">) => {
  const { date, time } = noteSeenAt(n);
  return { date: dayShort.format(new Date(`${date}T12:00:00Z`)), time };
};
const urgencyTone: Record<NoteUrgency, "neutral" | "warning" | "error"> = { normal: "neutral", importante: "warning", urgente: "error" };

/** "Comentar" opens this window: the cat, where it is, when, what was seen, how urgent, and photos. */
export function useCommentWindow() {
  const modal = useModalHistory();
  const [catId, setCatId] = useState<string>();
  return { open: modal.open, hide: modal.hide, catId, showFor: (id?: string) => { setCatId(id); modal.show(); } };
}

export function CommentWindow({ open, onClose, cats, catId, me, act }: { open: boolean; onClose: () => void; cats: CommentCat[]; catId?: string; me: string | null; act: Act }) {
  return (
    <Modal open={open} onClose={onClose} title="Comentar um gato" intro={me ? <p>Comentado por <strong>{me}</strong>.</p> : undefined}>
      <CommentForm cats={cats} catId={catId} act={act} onDone={onClose} />
    </Modal>
  );
}

type Upload = { key: string; name: string; url?: string; error?: string };

function CommentForm({ cats, catId: initialCat, act, onDone }: { cats: CommentCat[]; catId?: string; act: Act; onDone: () => void }) {
  const client = cuidadosClient();
  const now = lisbonNow(new Date());
  const areaOf = (id: string | undefined) => cats.find((c) => c.id === id)?.area ?? "";
  const [catId, setCatId] = useState(initialCat ?? "");
  const [area, setArea] = useState<ShelterArea | "">(areaOf(initialCat));
  const [date, setDate] = useState(now.date);
  const [time, setTime] = useState(now.time);
  const [text, setText] = useState("");
  const [urgency, setUrgency] = useState<NoteUrgency>("normal");
  const [photos, setPhotos] = useState<Upload[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const uploading = photos.some((p) => !p.url && !p.error);
  const cat = cats.find((c) => c.id === catId);

  function chooseCat(id: string) {
    setCatId(id);
    // The place follows the cat; it can still be changed if it was seen elsewhere.
    setArea(areaOf(id));
  }

  async function addFiles(files: FileList | null) {
    if (!files) return;
    const room = MAX_NOTE_PHOTOS - photos.filter((p) => !p.error).length;
    const picked = [...files].slice(0, Math.max(0, room));
    if (files.length > room) setErrors((e) => ({ ...e, photos: `No máximo ${MAX_NOTE_PHOTOS} fotografias.` }));
    const added = picked.map((f, i) => ({ key: `${Date.now()}-${i}`, name: f.name }));
    setPhotos((list) => [...list, ...added]);
    await Promise.all(picked.map(async (file, i) => {
      const r = await client.uploadPhoto(file);
      setPhotos((list) => list.map((p) => (p.key === added[i]!.key ? (r.ok ? { ...p, url: r.url } : { ...p, error: r.message }) : p)));
    }));
    if (fileRef.current) fileRef.current.value = "";
  }

  async function send(e: FormEvent) {
    e.preventDefault();
    const problems: Record<string, string> = {};
    if (!catId) problems.catId = "Escolha o gato";
    if (text.trim().length < 2) problems.text = "Escreva o comentário";
    if (!date || !time) problems.date = "Indique a data e a hora";
    setErrors(problems);
    if (Object.keys(problems).length > 0 || uploading) return;
    setSending(true);
    const name = cat?.name ?? "o gato";
    const done = urgency === "urgente" ? `Comentário urgente sobre ${name} enviado a todos os voluntários.` : `Comentário sobre ${name} guardado. Obrigado!`;
    const okay = await act(
      () => client.addNote({ catId, text, urgency, area: area || undefined, date, time, photos: photos.flatMap((p) => (p.url ? [p.url] : [])) }),
      done,
    );
    setSending(false);
    if (okay) onDone();
  }

  return (
    <form className="gn-stack gn-stack--m comentar" onSubmit={send} noValidate>
      <div className={errors.catId ? "gn-field gn-field--error" : "gn-field"}>
        <label htmlFor="comentar-gato" className="gn-field__label">Gato</label>
        <select id="comentar-gato" className="gn-input" value={catId} onChange={(e) => chooseCat(e.target.value)} aria-invalid={errors.catId ? true : undefined} aria-describedby={errors.catId ? "comentar-gato-error" : undefined}>
          <option value="">Escolha o gato…</option>
          {cats.map((c) => <option key={c.id} value={c.id}>{c.name}{c.area ? ` (${shelterAreaLabel[c.area]})` : ""}</option>)}
        </select>
        {errors.catId ? <p id="comentar-gato-error" className="gn-field__error">{errors.catId}</p> : null}
      </div>
      <div className="gn-field">
        <label htmlFor="comentar-sitio" className="gn-field__label">Contentor</label>
        <p id="comentar-sitio-hint" className="gn-field__hint">Preenchido com o sítio onde o gato está. Mude se o viu noutro lado.</p>
        <select id="comentar-sitio" className="gn-input" value={area} onChange={(e) => setArea(e.target.value as ShelterArea | "")} aria-describedby="comentar-sitio-hint">
          <option value="">Não sei</option>
          {shelterAreas.map((a) => <option key={a} value={a}>{shelterAreaLabel[a]}</option>)}
        </select>
      </div>
      <div className="comentar__quando">
        <div className={errors.date ? "gn-field gn-field--error" : "gn-field"}>
          <label htmlFor="comentar-data" className="gn-field__label">Data</label>
          <input id="comentar-data" type="date" className="gn-input" value={date} max={now.date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="gn-field">
          <label htmlFor="comentar-hora" className="gn-field__label">Hora</label>
          <input id="comentar-hora" type="time" className="gn-input" value={time} onChange={(e) => setTime(e.target.value)} />
        </div>
        {errors.date ? <p className="gn-field__error comentar__erro-quando">{errors.date}</p> : null}
      </div>
      <TextArea id="comentar-texto" label="Comentário" hint="Por exemplo: comeu tudo, está a coxear, não quis a medicação, vomitou." rows={4} value={text} onChange={(e) => setText(e.target.value)} error={errors.text} />
      <ChoiceList name="comentar-urgencia" legend="Nível de urgência" value={urgency} onChange={setUrgency}
        options={noteUrgencies.map((u) => ({ value: u, label: noteUrgencyLabel[u], hint: noteUrgencyHint[u] }))} />
      <div className="gn-field">
        <p className="gn-field__label" id="comentar-fotos-rotulo">Fotografias (opcional)</p>
        <p className="gn-field__hint">Até {MAX_NOTE_PHOTOS}. Pode tirar agora ou escolher da galeria.</p>
        {photos.length > 0 ? (
          <ul className="comentar__fotos" aria-labelledby="comentar-fotos-rotulo">
            {photos.map((p) => (
              <li key={p.key}>
                {p.url ? <img src={p.url} alt={`Fotografia ${p.name}`} /> : <span className="comentar__foto-estado">{p.error ? "Falhou" : "A enviar…"}</span>}
                {p.error ? <span className="small">{p.error}</span> : null}
                <button type="button" className="comentar__tirar" onClick={() => setPhotos((l) => l.filter((x) => x.key !== p.key))} aria-label={`Tirar a fotografia ${p.name}`}>✕</button>
              </li>
            ))}
          </ul>
        ) : null}
        {photos.filter((p) => !p.error).length < MAX_NOTE_PHOTOS ? (
          <label className="gn-btn gn-btn--secondary comentar__escolher">
            <input ref={fileRef} type="file" accept="image/*" multiple className="gn-sr-only" onChange={(e) => void addFiles(e.target.files)} />
            <span>📷 Adicionar fotografias</span>
          </label>
        ) : null}
        {errors.photos ? <p className="gn-field__error">{errors.photos}</p> : null}
      </div>
      {urgency === "urgente" ? <Notice tone="warning" title="Vai avisar já todos os voluntários">Use para o que não pode esperar pelo próximo turno.</Notice> : null}
      <div className="action-row">
        <Button type="submit" variant={urgency === "urgente" ? "urgent" : "primary"} disabled={sending || uploading}>{uploading ? "A enviar fotografias…" : urgency === "urgente" ? "Enviar comentário urgente" : "Guardar comentário"}</Button>
      </div>
    </form>
  );
}

/** One comment: which cat, where, when, who, how urgent, what was seen, and its photos. */
export function NoteCard({ note, catName }: { note: VisitNote; catName?: string }) {
  const u = noteUrgency(note);
  const seen = seenLabel(note);
  return (
    <article className={`comentario comentario--${u}`}>
      <div className="comentario__topo">
        {catName ? <strong>{catName}</strong> : null}
        {u !== "normal" ? <Badge tone={urgencyTone[u]}>{noteUrgencyLabel[u]}</Badge> : null}
        {note.area ? <span className="loc">{shelterAreaLabel[note.area]}</span> : null}
      </div>
      <p>{note.text}</p>
      {note.photos?.length ? (
        <ul className="comentario__fotos">
          {note.photos.map((url, i) => (
            <li key={url}><a href={url} target="_blank" rel="noopener"><img src={url} alt={`Fotografia ${i + 1}${catName ? ` de ${catName}` : ""}`} loading="lazy" /></a></li>
          ))}
        </ul>
      ) : null}
      <p className="small muted">{note.by.name} · <time dateTime={`${noteSeenAt(note).date}T${seen.time}`}>{seen.date}, {seen.time}</time>{note.createdAt ? <span className="gn-sr-only"> (escrito {timeAgo(note.createdAt)})</span> : null}</p>
    </article>
  );
}

/** The team's comments of the last week, about every cat. */
export function TeamComments({ notes, canComment, onComment }: { notes: TeamNote[]; canComment: boolean; onComment: () => void }) {
  const [all, setAll] = useState(false);
  const shown = all ? notes : notes.slice(0, 5);
  useEffect(() => { setAll(false); }, [notes.length]);
  return (
    <section className="gn-stack gn-stack--m" aria-labelledby="gatil-comentarios">
      <h2 id="gatil-comentarios">Comentários sobre os gatos</h2>
      {canComment ? (
        <>
          <p className="small muted">Viu alguma coisa num gato, com ou sem medicação? Deixe aqui, com fotografias se ajudar.</p>
          <div className="action-row"><Button onClick={onComment}>Comentar um gato</Button></div>
        </>
      ) : <p className="small muted">No dia do seu turno pode comentar qualquer gato.</p>}
      {notes.length === 0 ? <p>Ainda não há comentários esta semana.</p> : (
        <ul className="gatil__lista">
          {shown.map((n) => <li key={n.id}><NoteCard note={n} catName={n.catName} /></li>)}
        </ul>
      )}
      {notes.length > shown.length ? <div className="action-row"><Button variant="quiet" onClick={() => setAll(true)}>Ver todos ({notes.length})</Button></div> : null}
    </section>
  );
}
