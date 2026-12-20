import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ageLabel, formatDate, formatHour, type InstagramDraft } from "@gn/domain";
import { Button, Notice } from "@gn/ui";
import { errorMessage, useApi } from "../lib/api";
import { photoSrc } from "../lib/photos";

/**
 * Gatos › Do Instagram: the association's posts that look like a cat for adoption, as drafts. Nothing reaches
 * the site until someone opens a draft, checks it and saves it as a cat.
 */
export function InstagramDrafts({ onReview }: { onReview: (draft: InstagramDraft) => void }) {
  const api = useApi();
  const qc = useQueryClient();
  const inbox = useQuery({ queryKey: ["instagram"], queryFn: () => api.instagram() });
  const refresh = (data: unknown) => qc.setQueryData(["instagram"], { configured: inbox.data?.configured ?? true, ...(data as object) });
  const check = useMutation({ mutationFn: () => api.checkInstagram(), onSuccess: (r) => refresh(r.inbox), onError: () => qc.invalidateQueries({ queryKey: ["instagram"] }) });
  const close = useMutation({ mutationFn: (id: string) => api.closeInstagramDraft(id), onSuccess: refresh });
  const closeOthers = useMutation({ mutationFn: () => api.closeOtherInstagramPosts(), onSuccess: refresh });

  if (inbox.isError) return <Notice tone="error" title="Não foi possível ler os rascunhos do Instagram">{errorMessage(inbox.error)}</Notice>;
  if (!inbox.data) return null;
  const { configured, drafts, lastCheckedAt, lastError } = inbox.data;
  const cats = drafts.filter((d) => d.looksLikeCat);
  const others = drafts.filter((d) => !d.looksLikeCat);

  return (
    <section className="gn-stack gn-stack--s instagram" aria-labelledby="ig-title">
      <h2 id="ig-title">Do Instagram{cats.length ? ` (${cats.length} por rever)` : ""}</h2>
      {!configured ? (
        <Notice title="Ainda não está ligado à Instagram">
          Quando a conta da associação estiver ligada, cada publicação nova de um gato aparece aqui como rascunho, para rever e guardar.
        </Notice>
      ) : (
        <>
          <p className="small muted">
            As publicações novas aparecem aqui sozinhas, de hora a hora. Nada vai para o site sem alguém rever e carregar em «Guardar gato».
            {lastCheckedAt ? ` Última procura: ${formatDate(lastCheckedAt)} às ${formatHour(lastCheckedAt)}.` : ""}
          </p>
          <div>
            <Button variant="secondary" onClick={() => check.mutate()} disabled={check.isPending}>
              {check.isPending ? "A procurar…" : "Procurar publicações novas"}
            </Button>
          </div>
          {check.isSuccess ? <Notice tone="success" title={check.data.added === 0 ? "Não há publicações novas" : check.data.added === 1 ? "Chegou 1 publicação nova" : `Chegaram ${check.data.added} publicações novas`} /> : null}
          {lastError && !check.isSuccess ? <Notice tone="error" title="A última procura no Instagram falhou">{lastError}</Notice> : null}
          {cats.length === 0 ? <p className="muted">Não há gatos do Instagram por rever.</p> : null}
          <ul className="cat-list">
            {cats.map((d) => <DraftItem key={d.id} draft={d} onReview={onReview} onDismiss={() => close.mutate(d.id)} busy={close.isPending} />)}
          </ul>
          {others.length ? (
            <details className="gn-stack gn-stack--s">
              <summary>Outras publicações que não parecem gatos para adoção ({others.length})</summary>
              <ul className="cat-list">
                {others.map((d) => <DraftItem key={d.id} draft={d} onReview={onReview} onDismiss={() => close.mutate(d.id)} busy={close.isPending} />)}
              </ul>
              <div><Button variant="quiet" onClick={() => closeOthers.mutate()} disabled={closeOthers.isPending}>Pôr de lado todas estas</Button></div>
            </details>
          ) : null}
          {close.isError || closeOthers.isError ? <Notice tone="error" title="Não foi possível">{errorMessage(close.error ?? closeOthers.error)}</Notice> : null}
        </>
      )}
    </section>
  );
}

function DraftItem({ draft: d, onReview, onDismiss, busy }: { draft: InstagramDraft; onReview: (d: InstagramDraft) => void; onDismiss: () => void; busy: boolean }) {
  const g = d.guess;
  const name = g.name ?? "Gato sem nome";
  const facts = [g.ageYears !== undefined ? ageLabel(g.ageYears) : undefined, g.sex ? (g.sex === "femea" ? "Fêmea" : "Macho") : undefined].filter(Boolean).join(" · ");
  return (
    <li className="shift instagram__item">
      {d.photos[0] ? <img src={photoSrc(d.photos[0].url)} alt="" width={96} height={72} /> : <span />}
      <div className="gn-stack gn-stack--s">
        <p className="shift__title">{name}</p>
        <p className="small muted">
          Publicado a {formatDate(d.postedAt)}{facts ? ` · ${facts}` : ""} · <a href={d.permalink} target="_blank" rel="noopener noreferrer">Ver no Instagram<span className="gn-sr-only"> (abre noutra janela)</span></a>
        </p>
        <p className="small instagram__caption">{g.summary || d.caption}</p>
        {d.sameNameCatId ? <p className="small"><strong>Atenção:</strong> já existe um gato chamado {g.name} em Gatos. Confirme que não é o mesmo.</p> : null}
      </div>
      <div className="instagram__actions">
        <Button onClick={() => onReview(d)}>Rever e criar gato<span className="gn-sr-only"> {name}</span></Button>
        <Button variant="quiet" onClick={onDismiss} disabled={busy}>Não criar<span className="gn-sr-only"> {name}</span></Button>
      </div>
    </li>
  );
}
