import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { catPath, ageLabel, formatDate, formatMonthYear, lisbonDay, statusLabel, type CatStatus, type InstagramDraft } from "@gn/domain";
import { Badge, Button, Checkbox, ChoiceList, Notice, TextArea, TextField } from "@gn/ui";
import { InstagramDrafts } from "../components/InstagramDrafts";
import { PhotoManager } from "../components/PhotoManager";
import { CAT_PREVIEWS, HAPPY_ENDING_PREVIEWS } from "../lib/previews";
import { SinglePhoto, type AdjustedPhoto } from "../components/SinglePhoto";
import { TranslationsPanel, type Translations } from "../components/TranslationsPanel";
import { errorMessage, useApi } from "../lib/api";
import { photoSrc } from "../lib/photos";
import { slugify } from "../lib/slug";
import type { Cat, CatInput } from "../lib/types";

const statusOptions = (Object.keys(statusLabel) as CatStatus[]).map((s) => ({ value: s, label: statusLabel[s] }));
type Tri = "sim" | "nao" | "nao-sei";
const toTri = (v: boolean | undefined): Tri => (v === undefined ? "nao-sei" : v ? "sim" : "nao");
const fromTri = (v: Tri) => (v === "nao-sei" ? undefined : v === "sim");
const triOptions = [{ value: "sim", label: "Sim" }, { value: "nao", label: "Não" }, { value: "nao-sei", label: "Ainda não sabemos" }] as const;

export function GatosPage() {
  const api = useApi();
  const cats = useQuery({ queryKey: ["cats"], queryFn: () => api.cats() });
  const [editing, setEditing] = useState<Cat | "novo" | "final-feliz" | { draft: InstagramDraft }>();

  if (editing) {
    const close = () => setEditing(undefined);
    if (editing === "novo") return <CatForm onClose={close} />;
    if (editing === "final-feliz") return <CatForm prefill={{ status: "adotado" }} origin={pastAdoption} onClose={close} />;
    if ("draft" in editing) return <CatForm draft={editing.draft} onClose={close} />;
    return <CatForm cat={editing} onClose={close} />;
  }
  return (
    <div className="gn-stack gn-stack--m">
      <h1>Gatos</h1>
      <div className="action-row">
        <Button onClick={() => setEditing("novo")}>Adicionar gato</Button>
        <Button variant="secondary" onClick={() => setEditing("final-feliz")}>Adicionar final feliz</Button>
      </div>
      <p className="small muted">Os finais felizes aparecem no site quando um gato está como «{statusLabel.adotado}». Para um gato que ainda está na lista, abra-o e mude a situação. Para um gato adotado antes do site novo, use «Adicionar final feliz».</p>
      <InstagramDrafts onReview={(draft) => setEditing({ draft })} />
      <h2>Todos os gatos</h2>
      {cats.isError ? <Notice tone="error" title="Erro">{errorMessage(cats.error)}</Notice> : null}
      <ul className="cat-list">
        {cats.data?.map((c) => (
          <li key={c.id} className="shift">
            <img src={c.photos[0] ? photoSrc(c.photos[0].url) : undefined} alt="" width={96} height={72} />
            <div className="gn-stack gn-stack--s">
              <p className="shift__title">{c.name}</p>
              <p className="small muted">{ageLabel(c.ageYears)} · {c.sex === "femea" ? "Fêmea" : "Macho"}{c.arrivedAt ? <> · no gatil desde <time dateTime={c.arrivedAt}>{formatMonthYear(c.arrivedAt)}</time></> : null}</p>
              <div><Badge tone={c.status === "para-adocao" ? "success" : "neutral"}>{statusLabel[c.status]}</Badge></div>
            </div>
            <Button variant="secondary" onClick={() => setEditing(c)}>Editar<span className="gn-sr-only"> {c.name}</span></Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A cat adopted before the new site, added only for its happy ending. */
const pastAdoption = {
  title: "Novo final feliz",
  notice: <Notice tone="info" title="Um gato que já foi adotado">Preencha o nome, uma fotografia e o «Final feliz» mais abaixo. Aparece logo no site em «Finais felizes».</Notice>,
};

/** A new cat's form filled in from what an Instagram post seems to say. */
function fromDraft(d: InstagramDraft) {
  const g = d.guess;
  const name = g.name ?? "";
  return {
    name,
    sex: g.sex,
    ageYears: g.ageYears,
    status: g.status ?? "para-adocao",
    energy: g.energy,
    summary: g.summary,
    story: g.story,
    traits: g.traits,
    goodWithKids: g.goodWithKids,
    goodWithCats: g.goodWithCats,
    goodWithDogs: g.goodWithDogs,
    sterilized: g.sterilized,
    vaccinated: g.vaccinated,
    microchipped: g.microchipped,
    photos: d.photos.map((p, i) => ({ ...p, alt: `${name || "Gato"}, foto ${i + 1}` })),
  };
}

/**
 * The form for a cat. Besides editing, it can start from an Instagram draft, or from anything else that already
 * knows a few things about a new cat (`prefill`, e.g. a WhatsApp message), with a note on where it came from.
 */
export function CatForm({ cat: saved, draft, prefill, origin, onClose, onSaved }: {
  cat?: Cat; draft?: InstagramDraft; prefill?: Partial<Cat>; origin?: { title: string; notice: ReactNode };
  onClose: () => void; onSaved?: (cat: Cat) => void | Promise<void>;
}) {
  const api = useApi();
  const qc = useQueryClient();
  const cat: Partial<Cat> | undefined = saved ?? (draft ? fromDraft(draft) : prefill);
  const [f, setF] = useState({
    name: cat?.name ?? "",
    sex: cat?.sex ?? "femea",
    ageYears: String(cat?.ageYears ?? 1),
    status: cat?.status ?? "a-recuperar",
    energy: cat?.energy ?? "equilibrado",
    energyNote: cat?.energyNote ?? "",
    summary: cat?.summary ?? "",
    story: cat?.story ?? "",
    traits: cat?.traits?.join(", ") ?? "",
    kids: toTri(cat?.goodWithKids),
    cats: toTri(cat?.goodWithCats),
    dogs: toTri(cat?.goodWithDogs),
    specialNeeds: cat?.specialNeeds ?? "",
    sterilized: cat?.sterilized ?? false,
    vaccinated: cat?.vaccinated ?? false,
    microchipped: cat?.microchipped ?? false,
    photos: cat?.photos ?? [],
    // A new cat has usually just arrived; a cat from Instagram may have been at the gatil for a while.
    arrivedAt: saved ? saved.arrivedAt ?? "" : draft ? "" : new Date().toISOString().slice(0, 10),
    translations: cat?.translations as Translations | undefined,
    // The day the family took the cat home. Today unless the team says otherwise (often an adoption from the past).
    adoptedDay: cat?.adoptedAt ? lisbonDay(cat.adoptedAt) : lisbonDay(),
    happyText: cat?.happyEnding?.text ?? "",
    happyPhoto: cat?.happyEnding?.photo as AdjustedPhoto | undefined,
    adopterConsent: cat?.happyEnding?.adopterConsent ?? false,
    adopterName: cat?.happyEnding?.adopterName ?? "",
    adopterTown: cat?.happyEnding?.adopterTown ?? "",
  });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));

  /** Kept even while the cat is not "adotado" (the site only shows it then), so a wrong click loses nothing. */
  const happyEnding = (): CatInput["happyEnding"] => {
    const text = f.happyText.trim();
    if (!text && !f.happyPhoto) return undefined;
    const name = f.adopterName.trim();
    const town = f.adopterTown.trim();
    return {
      text,
      photo: f.happyPhoto ? { ...f.happyPhoto, alt: `${f.name || "Gato"} com a nova família` } : undefined,
      adopterConsent: f.adopterConsent && Boolean(name || town),
      adopterName: name || undefined,
      adopterTown: town || undefined,
    };
  };

  /** Kept as it was when the day did not change; a day typed in is stored at noon, so it reads as that day in Lisbon. */
  const adoptedAt = (): string | undefined => {
    if (f.status !== "adotado") return cat?.adoptedAt;
    if (cat?.adoptedAt && lisbonDay(cat.adoptedAt) === f.adoptedDay) return cat.adoptedAt;
    // Adopted today: the server writes down the exact moment.
    if (!cat?.adoptedAt && f.adoptedDay === lisbonDay()) return undefined;
    return `${f.adoptedDay}T12:00:00.000Z`;
  };
  const adopted = f.sex === "femea" ? "Adotada" : "Adotado";

  const save = useMutation({
    mutationFn: async () => {
      if (f.photos.length === 0) throw new Error("Adicione pelo menos uma fotografia.");
      if (f.photos.some((p) => p.alt.trim().length < 3)) throw new Error("Escreva uma descrição curta em cada fotografia.");
      if (f.energy === "outro" && !f.energyNote.trim()) throw new Error("Descreva o feitio em «Outro feitio», ou escolha uma das outras opções.");
      if (f.energy === "outro" && f.energyNote.trim().length > 120) throw new Error("O «Outro feitio» tem de ter no máximo 120 caracteres.");
      if (f.status === "adotado" && !f.adoptedDay) throw new Error(`Escolha o dia em que ${f.sex === "femea" ? "a" : "o"} ${f.name || "gato"} foi adotad${f.sex === "femea" ? "a" : "o"}.`);
      if (f.status === "adotado" && f.adoptedDay > lisbonDay()) throw new Error("O dia da adoção não pode ser no futuro.");
      if (f.status === "adotado" && f.arrivedAt && f.adoptedDay < f.arrivedAt) throw new Error("O dia da adoção é antes do dia em que chegou ao gatil. Confirme as duas datas.");
      if (f.status === "adotado" && f.happyPhoto && !f.happyText.trim()) throw new Error("Escreva umas palavras sobre o final feliz, ou tire a fotografia da família.");
      const input: CatInput = {
        slug: saved?.slug ?? slugify(f.name),
        name: f.name,
        sex: f.sex,
        ageYears: Number(f.ageYears),
        status: f.status,
        energy: f.energy,
        // Kept only with "Outro", so switching back to a usual answer leaves nothing hidden behind.
        energyNote: f.energy === "outro" ? f.energyNote.trim() : undefined,
        summary: f.summary,
        story: f.story,
        traits: f.traits.split(",").map((t) => t.trim()).filter(Boolean),
        goodWithKids: fromTri(f.kids),
        goodWithCats: fromTri(f.cats),
        goodWithDogs: fromTri(f.dogs),
        specialNeeds: f.specialNeeds || undefined,
        sterilized: f.sterilized,
        vaccinated: f.vaccinated,
        microchipped: f.microchipped,
        photos: f.photos.map(({ url, alt, focus, original, crop }) => ({ url, alt: alt.trim(), focus, original, crop })),
        seo: cat?.seo ?? {},
        arrivedAt: f.arrivedAt || undefined,
        listedAt: cat?.listedAt,
        adoptedAt: adoptedAt(),
        happyEnding: happyEnding(),
        translations: f.translations as CatInput["translations"],
      };
      if (saved) return api.updateCat(saved.id, input);
      const created = await api.createCat(input);
      // The post never comes back as a draft. The cat is already saved if this fails, so it does not stop.
      if (draft) await api.closeInstagramDraft(draft.id).catch(() => undefined);
      return created;
    },
    onSuccess: async (result) => {
      await qc.invalidateQueries({ queryKey: ["cats"] });
      if (draft) await qc.invalidateQueries({ queryKey: ["instagram"] });
      await onSaved?.(result);
      onClose();
    },
  });

  return (
    <form className="gn-stack gn-stack--m" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <div><Button variant="quiet" onClick={onClose}>← Voltar</Button></div>
      <h1>{saved ? `Editar ${saved.name}` : draft ? "Novo gato do Instagram" : origin?.title ?? "Novo gato"}</h1>
      {draft ? <DraftNotice draft={draft} /> : origin && !saved ? origin.notice : null}
      <TextField id="c-name" label="Nome" value={f.name} onChange={(e) => set("name", e.target.value)} hint={!saved && f.name ? `Endereço: ${catPath(slugify(f.name))}` : undefined} />
      <section className="gn-stack gn-stack--s" aria-labelledby="c-photos">
        <h2 id="c-photos">Fotografias</h2>
        <PhotoManager photos={f.photos} onChange={(photos) => set("photos", photos)} altFor={(n) => `${f.name || "Gato"}, foto ${n}`} previews={CAT_PREVIEWS} />
      </section>
      <ChoiceList name="c-status" legend="Situação" value={f.status} onChange={(v) => set("status", v)} options={statusOptions} />
      <ChoiceList name="c-sex" legend="Sexo" value={f.sex} onChange={(v) => set("sex", v)} options={[{ value: "femea", label: "Fêmea" }, { value: "macho", label: "Macho" }]} />
      <TextField
        id="c-arrived"
        label="Chegou ao gatil a"
        hint={`Aparece no site como "No gatil desde…".${cat?.listedAt ? ` Para adoção desde ${formatDate(cat.listedAt)}.` : ""}`}
        type="date"
        value={f.arrivedAt}
        onChange={(e) => set("arrivedAt", e.target.value)}
      />
      <TextField id="c-age" label="Idade (anos)" hint="Use 0 para bebés com menos de 1 ano." type="number" inputMode="numeric" value={f.ageYears} onChange={(e) => set("ageYears", e.target.value)} />
      <ChoiceList name="c-energy" legend="Feitio" value={f.energy} onChange={(v) => set("energy", v)} options={[{ value: "calmo", label: "Calmo" }, { value: "equilibrado", label: "Equilibrado" }, { value: "ativo", label: "Ativo e brincalhão" }, { value: "outro", label: "Outro (escrever)" }]} />
      {f.energy === "outro" ? (
        <TextField id="c-energy-note" label="Outro feitio" hint="Para casos especiais. Aparece no site em «Feitio». Por exemplo: desconfiado, só se aproxima de quem conhece." recommended={{ min: 3, max: 120 }} value={f.energyNote} onChange={(e) => set("energyNote", e.target.value)} />
      ) : null}
      <TextArea id="c-summary" label="Resumo (uma frase)" hint="Aparece nos cartões e no Google." rows={2} value={f.summary} onChange={(e) => set("summary", e.target.value)} recommended={{ min: 50, max: 160 }} />
      <TextArea id="c-story" label="História" rows={5} value={f.story} onChange={(e) => set("story", e.target.value)} />
      <TextField id="c-traits" label="Características" hint="Separadas por vírgulas: meigo, curioso, gosta de colo" value={f.traits} onChange={(e) => set("traits", e.target.value)} />
      <ChoiceList name="c-kids" legend="Dá-se bem com crianças?" value={f.kids} onChange={(v) => set("kids", v)} options={[...triOptions]} />
      <ChoiceList name="c-cats" legend="Dá-se bem com outros gatos?" value={f.cats} onChange={(v) => set("cats", v)} options={[...triOptions]} />
      <ChoiceList name="c-dogs" legend="Dá-se bem com cães?" value={f.dogs} onChange={(v) => set("dogs", v)} options={[...triOptions]} />
      <TextField id="c-special" label="Cuidados especiais (opcional)" value={f.specialNeeds} onChange={(e) => set("specialNeeds", e.target.value)} />
      <Checkbox id="c-ster" label="Esterilizado" checked={f.sterilized} onChange={(v) => set("sterilized", v)} />
      <Checkbox id="c-vac" label="Vacinado" checked={f.vaccinated} onChange={(v) => set("vaccinated", v)} />
      <Checkbox id="c-chip" label="Com chip" checked={f.microchipped} onChange={(v) => set("microchipped", v)} />
      {f.status === "adotado" ? (
        <section className="gn-stack gn-stack--s happy-ending" aria-labelledby="c-happy">
          <h2 id="c-happy">Final feliz</h2>
          <p className="small muted">Aparece no site em «Finais felizes» e na página d{f.sex === "femea" ? "a" : "o"} {f.name || "gato"}. Sem texto, o site mostra o resumo e a primeira fotografia.</p>
          <TextField
            id="c-adopted"
            label={`${adopted} a`}
            hint="O dia em que foi para casa da família. Pode ser uma data antiga. Os finais felizes aparecem no site do mais recente para o mais antigo."
            type="date"
            max={lisbonDay()}
            value={f.adoptedDay}
            onChange={(e) => set("adoptedDay", e.target.value)}
          />
          <TextArea id="c-happy-text" label="Como está agora?" hint="Por exemplo: a Mia já dorme no sofá e manda beijinhos a todos os voluntários." rows={3} value={f.happyText} onChange={(e) => set("happyText", e.target.value)} />
          <SinglePhoto label={`Fotografia d${f.sex === "femea" ? "a" : "o"} ${f.name || "gato"} com a nova família (opcional)`} value={f.happyPhoto} onChange={(p) => set("happyPhoto", p)} previews={HAPPY_ENDING_PREVIEWS} />
          <TextField id="c-adopter-name" label="Nome de quem adotou (opcional)" value={f.adopterName} onChange={(e) => set("adopterName", e.target.value)} />
          <TextField id="c-adopter-town" label="Terra (opcional)" value={f.adopterTown} onChange={(e) => set("adopterTown", e.target.value)} />
          <Checkbox id="c-adopter-ok" label="A família autorizou mostrar o nome e a terra no site" checked={f.adopterConsent} onChange={(v) => set("adopterConsent", v)} />
          {!f.adopterConsent && (f.adopterName || f.adopterTown) ? <p className="small">Sem esta autorização, o nome e a terra ficam guardados aqui mas não aparecem no site.</p> : null}
        </section>
      ) : null}
      <TranslationsPanel
        id="c-tr"
        fields={[
          { key: "summary", label: "Resumo" },
          { key: "story", label: "História", long: true },
          { key: "traits", label: "Características", list: true },
          ...(f.energy === "outro" && f.energyNote ? [{ key: "energyNote", label: "Outro feitio" }] : []),
          ...(f.specialNeeds ? [{ key: "specialNeeds", label: "Cuidados especiais" }] : []),
          ...(f.happyText ? [{ key: "happyEndingText", label: "Final feliz", long: true }] : []),
        ]}
        value={f.translations}
        onChange={(t) => set("translations", t)}
      />
      {save.isError ? <Notice tone="error" title="Não foi guardado">{errorMessage(save.error)}</Notice> : null}
      <div><Button type="submit" disabled={save.isPending}>{save.isPending ? "A guardar…" : "Guardar gato"}</Button></div>
    </form>
  );
}

/** Where the draft came from, and the post's own words to compare with. */
function DraftNotice({ draft }: { draft: InstagramDraft }) {
  return (
    <div className="gn-stack gn-stack--s">
      <Notice title="Rascunho feito a partir do Instagram">
        Preenchemos o que o texto da publicação parecia dizer. Confirme tudo, sobretudo a situação, a idade, o sexo e as vacinas, antes de guardar: só depois o gato aparece no site.
      </Notice>
      <details>
        <summary>Ver o texto da publicação de {formatDate(draft.postedAt)}</summary>
        <p className="instagram__caption">{draft.caption}</p>
        <p><a href={draft.permalink} target="_blank" rel="noopener noreferrer">Abrir no Instagram<span className="gn-sr-only"> (abre noutra janela)</span></a></p>
      </details>
    </div>
  );
}
