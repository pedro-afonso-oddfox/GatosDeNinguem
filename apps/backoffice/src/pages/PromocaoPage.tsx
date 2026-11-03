import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { channelProblem, eventWhen, promotionChannelLabel, promotionChannels, promotionEnd, promotionSourceLabel, promotionStatusLabel, SOCIAL_TEXT_MAX, type PromotionChannel, type PromotionStatus } from "@gn/domain";
import { Badge, Button, Checkbox, Notice, TextArea, TextField, type Tone } from "@gn/ui";
import { errorMessage, useApi, type PromotionView } from "../lib/api";
import { dayLabel, lisbonDate, lisbonToUtc, timeLabel } from "../lib/dates";
import { photoSrc, preparePhoto } from "../lib/photos";
import { AppealsPanel } from "../components/AppealsPanel";
import { SocialRulesPanel } from "../components/SocialRulesPanel";

const tone: Record<PromotionStatus, Tone> = { rascunho: "warning", aprovada: "info", "a-publicar": "info", publicada: "success", "com-erros": "error", cancelada: "neutral" };
const services: { name: string; channels: PromotionChannel[] }[] = [
  { name: "Facebook", channels: ["facebook-post", "facebook-story"] },
  { name: "Instagram", channels: ["instagram-post", "instagram-story"] },
  { name: "TikTok", channels: ["tiktok"] },
  { name: "email", channels: ["email"] },
];
const list_ = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names.at(-1)}` : names[0] ?? "");
const when = (iso: string) => `${dayLabel(iso)}, às ${timeLabel(iso)}`;

type Tab = "agenda" | "pedidos" | "gatilhos";
const tabs: [Tab, string][] = [["agenda", "Agenda"], ["pedidos", "Pedidos de ajuda"], ["gatilhos", "Gatilhos"]];

/**
 * Everything the site posts on the social networks: the agenda of publications (events, help requests,
 * the cat of the day…), the help requests managers create, and the triggers that decide what goes out when.
 */
export function PromocaoPage() {
  const [params, setParams] = useSearchParams();
  const tab = (tabs.find(([k]) => k === params.get("ver"))?.[0] ?? "agenda") as Tab;
  return (
    <div className="gn-stack gn-stack--m">
      <h1>Redes sociais</h1>
      <div className="tabs" role="tablist" aria-label="Redes sociais">
        {tabs.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} className="tabs__tab" onClick={() => setParams(key === "agenda" ? {} : { ver: key })}>{label}</button>
        ))}
      </div>
      {tab === "agenda" ? <Agenda /> : tab === "pedidos" ? <AppealsPanel /> : <SocialRulesPanel />}
    </div>
  );
}

/** Publications waiting for approval, scheduled and already out. The site writes them; a manager checks what the triggers do not approve on their own. */
function Agenda() {
  const api = useApi();
  const promotions = useQuery({ queryKey: ["promotions"], queryFn: () => api.promotions() });
  const channels = useQuery({ queryKey: ["promotion-channels"], queryFn: () => api.promotionChannels() });
  const [open, setOpen] = useState<string>();
  const list = promotions.data ?? [];
  const toReview = list.filter((p) => p.status === "rascunho");
  const scheduled = list.filter((p) => p.status === "aprovada" || p.status === "a-publicar");
  const failed = list.filter((p) => p.status === "com-erros");
  // Most recent first, and only the last few: the cat of the day adds one every day.
  const done = list.filter((p) => p.status === "publicada" || p.status === "cancelada").sort((a, b) => (b.lastPublishedAt ?? b.updatedAt).localeCompare(a.lastPublishedAt ?? a.updatedAt)).slice(0, 15);
  const notReady = new Set(channels.data?.filter((c) => !c.ready).map((c) => c.channel));
  const missing = services.filter((s) => s.channels.some((c) => notReady.has(c))).map((s) => s.name);

  const section = (title: string, items: PromotionView[], empty: string) => (
    <section className="gn-stack gn-stack--s">
      <h2>{title}</h2>
      {items.length === 0 ? <p className="muted">{empty}</p> : (
        <ul className="bo-list">
          {items.map((p) => <PromotionItem key={p.id} promotion={p} open={open === p.id} onToggle={() => setOpen(open === p.id ? undefined : p.id)} />)}
        </ul>
      )}
    </section>
  );

  return (
    <div className="gn-stack gn-stack--l">
      <p className="gn-lead">O que sai no Facebook, na Instagram e por email: o gato do dia, os gatos novos, os eventos e os pedidos de ajuda. O que precisar do seu OK aparece em “Por aprovar”.</p>
      <p className="small muted">Os eventos são as notícias do tipo Evento com dia e local, em <a href="/noticias">Notícias</a>. Quando e quantas vezes sai cada coisa escolhe-se em <a href="/promocao?ver=gatilhos">Gatilhos</a>.</p>
      {promotions.isError ? <Notice tone="error" title="Não foi possível carregar">{errorMessage(promotions.error)}</Notice> : null}
      {missing.length > 0 ? (
        <Notice tone="warning" title={`Por ligar: ${list_(missing)}`}>
          <p className="small">Pode aprovar à mesma. O que não estiver ligado no dia fica marcado para tentar de novo.</p>
        </Notice>
      ) : null}
      {failed.length ? section("Com erros", failed, "") : null}
      {section("Por aprovar", toReview, "Nada por aprovar.")}
      {section("Agendadas", scheduled, "Nenhuma publicação agendada.")}
      {done.length ? section("Já saíram", done, "") : null}
    </div>
  );
}

function PromotionItem({ promotion: p, open, onToggle }: { promotion: PromotionView; open: boolean; onToggle: () => void }) {
  const failed = Object.entries(p.results).filter(([, r]) => !r.ok);
  return (
    <li className="shift">
      <div className="shift__head">
        <p className="shift__title">{p.postTitle}</p>
        <span className="badges"><Badge tone="neutral">{promotionSourceLabel[p.source]}</Badge> <Badge tone={tone[p.status]}>{promotionStatusLabel[p.status]}</Badge></span>
      </div>
      {p.eventStartsAt ? <p className="small">Evento: {eventWhen({ startsAt: p.eventStartsAt })}</p> : null}
      {p.status === "rascunho" || p.status === "aprovada" ? <p className="small">{p.timesPublished > 0 ? "Volta a sair" : "Sai"} {when(p.scheduledFor)}</p> : null}
      {repeats(p) ? <p className="small muted">{repeats(p)}</p> : null}
      {p.lastPublishedAt ?? p.publishedAt ? <p className="small">{p.timesPublished > 1 ? `Já saiu ${p.timesPublished} vezes, a última ` : "Saiu "}{when((p.lastPublishedAt ?? p.publishedAt)!)}</p> : null}
      {p.note ? <p className="small"><strong>{p.note}</strong></p> : null}
      {failed.length && p.status === "com-erros" ? <p className="small">{failed.length === 1 ? "1 canal falhou" : `${failed.length} canais falharam`}: abra para ver porquê e tentar de novo.</p> : null}
      <div>
        <Button variant={p.status === "rascunho" ? "primary" : "secondary"} onClick={onToggle} aria-expanded={open}>
          {open ? "Fechar" : p.status === "rascunho" ? "Rever e aprovar" : "Ver"}<span className="gn-sr-only"> {p.postTitle}</span>
        </Button>
      </div>
      {open ? <PromotionEditor promotion={p} onDone={onToggle} /> : null}
    </li>
  );
}

/** "Repete de 3 em 3 dias até 15 de novembro" */
function repeats(p: PromotionView): string | undefined {
  if (!p.repeatEveryDays || p.status === "publicada" || p.status === "cancelada") return undefined;
  const every = p.repeatEveryDays === 1 ? "todos os dias" : `de ${p.repeatEveryDays} em ${p.repeatEveryDays} dias`;
  const end = promotionEnd(p);
  const until = p.source === "evento" ? "até ao dia do evento" : end ? `até ${dayLabel(end)}` : p.source === "apelo" ? "até ser resolvido" : undefined;
  return [`Repete ${every}`, until, p.maxTimes ? `(${p.maxTimes} vezes ao todo)` : undefined].filter(Boolean).join(" ");
}

function PromotionEditor({ promotion: p, onDone }: { promotion: PromotionView; onDone: () => void }) {
  const api = useApi();
  const qc = useQueryClient();
  const editable = p.status === "rascunho" || p.status === "aprovada";
  const [channels, setChannels] = useState<PromotionChannel[]>(p.channels);
  const [text, setText] = useState(p.text);
  const [imageUrl, setImageUrl] = useState(p.imageUrl);
  const [emailSubject, setEmailSubject] = useState(p.emailSubject);
  const [emailBody, setEmailBody] = useState(p.emailBody);
  const [day, setDay] = useState(lisbonDate(p.scheduledFor));
  const [time, setTime] = useState(timeLabel(p.scheduledFor));
  const [every, setEvery] = useState(String(p.repeatEveryDays ?? 0));
  const end = promotionEnd(p);
  const [untilDay, setUntilDay] = useState(p.source === "evento" || !p.until ? "" : lisbonDate(p.until));
  const [photoError, setPhotoError] = useState<string>();
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const id = `promo-${p.id}`;

  const refresh = () => qc.invalidateQueries({ queryKey: ["promotions"] });
  const save = () => api.editPromotion(p.id, {
    channels, text, imageUrl: imageUrl ?? null, emailSubject, emailBody, scheduledFor: lisbonToUtc(day, time),
    repeatEveryDays: Math.max(0, Math.round(Number(every) || 0)),
    ...(p.source === "evento" ? {} : { until: untilDay ? lisbonToUtc(untilDay, "23:59") : null }),
  });
  const run = useMutation({
    mutationFn: async (action: "guardar" | "aprovar" | "rascunho" | "cancelar" | "publicar") => {
      if (editable && action !== "cancelar" && action !== "rascunho") await save();
      if (action !== "guardar") await api.promotionAction(p.id, action);
    },
    onSuccess: async (_d, action) => { await refresh(); if (action !== "guardar") onDone(); },
  });

  async function upload(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    setPhotoError(undefined);
    setUploading(true);
    try {
      // Uploads are stored as JPG, which Instagram needs.
      setImageUrl((await api.uploadPhoto(await preparePhoto(file))).url);
    } catch (err) {
      setPhotoError(errorMessage(err));
    } finally {
      setUploading(false);
    }
  }

  const toggle = (c: PromotionChannel, on: boolean) => setChannels((cs) => (on ? promotionChannels.filter((x) => x === c || cs.includes(x)) : cs.filter((x) => x !== c)));
  const blocking = channels.map((c) => [c, channelProblem({ imageUrl }, c)] as const).filter(([, why]) => why);

  return (
    <div className="gn-stack gn-stack--m">
      {Object.keys(p.results).length ? (
        <div className="gn-stack gn-stack--s">
          <h3>Como correu</h3>
          <ul className="bo-list">
            {Object.entries(p.results).map(([c, r]) => (
              <li key={c}><Badge tone={r.ok ? "success" : "error"}>{r.ok ? "Saiu" : "Falhou"}</Badge> {promotionChannelLabel[c as PromotionChannel]}{r.detail ? `: ${r.detail}` : ""}{r.error ? <span className="small">: {r.error}</span> : null}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <fieldset className="bo-plain gn-stack gn-stack--m" disabled={!editable}>
      <fieldset className="bo-fieldset">
        <legend>Onde sai</legend>
        {promotionChannels.map((c) => (
          <Checkbox key={c} id={`${id}-${c}`} label={promotionChannelLabel[c]} checked={channels.includes(c)} onChange={(on) => toggle(c, on)}
            hint={channels.includes(c) ? (channelProblem({ imageUrl }, c) ?? (channelProblem(p, c) ? undefined : p.problems[c])) : undefined} />
        ))}
      </fieldset>

      <div className="gn-stack gn-stack--s">
        <p className="gn-field__label">Fotografia</p>
        {imageUrl ? <img src={photoSrc(imageUrl)} alt="" style={{ maxWidth: "16rem", borderRadius: "0.75rem" }} /> : <p className="small muted">Sem fotografia: só a publicação no Facebook e o email podem sair.</p>}
        <p className="small muted">Uma fotografia ao alto fica melhor nas stories.</p>
        {editable ? (
          <div>
            <input ref={fileInput} id={`${id}-foto`} className="gn-sr-only" type="file" accept="image/*" tabIndex={-1} onChange={(e) => { void upload(e.target.files); e.target.value = ""; }} />
            <Button variant="secondary" onClick={() => fileInput.current?.click()} disabled={uploading}>{uploading ? "A carregar…" : imageUrl ? "Trocar fotografia" : "Carregar fotografia"}</Button>
          </div>
        ) : null}
        {photoError ? <Notice tone="error" title="A fotografia não foi carregada">{photoError}</Notice> : null}
      </div>

      <TextArea id={`${id}-text`} label="Texto das publicações" hint="O mesmo texto vai para o Facebook e a Instagram. Na Instagram as ligações não se podem clicar." rows={10} value={text} onChange={(e) => setText(e.target.value)} recommended={{ min: 80, max: SOCIAL_TEXT_MAX }} />
      {channels.includes("email") ? (
        <>
          <TextField id={`${id}-subject`} label="Assunto do email" value={emailSubject} onChange={(e) => setEmailSubject(e.target.value)} />
          <TextArea id={`${id}-email`} label="Texto do email" hint="O email só sai uma vez, mesmo que as publicações se repitam. No fim junta-se sozinha a ligação para deixar de receber." rows={10} value={emailBody} onChange={(e) => setEmailBody(e.target.value)} />
        </>
      ) : null}
      <div className="gn-stack gn-stack--s">
        <TextField id={`${id}-day`} label={p.timesPublished > 0 ? "Dia em que volta a sair" : "Dia em que sai"} type="date" value={day} onChange={(e) => setDay(e.target.value)} />
        <TextField id={`${id}-time`} label="Hora" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        <TextField id={`${id}-every`} label="Repetir de quantos em quantos dias" hint="0 para sair só uma vez." type="number" inputMode="numeric" value={every} onChange={(e) => setEvery(e.target.value)} />
        {p.source === "evento" ? (
          end ? <p className="small muted">As repetições param no dia do evento.</p> : null
        ) : (
          <TextField id={`${id}-until`} label="Último dia (opcional)" hint={p.source === "apelo" ? "Sem data, repete até marcar o pedido como resolvido." : undefined} type="date" value={untilDay} onChange={(e) => setUntilDay(e.target.value)} />
        )}
      </div>
      </fieldset>

      {blocking.length && editable ? <Notice tone="warning" title="Antes de aprovar">{blocking.map(([c, why]) => <p key={c}>{promotionChannelLabel[c]}: {why}</p>)}</Notice> : null}
      {run.isError ? <Notice tone="error" title="Não foi possível">{errorMessage(run.error)}</Notice> : null}

      <div className="gn-stack gn-stack--s">
        {p.status === "rascunho" ? <Button onClick={() => run.mutate("aprovar")} disabled={run.isPending || channels.length === 0 || blocking.length > 0}>Aprovar: sai {dayLabel(lisbonToUtc(day, time))}</Button> : null}
        {editable ? <Button variant="secondary" onClick={() => run.mutate("guardar")} disabled={run.isPending}>Guardar alterações</Button> : null}
        {p.status !== "publicada" && p.status !== "cancelada" ? (
          <Button variant="secondary" onClick={() => run.mutate("publicar")} disabled={run.isPending || channels.length === 0 || (editable && blocking.length > 0)}>
            {p.status === "com-erros" || p.status === "a-publicar" ? "Tentar de novo o que falhou" : "Publicar já"}
          </Button>
        ) : null}
        {p.status === "aprovada" ? <Button variant="quiet" onClick={() => run.mutate("rascunho")} disabled={run.isPending}>Suspender (voltar a por aprovar)</Button> : null}
        {editable ? <Button variant="quiet" onClick={() => run.mutate("cancelar")} disabled={run.isPending}>{p.source === "evento" ? "Não promover este evento" : "Não publicar"}</Button> : null}
        {p.status === "cancelada" && (!end || new Date(end) > new Date()) ? <Button variant="secondary" onClick={() => run.mutate("rascunho")} disabled={run.isPending}>Voltar a promover</Button> : null}
      </div>
    </div>
  );
}
