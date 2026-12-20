import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  quantityLabel, stockCategoryIcon, stockCategoryLabel, stockCategorySchema, stockLevel, stockLevelLabel, stockMoveReasonLabel, stockUnitSchema,
  type StockCategory, type StockItem, type StockMoveReason, type StockUnit,
} from "@gn/domain";
import { AnimatedLogo, Badge, Button, Checkbox, Modal, Notice, TextField, useModalHistory } from "@gn/ui";
import { errorMessage, useApi } from "../lib/api";
import { useAuthor, useTeam } from "../lib/equipa";
import { dayLabel, timeLabel } from "../lib/dates";

type Action = { item: StockItem; reason: StockMoveReason };
const actionTitle: Record<StockMoveReason, (i: StockItem) => string> = {
  usado: (i) => `Quanto se gastou de ${i.name}?`,
  chegou: (i) => `Quanto chegou de ${i.name}?`,
  doado: (i) => `Quanto chegou de ${i.name}?`,
  contagem: (i) => `Quanto há agora de ${i.name}?`,
};
const levelTone = { acabou: "error", pouco: "warning", ok: "success" } as const;

/**
 * Stock do gatil, made for quick use on a phone during a shift: what is running out at the top, and on each
 * article three big buttons, "Gastei", "Chegou" and "Contar". Articles below their minimum are asked for on the
 * site and on the social networks by themselves.
 */
export function StockPage() {
  const api = useApi();
  const qc = useQueryClient();
  const [author] = useAuthor();
  const { isGestor } = useTeam();
  const items = useQuery({ queryKey: ["stock"], queryFn: () => api.stockItems() });
  const [action, setAction] = useState<Action>();
  const [flash, setFlash] = useState<string>();
  const modal = useModalHistory();
  const refresh = () => qc.invalidateQueries({ queryKey: ["stock"] });
  const starter = useMutation({ mutationFn: () => api.addStarterStock(author), onSuccess: () => void refresh() });

  if (items.isPending) return <AnimatedLogo variant="loader" size={110} />;
  if (items.isError) return <Notice tone="error" title="Não foi possível abrir o stock">{errorMessage(items.error)}</Notice>;

  const all = items.data;
  const low = all.filter((i) => i.countedAt && stockLevel(i) !== "ok");
  const uncounted = all.filter((i) => !i.countedAt);
  const open = (item: StockItem, reason: StockMoveReason) => { setFlash(undefined); setAction({ item, reason }); modal.show(); };
  const byCategory = stockCategorySchema.options.map((c) => [c, all.filter((i) => i.category === c)] as const).filter(([, list]) => list.length > 0);

  return (
    <div className="gn-stack gn-stack--l">
      <h1>Stock do gatil</h1>
      <p className="gn-lead">Diga aqui o que se gasta e o que chega. Quando algo está a acabar, pedimos doações no site e nas redes sociais.</p>
      {flash ? <Notice tone="success" title={flash} /> : null}

      {all.length === 0 ? (
        <div className="bo-card gn-stack gn-stack--s">
          <h2>Ainda não há artigos</h2>
          <p>Comece com a lista habitual de um gatil (ração, areia, limpeza, mantas…) e depois diga quanto há de cada coisa.</p>
          <div><Button onClick={() => starter.mutate()} disabled={starter.isPending}>Começar com a lista habitual</Button></div>
          {starter.isError ? <Notice tone="error" title="Não foi possível criar a lista">{errorMessage(starter.error)}</Notice> : null}
        </div>
      ) : (
        <section className="gn-stack gn-stack--s" aria-labelledby="stock-falta">
          <h2 id="stock-falta">{low.length === 0 ? "✅ Não falta nada" : `⚠️ ${low.length === 1 ? "1 coisa a acabar" : `${low.length} coisas a acabar`}`}</h2>
          {low.length > 0 ? <p className="small muted">Estão a ser pedidas no site e nas redes sociais{low.some((i) => !i.askDonations) ? " (menos as que não se pedem ao público, como medicamentos)" : ""}.</p> : null}
          {low.length > 0 ? <ul className="stock-lista">{low.map((i) => <ItemRow key={i.id} item={i} onAction={open} />)}</ul> : null}
        </section>
      )}

      {uncounted.length > 0 ? (
        <Notice tone="info" title={uncounted.length === 1 ? "1 artigo por contar" : `${uncounted.length} artigos por contar`}>
          <p>Toque em <strong>Contar</strong> em cada um para dizer quanto há. Só depois pedimos o que faltar.</p>
        </Notice>
      ) : null}

      {byCategory.map(([category, list]) => (
        <section key={category} className="gn-stack gn-stack--s" aria-labelledby={`stock-${category}`}>
          <h2 id={`stock-${category}`}><span aria-hidden="true">{stockCategoryIcon[category]}</span> {stockCategoryLabel[category]}</h2>
          <ul className="stock-lista">{list.map((i) => <ItemRow key={i.id} item={i} onAction={open} />)}</ul>
        </section>
      ))}

      <NewItem />
      <History />

      <Modal open={modal.open && !!action} onClose={modal.hide} title={action ? actionTitle[action.reason](action.item) : ""}>
        {action ? <MoveForm action={action} isGestor={isGestor} onDone={(text) => { modal.hide(); setFlash(text); void refresh(); void qc.invalidateQueries({ queryKey: ["stock-moves"] }); }} /> : null}
      </Modal>
    </div>
  );
}

function ItemRow({ item, onAction }: { item: StockItem; onAction: (item: StockItem, reason: StockMoveReason) => void }) {
  const level = stockLevel(item);
  return (
    <li className={`stock-artigo stock-artigo--${item.countedAt ? level : "por-contar"}`}>
      <div className="stock-artigo__topo">
        <p className="stock-artigo__nome"><strong>{item.name}</strong></p>
        {item.countedAt ? <Badge tone={levelTone[level]}>{stockLevelLabel[level]}</Badge> : <Badge tone="neutral">Por contar</Badge>}
      </div>
      <p className="stock-artigo__qtd">{item.countedAt ? quantityLabel(item.quantity, item.unit) : "?"} <span className="stock-artigo__min small muted">Mínimo: {quantityLabel(item.minimum, item.unit)}</span></p>
      <div className="stock-artigo__botoes">
        <Button variant="secondary" onClick={() => onAction(item, "usado")}>Gastei</Button>
        <Button variant="secondary" onClick={() => onAction(item, "chegou")}>Chegou</Button>
        <Button variant="secondary" onClick={() => onAction(item, "contagem")}>Contar</Button>
      </div>
    </li>
  );
}

function MoveForm({ action, isGestor, onDone }: { action: Action; isGestor: boolean; onDone: (text: string) => void }) {
  const api = useApi();
  const [author] = useAuthor();
  const { item } = action;
  const [amount, setAmount] = useState(action.reason === "contagem" ? String(item.countedAt ? item.quantity : "") : "1");
  const [donated, setDonated] = useState(true);
  const reason: StockMoveReason = action.reason === "chegou" ? (donated ? "doado" : "chegou") : action.reason;
  const value = Number(amount.replace(",", "."));
  const valid = amount.trim() !== "" && Number.isFinite(value) && value >= 0 && (reason === "contagem" || value > 0);
  const save = useMutation({
    mutationFn: () => api.moveStock(item.id, { reason, amount: value }, author),
    onSuccess: (next) => onDone(`${stockMoveReasonLabel[reason]}: ${item.name}. Agora há ${quantityLabel(next.quantity, next.unit)}.`),
  });
  const remove = useMutation({ mutationFn: () => api.deleteStockItem(item.id), onSuccess: () => onDone(`${item.name} saiu da lista.`) });
  function submit(e: FormEvent) { e.preventDefault(); if (valid) save.mutate(); }
  const steps = item.unit === "kg" || item.unit === "litros" ? [5, 10, 20] : [2, 5, 10];
  return (
    <form className="gn-stack gn-stack--m" onSubmit={submit}>
      <div className="stock-passo">
        <Button variant="secondary" onClick={() => setAmount(String(Math.max(0, (Number.isFinite(value) ? value : 0) - 1)))} aria-label="Menos um">−</Button>
        <TextField id="stock-quantidade" label={`Quantidade (${item.unit})`} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <Button variant="secondary" onClick={() => setAmount(String((Number.isFinite(value) ? value : 0) + 1))} aria-label="Mais um">+</Button>
      </div>
      {reason !== "contagem" ? (
        <div className="stock-rapido" role="group" aria-label="Escolha rápida">
          {steps.map((n) => <Button key={n} variant="secondary" onClick={() => setAmount(String(n))}>{quantityLabel(n, item.unit)}</Button>)}
        </div>
      ) : null}
      {action.reason === "chegou" ? <Checkbox id="stock-doado" label="Foi uma doação" checked={donated} onChange={setDonated} /> : null}
      {save.isError ? <Notice tone="error" title="Não foi possível guardar">{errorMessage(save.error)}</Notice> : null}
      <Button type="submit" block disabled={!valid || save.isPending}>{save.isPending ? "A guardar…" : "Guardar"}</Button>
      {isGestor && action.reason === "contagem" ? (
        <p className="small"><Button variant="quiet" onClick={() => remove.mutate()} disabled={remove.isPending}>Tirar este artigo da lista</Button></p>
      ) : null}
    </form>
  );
}

const units = stockUnitSchema.options;
function NewItem() {
  const api = useApi();
  const qc = useQueryClient();
  const [author] = useAuthor();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<StockCategory>("comida");
  const [unit, setUnit] = useState<StockUnit>("unidades");
  const [quantity, setQuantity] = useState("");
  const [minimum, setMinimum] = useState("");
  const [ask, setAsk] = useState(true);
  const [notes, setNotes] = useState("");
  const add = useMutation({
    mutationFn: () => api.createStockItem({ name, category, unit, quantity: Number(quantity.replace(",", ".")), minimum: Number(minimum.replace(",", ".")), askDonations: ask, notes: notes || undefined }, author),
    onSuccess: () => { setName(""); setQuantity(""); setMinimum(""); setNotes(""); setOpen(false); void qc.invalidateQueries({ queryKey: ["stock"] }); },
  });
  if (!open) return <div><Button variant="secondary" onClick={() => setOpen(true)}>Juntar um artigo novo</Button></div>;
  return (
    <form className="bo-card gn-stack gn-stack--m" onSubmit={(e) => { e.preventDefault(); add.mutate(); }} aria-labelledby="stock-novo">
      <h2 id="stock-novo">Artigo novo</h2>
      <TextField id="stock-nome" label="Nome" hint="Por exemplo: Ração húmida para gatinhos" value={name} onChange={(e) => setName(e.target.value)} />
      <label className="gn-field"><span className="gn-field__label">Tipo</span>
        <select className="gn-input" value={category} onChange={(e) => setCategory(e.target.value as StockCategory)}>
          {stockCategorySchema.options.map((c) => <option key={c} value={c}>{stockCategoryLabel[c]}</option>)}
        </select>
      </label>
      <label className="gn-field"><span className="gn-field__label">Conta-se em</span>
        <select className="gn-input" value={unit} onChange={(e) => setUnit(e.target.value as StockUnit)}>
          {units.map((u) => <option key={u} value={u}>{u}</option>)}
        </select>
      </label>
      <TextField id="stock-qtd" label="Quanto há agora" inputMode="numeric" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
      <TextField id="stock-min" label="Pedir doações quando houver só" hint="O mínimo. Abaixo disto, pedimos no site e nas redes sociais." inputMode="numeric" value={minimum} onChange={(e) => setMinimum(e.target.value)} />
      <TextField id="stock-notas" label="Nota para quem doa (opcional)" hint="Por exemplo: marca indiferente, sem cereais" value={notes} onChange={(e) => setNotes(e.target.value)} />
      <Checkbox id="stock-pedir" label="Pode ser pedido ao público" hint="Desligue para medicamentos com receita." checked={ask} onChange={setAsk} />
      {add.isError ? <Notice tone="error" title="Não foi possível juntar">{errorMessage(add.error)}</Notice> : null}
      <div className="action-row">
        <Button type="submit" disabled={name.trim().length < 2 || quantity === "" || minimum === "" || add.isPending}>Juntar</Button>
        <Button variant="quiet" onClick={() => setOpen(false)}>Cancelar</Button>
      </div>
    </form>
  );
}

function History() {
  const api = useApi();
  const moves = useQuery({ queryKey: ["stock-moves"], queryFn: () => api.stockMoves() });
  if (!moves.data?.length) return null;
  return (
    <details className="stock-historico">
      <summary>O que mudou ultimamente</summary>
      <ol className="gn-stack gn-stack--s">
        {moves.data.slice(0, 30).map((m) => (
          <li key={m.id} className="small">
            <strong>{m.itemName}</strong>: {stockMoveReasonLabel[m.reason].toLowerCase()}, de {String(m.before).replace(".", ",")} para {String(m.after).replace(".", ",")}
            <span className="muted"> · {dayLabel(m.at)}, {timeLabel(m.at)} · {m.by.name}</span>
          </li>
        ))}
      </ol>
    </details>
  );
}
