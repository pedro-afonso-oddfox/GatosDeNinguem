import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  confirmationEmail, confirmationHtml, confirmationKindLabel, confirmationKinds, confirmationLangLabel, confirmationLangs, confirmationPlaceholders, contactTopicLabels,
  defaultConfirmationTemplates, type ConfirmationKind, type ConfirmationLang, type ConfirmationTemplates,
} from "@gn/domain";
import { Button, Checkbox, Notice, TextArea, TextField } from "@gn/ui";
import { errorMessage, useApi } from "../lib/api";

const example = (lang: ConfirmationLang) => ({ nome: "Maria", gato: "Tobias", assunto: contactTopicLabels[lang].adocao });

/**
 * Emails de confirmação: whoever sends something through the site gets an automatic "recebemos o seu pedido".
 * One text per kind of request, in Portuguese and in the site's other languages, each switched on or off here.
 */
export function ConfirmationEmails() {
  const api = useApi();
  const query = useQuery({ queryKey: ["confirmations"], queryFn: () => api.confirmationTemplates() });
  const [open, setOpen] = useState<ConfirmationKind>();
  return (
    <section className="gn-stack gn-stack--s" aria-labelledby="confirmacoes">
      <h2 id="confirmacoes">Emails de confirmação</h2>
      <p className="muted">
        Quem faz um pedido no site recebe logo um email a dizer que o pedido chegou. O email vai na língua em que a pessoa viu o site.
        Se a pessoa responder, a resposta chega à caixa da associação.
      </p>
      {query.isError ? <Notice tone="error" title="Erro">{errorMessage(query.error)}</Notice> : null}
      {query.data ? (
        <ul className="bo-confirmations" role="list">
          {confirmationKinds.map((kind) => (
            <li key={kind}>
              <button type="button" className="bo-confirmations__head" aria-expanded={open === kind} onClick={() => setOpen(open === kind ? undefined : kind)}>
                <strong>{confirmationKindLabel[kind]}</strong>
                <span className="small muted">{query.data.templates[kind].on ? query.data.templates[kind].pt.subject : "Desligado"}</span>
              </button>
              {open === kind ? <TemplateEditor kind={kind} templates={query.data.templates} translator={query.data.translator} /> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function TemplateEditor({ kind, templates, translator }: { kind: ConfirmationKind; templates: ConfirmationTemplates; translator: string | null }) {
  const api = useApi();
  const qc = useQueryClient();
  const [draft, setDraft] = useState(templates[kind]);
  const [lang, setLang] = useState<ConfirmationLang>("pt");
  useEffect(() => setDraft(templates[kind]), [templates, kind]);
  const save = useMutation({
    mutationFn: () => api.saveConfirmationTemplates({ ...templates, [kind]: draft }),
    onSuccess: (saved) => qc.setQueryData(["confirmations"], { templates: saved, translator }),
  });
  const sample = useMutation({ mutationFn: () => api.sendConfirmationExample(kind, lang) });
  const change = (next: typeof draft) => { save.reset(); sample.reset(); setDraft(next); };
  const text = draft[lang];
  const preview = confirmationEmail({ ...templates, [kind]: { ...draft, on: true } }, kind, lang, example(lang));
  const changed = JSON.stringify(draft) !== JSON.stringify(templates[kind]);
  const id = `confirmacao-${kind}`;

  return (
    <form className="gn-stack gn-stack--s bo-confirmations__body" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <Checkbox id={`${id}-on`} label="Enviar este email automaticamente" checked={draft.on} onChange={(on) => change({ ...draft, on })} />
      <div className="bo-confirmations__langs" role="group" aria-label="Língua">
        {confirmationLangs.map((l) => (
          <Button key={l} type="button" variant={l === lang ? "primary" : "secondary"} aria-pressed={l === lang} onClick={() => setLang(l)}>
            {confirmationLangLabel[l]}
          </Button>
        ))}
      </div>
      {lang !== "pt" ? (
        <p className="small muted">
          {translator
            ? `Quando muda o texto em português, esta língua é traduzida de novo sozinha (${translator}), a não ser que a tenha mudado à mão.`
            : "Esta língua não é traduzida sozinha: se mudar o texto em português, mude também aqui."}
        </p>
      ) : null}
      <TextField id={`${id}-${lang}-assunto`} label="Assunto do email" value={text.subject} onChange={(e) => change({ ...draft, [lang]: { ...text, subject: e.target.value } })} />
      <TextArea id={`${id}-${lang}-texto`} label="Texto do email" rows={9} value={text.body} onChange={(e) => change({ ...draft, [lang]: { ...text, body: e.target.value } })}
        hint={<>Palavras que mudam sozinhas: {Object.entries(confirmationPlaceholders).map(([k, v], i) => <span key={k}>{i ? "; " : ""}<code>{`{${k}}`}</code> é {v}</span>)}.</>} />
      {preview ? (
        <div className="bo-confirmations__preview">
          <p className="small muted">Como fica o email (exemplo com a Maria e o Tobias):</p>
          <iframe title="Como fica o email" className="bo-confirmations__frame" sandbox="" srcDoc={confirmationHtml(preview, lang)} />
        </div>
      ) : null}
      {save.isError ? <Notice tone="error" title="Não foi guardado">{errorMessage(save.error)}</Notice> : null}
      {save.isSuccess ? <Notice tone="success" title="Guardado">Os próximos pedidos já recebem este texto.</Notice> : null}
      {sample.isError ? <Notice tone="error" title="O exemplo não saiu">{errorMessage(sample.error)}</Notice> : null}
      {sample.isSuccess ? <Notice tone="success" title="Exemplo enviado">Veja a caixa de {sample.data.to} daqui a um minuto.</Notice> : null}
      <div className="bo-confirmations__actions">
        <Button type="submit" disabled={save.isPending || !changed}>{save.isPending ? "A guardar…" : "Guardar"}</Button>
        <Button type="button" variant="secondary" disabled={sample.isPending || changed || !draft.on} onClick={() => sample.mutate()}>
          {sample.isPending ? "A enviar…" : "Enviar-me um exemplo"}
        </Button>
        <Button type="button" variant="quiet" onClick={() => change({ ...defaultConfirmationTemplates[kind], on: draft.on })}>Repor o texto original</Button>
      </div>
    </form>
  );
}
