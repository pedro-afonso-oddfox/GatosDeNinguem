import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  appealAskLabel,
  appealAskSchema,
  appealCategory,
  appealCta,
  appealKindLabel,
  appealKindSchema,
  appealTrigger,
  defaultAppealAsks,
  isOpenAppeal,
  type AppealAsk,
  type AppealKind,
  type Post,
} from "@gn/domain";
import { Badge, Button, Checkbox, ChoiceList, Notice, TextArea, TextField } from "@gn/ui";
import { errorMessage, useApi } from "../lib/api";
import { addDays, dayLabel, lisbonDate, lisbonToUtc, timeLabel } from "../lib/dates";
import { photoSrc, preparePhoto } from "../lib/photos";
import { slugify } from "../lib/slug";

const kinds = appealKindSchema.options;
const asks = appealAskSchema.options;
const kindHint: Record<AppealKind, string> = {
  "emergencia-veterinaria": "Um gato precisa de tratamento urgente: pede donativos, padrinhos ou família temporária.",
  "falta-recursos": "Falta ração, areia, medicamentos ou dinheiro no gatil.",
  "voluntarios-limpeza": "Precisam de mãos para limpar o gatil.",
};

type AppealPost = Post & { appeal: NonNullable<Post["appeal"]> };

/**
 * Help requests: a vet emergency, the shelter running short of something, or volunteers needed for cleaning.
 * Each one is a news post on the site and goes out on the social networks from its first day, again every few
 * days, until its last day or until it is marked resolved.
 */
export function AppealsPanel() {
  const api = useApi();
  const qc = useQueryClient();
  const posts = useQuery({ queryKey: ["posts"], queryFn: () => api.posts() });
  const [editing, setEditing] = useState<string | "novo">();
  const now = new Date();
  const appeals = (posts.data ?? []).filter((p): p is AppealPost => !!p.appeal).sort((a, b) => b.appeal.startsAt.localeCompare(a.appeal.startsAt));
  const open = appeals.filter((p) => isOpenAppeal(p, now));
  const closed = appeals.filter((p) => !isOpenAppeal(p, now)).slice(0, 10);
  const resolve = useMutation({
    mutationFn: (p: AppealPost) => api.updatePost(p.id, { appeal: { ...p.appeal, resolvedAt: new Date().toISOString() } }),
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: ["posts"] }), qc.invalidateQueries({ queryKey: ["promotions"] })]),
  });

  const item = (p: AppealPost) => (
    <li key={p.id} className="shift">
      <div className="shift__head">
        <p className="shift__title">{p.title}</p>
        <span className="badges">
          <Badge tone={p.appeal.kind === "emergencia-veterinaria" ? "error" : "warning"}>{appealKindLabel[p.appeal.kind]}</Badge>
          {p.appeal.resolvedAt ? <Badge tone="success">Resolvido</Badge> : !isOpenAppeal(p, now) ? <Badge tone="neutral">Terminou</Badge> : null}
        </span>
      </div>
      <p className="small">{p.summary}</p>
      <p className="small muted">
        {new Date(p.appeal.startsAt) > now ? `Começa ${dayLabel(p.appeal.startsAt)}, às ${timeLabel(p.appeal.startsAt)}` : `Desde ${dayLabel(p.appeal.startsAt)}`}
        {p.appeal.everyDays ? `, repete de ${p.appeal.everyDays} em ${p.appeal.everyDays} dias` : ", sai uma vez"}
        {p.appeal.until ? ` até ${dayLabel(p.appeal.until)}` : p.appeal.everyDays ? " até ser resolvido" : ""}.
      </p>
      <div className="row-actions">
        <Button variant="secondary" onClick={() => setEditing(editing === p.id ? undefined : p.id)} aria-expanded={editing === p.id}>{editing === p.id ? "Fechar" : "Editar"}<span className="gn-sr-only"> {p.title}</span></Button>
        {isOpenAppeal(p, now) ? <Button variant="quiet" onClick={() => resolve.mutate(p)} disabled={resolve.isPending}>Marcar como resolvido<span className="gn-sr-only">: {p.title}</span></Button> : null}
        <a className="small" href={`/promocao`}>Ver na agenda</a>
      </div>
      {editing === p.id ? <AppealForm post={p} onDone={() => setEditing(undefined)} /> : null}
    </li>
  );

  return (
    <div className="gn-stack gn-stack--l">
      <div className="gn-stack gn-stack--s">
        <p className="gn-lead">Quando há uma emergência veterinária, falta alguma coisa no gatil ou precisam de voluntários para limpar, crie aqui o pedido. Fica nas notícias do site e sai nas redes sociais logo no primeiro dia e de novo de tantos em tantos dias, até ao último dia ou até o marcar como resolvido.</p>
      </div>
      {posts.isError ? <Notice tone="error" title="Não foi possível carregar">{errorMessage(posts.error)}</Notice> : null}
      {resolve.isError ? <Notice tone="error" title="Não foi possível marcar como resolvido">{errorMessage(resolve.error)}</Notice> : null}
      <div>
        <Button onClick={() => setEditing(editing === "novo" ? undefined : "novo")} aria-expanded={editing === "novo"}>{editing === "novo" ? "Fechar" : "Novo pedido de ajuda"}</Button>
      </div>
      {editing === "novo" ? <AppealForm onDone={() => setEditing(undefined)} /> : null}
      <section className="gn-stack gn-stack--s">
        <h2>A decorrer</h2>
        {open.length === 0 ? <p className="muted">Nenhum pedido a decorrer.</p> : <ul className="bo-list">{open.map(item)}</ul>}
      </section>
      {closed.length ? (
        <section className="gn-stack gn-stack--s">
          <h2>Anteriores</h2>
          <ul className="bo-list">{closed.map(item)}</ul>
        </section>
      ) : null}
    </div>
  );
}

function AppealForm({ post, onDone }: { post?: AppealPost; onDone: () => void }) {
  const api = useApi();
  const qc = useQueryClient();
  const rules = useQuery({ queryKey: ["social-rules"], queryFn: () => api.socialRules() });
  const cats = useQuery({ queryKey: ["cats"], queryFn: () => api.cats() });
  const a = post?.appeal;
  const today = lisbonDate(new Date().toISOString());
  const [kind, setKind] = useState<AppealKind>(a?.kind ?? "emergencia-veterinaria");
  const [title, setTitle] = useState(post?.title ?? "");
  const [summary, setSummary] = useState(post?.summary ?? "");
  const [body, setBody] = useState(post?.body ?? "");
  const [catId, setCatId] = useState(a?.catId ?? "");
  const [needs, setNeeds] = useState(a?.needs ?? "");
  const [when, setWhen] = useState(a?.when ?? "");
  const [chosen, setChosen] = useState<AppealAsk[]>(a?.asks ?? defaultAppealAsks["emergencia-veterinaria"]);
  const [photo, setPhoto] = useState(post?.photo?.url);
  const [day, setDay] = useState(a ? lisbonDate(a.startsAt) : today);
  const [time, setTime] = useState(a ? timeLabel(a.startsAt) : "");
  const [every, setEvery] = useState(a ? String(a.everyDays) : "");
  const [until, setUntil] = useState(a ? (a.until ? lisbonDate(a.until) : "") : addDays(today, 14));
  const [uploading, setUploading] = useState(false);
  const [photoError, setPhotoError] = useState<string>();
  const fileInput = useRef<HTMLInputElement>(null);
  const id = post ? `pedido-${post.id}` : "pedido-novo";

  // Until the manager types their own, the time and repeat period come from the trigger of this kind of request.
  const rule = rules.data?.[appealTrigger[kind]];
  const hour = time || rule?.hour || "12:00";
  const everyDays = every === "" ? (rule?.everyDays ?? 2) : Math.max(0, Math.round(Number(every) || 0));

  function pickKind(k: AppealKind) {
    setKind(k);
    if (!post) setChosen(defaultAppealAsks[k]);
  }

  async function upload(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    setPhotoError(undefined);
    setUploading(true);
    try {
      setPhoto((await api.uploadPhoto(await preparePhoto(file))).url);
    } catch (err) {
      setPhotoError(errorMessage(err));
    } finally {
      setUploading(false);
    }
  }

  const save = useMutation({
    mutationFn: async () => {
      if (!title.trim()) throw new Error("Escreva um título.");
      if (!summary.trim()) throw new Error("Escreva em poucas palavras o que se passa.");
      if (chosen.length === 0) throw new Error("Escolha pelo menos uma forma de ajudar.");
      const startsAt = lisbonToUtc(day, hour);
      const untilAt = until ? lisbonToUtc(until, "23:59") : undefined;
      if (untilAt && untilAt <= startsAt) throw new Error("O último dia tem de ser depois do primeiro.");
      const appeal = {
        kind, asks: chosen, startsAt, everyDays, until: untilAt,
        catId: kind === "emergencia-veterinaria" && catId ? catId : undefined,
        needs: kind === "falta-recursos" && needs.trim() ? needs.trim() : undefined,
        when: kind === "voluntarios-limpeza" && when.trim() ? when.trim() : undefined,
        resolvedAt: a?.resolvedAt,
      };
      const fields = {
        title: title.trim(), summary: summary.trim(), body: body.trim() || summary.trim(), category: appealCategory[kind], cta: appealCta[kind], appeal,
        photo: photo ? { url: photo, alt: title.trim() } : undefined,
      };
      if (post) return api.updatePost(post.id, fields);
      return api.createPost({ ...fields, slug: `${slugify(title)}-${day}`.slice(0, 80), publishedAt: new Date().toISOString(), seo: {} });
    },
    onSuccess: async () => {
      await Promise.all([qc.invalidateQueries({ queryKey: ["posts"] }), qc.invalidateQueries({ queryKey: ["promotions"] })]);
      onDone();
    },
  });

  const cat = cats.data?.find((c) => c.id === catId);
  const shownPhoto = photo ?? (kind === "emergencia-veterinaria" ? cat?.photos[0]?.url : undefined);

  return (
    <form className="gn-stack gn-stack--m bo-form" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <ChoiceList name={`${id}-tipo`} legend="Que tipo de pedido?" value={kind} onChange={pickKind} options={kinds.map((k) => ({ value: k, label: appealKindLabel[k], hint: kindHint[k] }))} />
      <TextField id={`${id}-titulo`} label="Título" hint="Curto e claro, por exemplo “O Tobias precisa de uma cirurgia”." value={title} onChange={(e) => setTitle(e.target.value)} recommended={{ min: 15, max: 80 }} />
      <TextArea id={`${id}-resumo`} label="O que se passa, em poucas palavras" hint="É o texto principal da publicação." rows={3} value={summary} onChange={(e) => setSummary(e.target.value)} recommended={{ min: 40, max: 240 }} />
      {kind === "emergencia-veterinaria" ? (
        <div className="gn-field">
          <label htmlFor={`${id}-gato`} className="gn-field__label">Gato (opcional)</label>
          <select id={`${id}-gato`} className="gn-input" value={catId} onChange={(e) => setCatId(e.target.value)}>
            <option value="">Nenhum em particular</option>
            {(cats.data ?? []).filter((c) => c.status !== "adotado").map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
      ) : null}
      {kind === "falta-recursos" ? <TextField id={`${id}-falta`} label="O que falta" hint="Por exemplo: areia aglomerante e ração húmida para gatinhos." value={needs} onChange={(e) => setNeeds(e.target.value)} /> : null}
      {kind === "voluntarios-limpeza" ? <TextField id={`${id}-quando`} label="Quando são precisos" hint="Por exemplo: sábado, das 10h às 13h." value={when} onChange={(e) => setWhen(e.target.value)} /> : null}
      <fieldset className="bo-fieldset">
        <legend>Como podem ajudar</legend>
        {asks.map((x) => <Checkbox key={x} id={`${id}-${x}`} label={appealAskLabel[x]} checked={chosen.includes(x)} onChange={(on) => setChosen((cs) => (on ? asks.filter((y) => y === x || cs.includes(y)) : cs.filter((y) => y !== x)))} />)}
      </fieldset>
      <TextArea id={`${id}-texto`} label="Mais detalhes para a notícia no site (opcional)" rows={5} value={body} onChange={(e) => setBody(e.target.value)} />

      <div className="gn-stack gn-stack--s">
        <p className="gn-field__label">Fotografia</p>
        {shownPhoto ? <img src={photoSrc(shownPhoto)} alt="" style={{ maxWidth: "16rem", borderRadius: "0.75rem" }} /> : <p className="small muted">Sem fotografia só sai a publicação no Facebook. Com fotografia sai também na Instagram e nas stories.</p>}
        {!photo && shownPhoto ? <p className="small muted">Usa a fotografia de {cat?.name}.</p> : null}
        <div>
          <input ref={fileInput} id={`${id}-foto`} className="gn-sr-only" type="file" accept="image/*" tabIndex={-1} aria-label="Fotografia do pedido" onChange={(e) => { void upload(e.target.files); e.target.value = ""; }} />
          <Button variant="secondary" onClick={() => fileInput.current?.click()} disabled={uploading}>{uploading ? "A carregar…" : photo ? "Trocar fotografia" : "Carregar fotografia"}</Button>
        </div>
        {photoError ? <Notice tone="error" title="A fotografia não foi carregada">{photoError}</Notice> : null}
      </div>

      <fieldset className="bo-fieldset">
        <legend>Nas redes sociais</legend>
        <TextField id={`${id}-dia`} label="Primeiro dia" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
        <TextField id={`${id}-hora`} label="Hora" type="time" value={hour} onChange={(e) => setTime(e.target.value)} />
        <TextField id={`${id}-repetir`} label="Repetir de quantos em quantos dias" hint="0 para sair só uma vez." type="number" inputMode="numeric" value={every === "" ? String(everyDays) : every} onChange={(e) => setEvery(e.target.value)} />
        <TextField id={`${id}-ate`} label="Último dia (opcional)" hint="Sem data, repete até marcar o pedido como resolvido." type="date" value={until} onChange={(e) => setUntil(e.target.value)} />
        {rule && !rule.on ? <Notice tone="warning" title="Este gatilho está desligado">Ligue “{appealKindLabel[kind]}” em Gatilhos para o pedido sair nas redes sociais. Aparece nas notícias do site à mesma.</Notice> : null}
      </fieldset>

      {save.isError ? <Notice tone="error" title="Não foi possível guardar">{errorMessage(save.error)}</Notice> : null}
      <div className="row-actions">
        <Button type="submit" disabled={save.isPending || uploading}>{post ? "Guardar alterações" : "Criar pedido"}</Button>
        <Button variant="quiet" onClick={onDone}>Cancelar</Button>
      </div>
    </form>
  );
}
