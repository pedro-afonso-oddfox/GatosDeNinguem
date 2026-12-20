import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MAX_NOTE_PHOTOS, noteUrgencies, noteUrgencyLabel, plain, proposeUpdates, type NoteUrgency } from "@gn/domain";
import { AnimatedLogo, Button, Notice, TextArea } from "@gn/ui";
import { errorMessage, useApi } from "../lib/api";
import { looksLikeChat } from "../lib/conversa";
import { useAuthor, useTeam } from "../lib/equipa";
import { forgetShared, readShared, type Shared } from "../lib/partilha";
import { preparePhoto } from "../lib/photos";
import { WhatsAppPage } from "./WhatsAppPage";

/**
 * Where "Partilhar › Gestão GN" lands (Android). A message or photos from WhatsApp become a comment in a cat's file,
 * with the cat and the importance already guessed; a whole exported conversation opens the import (gestores).
 * `read` is replaceable in tests.
 */
export function PartilhadoPage({ read = readShared }: { read?: () => Promise<Shared | null> }) {
  const [shared, setShared] = useState<Shared | null>();
  useEffect(() => { void read().then(setShared).catch(() => setShared(null)); }, [read]);
  const { isGestor } = useTeam();

  if (shared === undefined) return <AnimatedLogo variant="loader" size={110} />;
  if (!shared || (!shared.text && !shared.files.length)) {
    return (
      <div className="gn-stack">
        <h1>Nada para registar</h1>
        <p>Para trazer uma mensagem do WhatsApp: carregue na mensagem ou na fotografia, toque em <strong>Partilhar</strong> e escolha <strong>Gestão GN</strong>.</p>
        <div><Button href="/">Voltar a Hoje</Button></div>
      </div>
    );
  }
  const chat = shared.files.find(looksLikeChat);
  if (chat) {
    if (!isGestor) return <Notice tone="info" title="Só os gestores importam conversas inteiras"><p>Partilhe só a mensagem ou a fotografia, ou peça a um gestor para importar a conversa.</p></Notice>;
    return <WhatsAppPage initialFile={chat} />;
  }
  return <ShareToNote shared={shared} />;
}

function ShareToNote({ shared }: { shared: Shared }) {
  const api = useApi();
  const qc = useQueryClient();
  const [author] = useAuthor();
  const shelter = useQuery({ queryKey: ["shelter"], queryFn: () => api.shelter() });
  const photos = shared.files.filter((f) => f.type.startsWith("image/")).slice(0, MAX_NOTE_PHOTOS);
  const previews = useMemo(() => (typeof URL.createObjectURL === "function" ? photos.map((f) => URL.createObjectURL(f)) : []), [photos]);
  // WhatsApp shares a message as "texto" or, from some phones, "[20/12 09:15] Maria: texto": keep only the words.
  const cleaned = shared.text.replace(/^\[[^\]]+\]\s*[^:]{1,40}:\s*/, "");
  const guess = useMemo(() => {
    if (!shelter.data) return undefined;
    const msg = { date: "2000-01-01", time: "00:00", author: "", text: cleaned, attachments: [], key: "0000000000000000" };
    return proposeUpdates([msg], { cats: shelter.data.map((r) => r.cat), stock: [] }).find((p) => p.kind === "nota");
  }, [shelter.data, cleaned]);
  const [catId, setCatId] = useState<string>();
  const [urgency, setUrgency] = useState<NoteUrgency>();
  const [text, setText] = useState(cleaned);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState<string>();

  if (shelter.isPending) return <AnimatedLogo variant="loader" size={110} />;
  if (shelter.isError) return <Notice tone="error" title="Não foi possível abrir os gatos">{errorMessage(shelter.error)}</Notice>;
  const cats = shelter.data.map((r) => r.cat).sort((a, b) => a.name.localeCompare(b.name, "pt"));
  const chosen = catId ?? guess?.catId ?? "";
  const level = urgency ?? guess?.urgency ?? "normal";

  if (saved) {
    return (
      <div className="gn-stack">
        <Notice tone="success" title="Ficou registado">Na ficha de {saved}. {level === "normal" ? "" : "A equipa vê-o em destaque."}</Notice>
        <div className="action-row"><Button href={`/cuidados/${chosen}`}>Abrir a ficha</Button><Button href="/" variant="secondary">Voltar a Hoje</Button></div>
      </div>
    );
  }

  async function save() {
    setBusy(true); setError(undefined);
    try {
      if (!chosen) throw new Error("Escolha o gato.");
      if (plain(text).length < 2 && !photos.length) throw new Error("Escreva o que se passa.");
      const urls: string[] = [];
      for (const f of photos) urls.push((await api.uploadPhoto(await preparePhoto(f))).url);
      await api.addNote({ catId: chosen, text: text.trim().length >= 2 ? text.trim() : "Fotografia partilhada do WhatsApp", urgency: level, photos: urls.length ? urls : undefined }, author!);
      await forgetShared();
      void qc.invalidateQueries({ queryKey: ["care-alerts"] });
      setSaved(cats.find((c) => c.id === chosen)?.name ?? "gato");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="gn-stack gn-stack--l">
      <h1>Registar no gatil</h1>
      <p className="gn-lead">Chegou do WhatsApp. Confirme o gato e carregue em Guardar.</p>
      {previews.length ? <div className="wa-msg__fotos">{previews.map((src, i) => <img key={src} src={src} alt={`Fotografia partilhada ${i + 1}`} />)}</div> : null}
      <div className="gn-field">
        <label className="gn-field__label" htmlFor="partilha-gato">Gato</label>
        <select id="partilha-gato" className="gn-input" value={chosen} onChange={(e) => setCatId(e.target.value)}>
          <option value="">Escolha…</option>
          {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      <TextArea id="partilha-texto" label="O que se passa" value={text} onChange={(e) => setText(e.target.value)} rows={4} />
      <div className="gn-field">
        <label className="gn-field__label" htmlFor="partilha-urg">Importância</label>
        <select id="partilha-urg" className="gn-input" value={level} onChange={(e) => setUrgency(e.target.value as NoteUrgency)}>
          {noteUrgencies.map((u) => <option key={u} value={u}>{noteUrgencyLabel[u]}{u === "urgente" ? " (avisa já toda a gente)" : ""}</option>)}
        </select>
      </div>
      {error ? <Notice tone="error" title="Não foi possível guardar">{error}</Notice> : null}
      <div className="action-row">
        <Button onClick={() => void save()} disabled={busy}>{busy ? "A guardar…" : "Guardar"}</Button>
        <Button href="/" variant="quiet" onClick={() => void forgetShared()}>Cancelar</Button>
      </div>
    </div>
  );
}
