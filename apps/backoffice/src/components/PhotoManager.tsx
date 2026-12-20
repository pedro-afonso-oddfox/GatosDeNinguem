import { useId, useRef, useState, type DragEvent } from "react";
import { Button, Checkbox, Notice, TextField, photoFocus } from "@gn/ui";
import { errorMessage, useApi } from "../lib/api";
import { FULL_PHOTO, cropPhoto, isFullPhoto, photoSrc, preparePhoto, type CropArea } from "../lib/photos";
import { PhotoEditor, type PhotoAdjustment, type PhotoPreview } from "./PhotoEditor";

export interface ManagedPhoto {
  url: string;
  alt: string;
  caption?: string;
  hidden?: boolean;
  /** The point kept in view on the site, in % of the photo. */
  focus?: { x: number; y: number };
  /** After a crop: the whole photo and the part kept (in % of it). */
  original?: string;
  crop?: CropArea;
}

const sameCrop = (a: CropArea, b: CropArea) => Math.abs(a.x - b.x) < 0.2 && Math.abs(a.y - b.y) < 0.2 && Math.abs(a.w - b.w) < 0.2 && Math.abs(a.h - b.h) < 0.2;

/** The photo after a crop/centre change. A new crop is cut from the whole photo and uploaded as a new photo. */
export async function adjustPhoto(photo: ManagedPhoto, { crop, focus }: PhotoAdjustment, upload: (p: { type: string; data: string }) => Promise<string>): Promise<ManagedPhoto> {
  const whole = photo.original ?? photo.url;
  const { original: _o, crop: _c, focus: _f, ...rest } = photo;
  const centred = Math.abs(focus.x - 50) < 0.5 && Math.abs(focus.y - 50) < 0.5 ? {} : { focus };
  if (isFullPhoto(crop)) return { ...rest, url: whole, ...centred };
  if (photo.crop && photo.original && sameCrop(photo.crop, crop)) return { ...rest, url: photo.url, original: whole, crop, ...centred };
  const url = await upload(await cropPhoto(whole, crop));
  return { ...rest, url, original: whole, crop, ...centred };
}

interface Props {
  photos: ManagedPhoto[];
  onChange: (photos: ManagedPhoto[]) => void;
  /** Suggested description for a new photo, e.g. "Mia, foto 2". */
  altFor: (position: number) => string;
  /** Show a caption field and a show/hide switch on each photo (used by the shelter carousel). */
  withCaption?: boolean;
  /** Label of the first photo, e.g. "Foto principal". */
  firstLabel?: string;
  /** Where these photos show on the site, previewed while cropping (see PhotoEditor). */
  previews?: PhotoPreview[];
}

/**
 * Add, replace, reorder and remove photos. Works with a phone camera: the file picker
 * offers "Tirar fotografia", and photos are resized before upload.
 */
export function PhotoManager({ photos, onChange, altFor, withCaption, firstLabel = "Foto principal", previews }: Props) {
  const api = useApi();
  const id = useId();
  const addInput = useRef<HTMLInputElement>(null);
  const replaceInput = useRef<HTMLInputElement>(null);
  const [replacing, setReplacing] = useState<number>();
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const [editing, setEditing] = useState<number>();
  const [dropping, setDropping] = useState(false);
  const [added, setAdded] = useState<string>();

  async function upload(file: File) {
    const { url } = await api.uploadPhoto(await preparePhoto(file));
    return url;
  }

  async function add(files: FileList | null) {
    if (!files?.length) return;
    setError(undefined);
    setAdded(undefined);
    const added: ManagedPhoto[] = [];
    try {
      for (const [i, file] of [...files].entries()) {
        setBusy(`A carregar ${i + 1} de ${files.length}…`);
        added.push({ url: await upload(file), alt: altFor(photos.length + added.length + 1) });
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      if (added.length) {
        onChange([...photos, ...added]);
        setAdded(added.length === 1 ? "1 fotografia adicionada." : `${added.length} fotografias adicionadas.`);
      }
      setBusy(undefined);
    }
  }

  async function replace(files: FileList | null) {
    const index = replacing;
    if (!files?.[0] || index === undefined) return;
    setError(undefined);
    setBusy("A trocar a fotografia…");
    try {
      const url = await upload(files[0]);
      // A new photo starts whole and centred.
      onChange(photos.map((p, i) => (i === index ? { alt: p.alt, caption: p.caption, hidden: p.hidden, url } : p)));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(undefined);
      setReplacing(undefined);
    }
  }

  const move = (from: number, to: number) => {
    const next = [...photos];
    const [p] = next.splice(from, 1);
    next.splice(to, 0, p!);
    onChange(next);
  };
  function drop(e: DragEvent) {
    e.preventDefault();
    setDropping(false);
    if (!busy) void add(e.dataTransfer.files);
  }

  const patch = (index: number, changes: Partial<ManagedPhoto>) => onChange(photos.map((p, i) => (i === index ? { ...p, ...changes } : p)));

  return (
    <div className="photos gn-stack gn-stack--s">
      {photos.length === 0 ? <p className="muted">Ainda não há fotografias.</p> : null}
      <ol className="photos__list">
        {photos.map((p, i) => {
          const n = i + 1;
          return (
            <li key={`${p.url}-${i}`} className={p.hidden ? "photos__item photos__item--hidden" : "photos__item"} aria-label={`Fotografia ${n}`}>
              <div className="photos__media">
                <img src={photoSrc(p.url)} alt="" {...photoFocus(p.focus)} />
                {p.hidden ? <span className="photos__badge photos__badge--quiet">Escondida</span> : i === 0 ? <span className="photos__badge">{firstLabel}</span> : <span className="photos__badge photos__badge--quiet">{n}</span>}
              </div>
              <div className="gn-stack gn-stack--s">
                <TextField id={`${id}-alt-${i}`} label={`Descrição da fotografia ${n}`} hint={i === 0 ? "Para quem não vê a imagem e para o Google." : undefined} value={p.alt} onChange={(e) => patch(i, { alt: e.target.value })} />
                {withCaption ? <TextField id={`${id}-cap-${i}`} label={`Legenda da fotografia ${n} (opcional)`} value={p.caption ?? ""} onChange={(e) => patch(i, { caption: e.target.value || undefined })} /> : null}
                {withCaption ? <Checkbox id={`${id}-show-${i}`} label={`Mostrar no site (fotografia ${n})`} checked={!p.hidden} onChange={(v) => patch(i, { hidden: v ? undefined : true })} /> : null}
                <Button variant="secondary" className="photos__adjust" disabled={!!busy} onClick={() => setEditing(i)}>
                  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M6 2v16h16M2 6h16v16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
                  Recortar e centrar<span className="gn-sr-only"> a fotografia {n}</span>
                </Button>
                <div className="photos__actions">
                  {i > 0 ? <Button variant="secondary" onClick={() => move(i, 0)}>Tornar principal<span className="gn-sr-only"> (fotografia {n})</span></Button> : null}
                  {i > 0 ? <Button variant="quiet" onClick={() => move(i, i - 1)} aria-label={`Mover fotografia ${n} para cima`}>↑</Button> : null}
                  {i < photos.length - 1 ? <Button variant="quiet" onClick={() => move(i, i + 1)} aria-label={`Mover fotografia ${n} para baixo`}>↓</Button> : null}
                  <Button variant="quiet" disabled={!!busy} onClick={() => { setReplacing(i); replaceInput.current?.click(); }}>Trocar<span className="gn-sr-only"> fotografia {n}</span></Button>
                  <Button variant="quiet" onClick={() => onChange(photos.filter((_, j) => j !== i))}>Apagar<span className="gn-sr-only"> fotografia {n}</span></Button>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      <label className="gn-sr-only" htmlFor={`${id}-add`}>Escolher fotografias para adicionar</label>
      <input ref={addInput} id={`${id}-add`} className="gn-sr-only" type="file" accept="image/*" multiple tabIndex={-1} onChange={(e) => { void add(e.target.files); e.target.value = ""; }} />
      <label className="gn-sr-only" htmlFor={`${id}-replace`}>Escolher fotografia para trocar</label>
      <input ref={replaceInput} id={`${id}-replace`} className="gn-sr-only" type="file" accept="image/*" tabIndex={-1} onChange={(e) => { void replace(e.target.files); e.target.value = ""; }} />
      <div
        className={dropping ? "photos__add photos__add--over" : "photos__add"}
        onDragOver={(e) => { e.preventDefault(); setDropping(true); }}
        onDragLeave={() => setDropping(false)}
        onDrop={drop}
      >
        <Button disabled={!!busy} onClick={() => addInput.current?.click()}>
          <span className="photos__plus" aria-hidden="true">+</span> {photos.length ? "Adicionar mais fotografias" : "Adicionar fotografias"}
        </Button>
        <p className="photos__add-help">Pode escolher <strong>várias de uma vez</strong>: toque em cada fotografia para a marcar e depois em «Adicionar» ou «Concluído». No computador, também pode arrastar as fotografias para aqui.</p>
        {busy ? <p className="photos__status" role="status">{busy}</p> : added ? <p className="photos__status" role="status">{added}</p> : null}
      </div>
      <p className="small muted">A primeira fotografia é a que aparece nos cartões e no Google. Em cada uma, «Recortar e centrar» escolhe a parte que aparece no site.</p>
      {error ? <Notice tone="error" title="A fotografia não foi carregada">{error}</Notice> : null}
      {editing !== undefined && photos[editing] ? (
        <PhotoEditor
          key={editing}
          src={photos[editing]!.original ?? photos[editing]!.url}
          title={`Recortar e centrar a fotografia ${editing + 1}`}
          initial={initialAdjustment(photos[editing]!)}
          previews={previews}
          onClose={() => setEditing(undefined)}
          onSave={async (adjustment) => {
            const index = editing;
            const next = await adjustPhoto(photos[index]!, adjustment, async (p) => (await api.uploadPhoto(p)).url);
            onChange(photos.map((p, i) => (i === index ? next : p)));
            setEditing(undefined);
          }}
        />
      ) : null}
    </div>
  );
}

/** The editor works on the whole photo: the saved centre is inside the crop, so turn it into % of the whole. */
export function initialAdjustment(p: ManagedPhoto): PhotoAdjustment {
  const crop = p.original && p.crop ? p.crop : FULL_PHOTO;
  const f = p.focus ?? { x: 50, y: 50 };
  return { crop, focus: { x: crop.x + (f.x / 100) * crop.w, y: crop.y + (f.y / 100) * crop.h } };
}
