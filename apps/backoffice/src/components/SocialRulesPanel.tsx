import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { promotionChannelLabel, promotionChannels, socialTriggerHint, socialTriggerLabel, socialTriggers, type SocialRule, type SocialRules, type SocialTrigger } from "@gn/domain";
import { Badge, Button, Checkbox, Notice, TextField } from "@gn/ui";
import { errorMessage, useApi } from "../lib/api";

/** Triggers that go out on a rhythm of their own (one cat each time), not about one thing. */
const RHYTHM: SocialTrigger[] = ["gato-do-dia", "a-espera"];
/** Triggers about one cat that can be repeated a set number of times. */
const TIMES: SocialTrigger[] = ["gato-novo", "final-feliz"];
/** Help requests: the values here are only what each new request starts with. */
const APPEALS: SocialTrigger[] = ["apelo-veterinario", "apelo-recursos", "voluntarios-limpeza"];

const num = (v: string, min: number, max: number) => Math.min(max, Math.max(min, Math.round(Number(v) || 0)));

/**
 * The automatic publication triggers: for each, whether it is on, from which day, at what time,
 * how often it is posted again, on which channels and whether it goes out without a manager's OK.
 */
export function SocialRulesPanel() {
  const api = useApi();
  const qc = useQueryClient();
  const rules = useQuery({ queryKey: ["social-rules"], queryFn: () => api.socialRules() });
  const [draft, setDraft] = useState<SocialRules>();
  useEffect(() => { if (rules.data && !draft) setDraft(structuredClone(rules.data)); }, [rules.data, draft]);
  const save = useMutation({
    mutationFn: () => api.saveSocialRules(draft!),
    onSuccess: async (saved) => {
      setDraft(structuredClone(saved));
      qc.setQueryData(["social-rules"], saved);
      await qc.invalidateQueries({ queryKey: ["promotions"] });
    },
  });

  if (rules.isError) return <Notice tone="error" title="Não foi possível carregar">{errorMessage(rules.error)}</Notice>;
  if (!draft) return <p className="muted">A carregar…</p>;
  const set = (t: SocialTrigger, change: Partial<SocialRule>) => { save.reset(); setDraft({ ...draft, [t]: { ...draft[t], ...change } }); };

  return (
    <form className="gn-stack gn-stack--l" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <p className="gn-lead">Escolha o que o site publica sozinho, a partir de que dia, a que horas e de quantos em quantos dias volta a publicar.</p>
      <ul className="bo-list">
        {socialTriggers.map((t) => {
          const r = draft[t];
          const id = `gatilho-${t}`;
          return (
            <li key={t} className={`rule${r.on ? "" : " rule--off"}`}>
              <div className="shift__head">
                <h2 className="shift__title">{socialTriggerLabel[t]}</h2>
                <Badge tone={r.on ? "success" : "neutral"}>{r.on ? "Ligado" : "Desligado"}</Badge>
              </div>
              <p className="small">{socialTriggerHint[t]}</p>
              <Checkbox id={`${id}-on`} label="Ligado" checked={r.on} onChange={(on) => set(t, { on })} />
              {r.on ? (
                <>
                  <div className="rule__fields">
                    {t !== "evento" ? <TextField id={`${id}-inicio`} label={APPEALS.includes(t) ? "A partir de" : "Começa a"} type="date" value={r.startsOn} onChange={(e) => set(t, { startsOn: e.target.value })} /> : null}
                    {t === "evento" ? <TextField id={`${id}-antes`} label="Começa quantos dias antes" type="number" inputMode="numeric" value={String(r.daysBefore)} onChange={(e) => set(t, { daysBefore: num(e.target.value, 0, 90) })} /> : null}
                    {t !== "evento" ? <TextField id={`${id}-hora`} label="Hora" type="time" value={r.hour} onChange={(e) => set(t, { hour: e.target.value })} /> : null}
                    <TextField id={`${id}-repetir`}
                      label={RHYTHM.includes(t) ? "De quantos em quantos dias" : "Repetir de quantos em quantos dias"}
                      hint={RHYTHM.includes(t) ? (r.everyDays === 1 ? "Todos os dias." : undefined) : t === "evento" ? "Até ao dia do evento. 0: só uma vez." : "0: só uma vez."}
                      type="number" inputMode="numeric" value={String(r.everyDays)} onChange={(e) => set(t, { everyDays: num(e.target.value, RHYTHM.includes(t) ? 1 : 0, 90) })} />
                    {TIMES.includes(t) && r.everyDays > 0 ? <TextField id={`${id}-vezes`} label="Quantas vezes ao todo" type="number" inputMode="numeric" value={String(r.times)} onChange={(e) => set(t, { times: num(e.target.value, 1, 20) })} /> : null}
                  </div>
                  {APPEALS.includes(t) ? <p className="small muted">Cada pedido novo começa com estes valores; pode mudá-los no próprio pedido.</p> : null}
                  <fieldset className="bo-fieldset">
                    <legend>Onde sai</legend>
                    <div className="rule__channels">
                      {promotionChannels.map((c) => (
                        <Checkbox key={c} id={`${id}-${c}`} label={promotionChannelLabel[c]} checked={r.channels.includes(c)}
                          onChange={(on) => set(t, { channels: on ? promotionChannels.filter((x) => x === c || r.channels.includes(x)) : r.channels.filter((x) => x !== c) })} />
                      ))}
                    </div>
                  </fieldset>
                  <Checkbox id={`${id}-auto`} label={APPEALS.includes(t) ? "Sai sem pedir aprovação (criar o pedido já é a aprovação)" : "Sai sem pedir aprovação"}
                    hint={r.autoApprove ? undefined : "Cada publicação fica em “Por aprovar” na Agenda até a aprovar."} checked={r.autoApprove} onChange={(autoApprove) => set(t, { autoApprove })} />
                </>
              ) : null}
            </li>
          );
        })}
      </ul>
      {save.isError ? <Notice tone="error" title="Não foi possível guardar">{errorMessage(save.error)}</Notice> : null}
      {save.isSuccess ? <Notice tone="success" title="Gatilhos guardados">As próximas publicações já seguem estas regras.</Notice> : null}
      <div className="row-actions">
        <Button type="submit" disabled={save.isPending}>Guardar gatilhos</Button>
      </div>
    </form>
  );
}
