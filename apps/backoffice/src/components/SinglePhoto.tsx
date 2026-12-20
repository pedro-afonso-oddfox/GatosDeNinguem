import { useId, useRef, useState } from "react";
import { Button, photoFocus } from "@gn/ui";
import { errorMessage, useApi } from "../lib/api";
import { photoSrc, preparePhoto } from "../lib/photos";
import { PhotoEditor, type PhotoPreview } from "./PhotoEditor";
import { adjustPhoto, initialAdjustment } from "./PhotoManager";

/** One photo and how it was adjusted. Pages that keep only an address use `url`: the cropped photo. */
export type AdjustedPhoto = { url: string; focus?: { x: number; y: number }; original?: string; crop?: { x: number; y: number; w: number; h: number } };

interface Props {
  label: string;
  hint?: string;
  value?: AdjustedPhoto;
  onChange: (photo: AdjustedPhoto | undefined) => void;
  /** Where the photo shows, previewed while cropping. */
  previews: PhotoPreview[];
  /** false when only the cropped photo is used as it is (social networks, emails): no centre step. */
  withFocus?: boolean;
  disabled?: boolean;
}

/**
 * A single photo field (a news photo, a post on the social networks, a letter to sponsors): choose or take a photo,
 * then «Recortar e centrar» it with a preview of every place it shows, like the cats' photos.
 */
export function SinglePhoto({ label, hint, value, onChange, previews, withFocus = true, disabled }: Props) {
  const api = useApi();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string>();

  async function pick(file: File | undefined) {
    if (!file) return;
    setError(undefined);
    setBusy(true);
    try {
      onChange({ url: (await api.uploadPhoto(await preparePhoto(file))).url });
      // A new photo opens straight in the editor, so it is checked before it goes out.
      setEditing(true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const managed = value ? { ...value, alt: label } : undefined;
  return (
    <div className="gn-stack gn-stack--s single-photo">
      <p className="gn-field__label">{label}</p>
      {hint ? <p className="small muted">{hint}</p> : null}
      {value ? <img className="single-photo__img" src={photoSrc(value.url)} alt="" {...photoFocus(value.focus)} /> : null}
      <label className="gn-sr-only" htmlFor={`${id}-file`}>Escolher fotografia: {label}</label>
      <input ref={input} id={`${id}-file`} className="gn-sr-only" type="file" accept="image/*" tabIndex={-1} onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
      <div className="photos__actions">
        <Button variant={value ? "quiet" : "secondary"} disabled={disabled || busy} onClick={() => input.current?.click()}>{value ? "Trocar fotografia" : "Escolher fotografia"}</Button>
        {value ? <Button variant="secondary" className="photos__adjust" disabled={disabled || busy} onClick={() => setEditing(true)}>Recortar e centrar</Button> : null}
        {value ? <Button variant="quiet" disabled={disabled || busy} onClick={() => onChange(undefined)}>Tirar a fotografia</Button> : null}
      </div>
      {busy ? <p className="small" role="status">A carregar a fotografia…</p> : null}
      {error ? <p className="gn-field__error">{error}</p> : null}
      {editing && managed ? (
        <PhotoEditor
          src={managed.original ?? managed.url}
          title={`Recortar e centrar: ${label.toLowerCase()}`}
          initial={initialAdjustment(managed)}
          previews={previews}
          withFocus={withFocus}
          onClose={() => setEditing(false)}
          onSave={async (adjustment) => {
            const { alt: _alt, caption: _c, hidden: _h, ...next } = await adjustPhoto(managed, adjustment, async (p) => (await api.uploadPhoto(p)).url);
            onChange(next);
            setEditing(false);
          }}
        />
      ) : null}
    </div>
  );
}
