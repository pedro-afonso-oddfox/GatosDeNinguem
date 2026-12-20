import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Button, Modal, Notice } from "@gn/ui";
import { FULL_PHOTO, isFullPhoto, photoSrc, type CropArea } from "../lib/photos";

type Point = { x: number; y: number };
export type PhotoAdjustment = { crop: CropArea; focus: Point };

/** Shapes the crop frame can keep. "Deitada" is the shape of the cat cards on the site. */
const SHAPES = [
  { id: "toda", label: "Toda a fotografia" },
  { id: "deitada", label: "Deitada", aspect: 4 / 3 },
  { id: "quadrada", label: "Quadrada", aspect: 1 },
  { id: "livre", label: "Livre" },
] as const;
type ShapeId = (typeof SHAPES)[number]["id"];

/**
 * One place where the photo shows, drawn at that place's shape so the team sees the result before saving.
 * `aspect`: width ÷ height of that place; none when the photo shows whole there. `width`: size of the drawing.
 */
export type PhotoPreview = { label: string; aspect?: number; width: string };

/** Where a photo usually shows, when the page using the editor does not say. */
export const DEFAULT_PREVIEWS: PhotoPreview[] = [
  { label: "Cartão", aspect: 4 / 3, width: "10rem" },
  { label: "Pequena", aspect: 1, width: "5rem" },
  { label: "Larga", aspect: 16 / 9, width: "13rem" },
];

const MIN = 12;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const round = (n: number) => Math.round(n * 10) / 10;

interface Props {
  /** The whole (uncropped) photo. */
  src: string;
  title: string;
  /** Crop and centre as saved, in % of the whole photo. */
  initial: PhotoAdjustment;
  onClose: () => void;
  /** Saves; may take a while (the cropped photo is uploaded). Throws to show an error. */
  onSave: (adjustment: PhotoAdjustment) => Promise<void>;
  /** The places where this photo shows (see PhotoPreview). */
  previews?: PhotoPreview[];
  /**
   * false where only the cropped photo is used as it is (e.g. a post on Instagram): no "centre" step.
   * The previews then show the photo cut around its middle, as the site does.
   */
  withFocus?: boolean;
}

/**
 * Two big, simple steps for people who are not used to photo apps:
 * 1. Recortar: drag the frame (or its round corners) over the part to keep.
 * 2. Centro: tap the cat's face; the site always keeps that point in view.
 * Everything also works with the keyboard (arrow keys).
 */
export function PhotoEditor({ src, title, initial, onClose, onSave, previews = DEFAULT_PREVIEWS, withFocus = true }: Props) {
  const [step, setStep] = useState<1 | 2>(1);
  const [crop, setCrop] = useState<CropArea>(initial.crop);
  const [shape, setShape] = useState<ShapeId>(isFullPhoto(initial.crop) ? "toda" : "livre");
  /** The centre, in % of the WHOLE photo, so it stays on the same spot when the crop changes. */
  const [focus, setFocus] = useState<Point>(initial.focus);
  const [natural, setNatural] = useState<{ w: number; h: number }>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  const ratio = natural ? natural.w / natural.h : 4 / 3;
  /** A shape's width/height ratio, turned into % of this photo. */
  const pctRatio = (aspect: number) => aspect / ratio;
  const aspectOf = (id: ShapeId) => SHAPES.find((s) => s.id === id && "aspect" in s) as { aspect: number } | undefined;

  function chooseShape(id: ShapeId) {
    setShape(id);
    if (id === "toda") return setCrop(FULL_PHOTO);
    const locked = aspectOf(id);
    if (!locked) return;
    // The biggest frame of that shape that fits, centred on the chosen centre.
    const r = pctRatio(locked.aspect);
    let w = 100, h = w / r;
    if (h > 100) { h = 100; w = h * r; }
    setCrop({ x: round(clamp(focus.x - w / 2, 0, 100 - w)), y: round(clamp(focus.y - h / 2, 0, 100 - h)), w: round(w), h: round(h) });
  }

  /** Zoom in (factor below 1) or out around the middle of the frame, keeping its shape. */
  function zoomBy(factor: number) {
    if (shape === "toda") setShape("livre");
    setCrop((c) => zoomed(c, factor));
  }

  /** The centre seen inside the crop (what is saved), in %. */
  const inner: Point = !withFocus ? { x: 50, y: 50 } : { x: round(clamp(((focus.x - crop.x) / crop.w) * 100, 0, 100)), y: round(clamp(((focus.y - crop.y) / crop.h) * 100, 0, 100)) };
  /** Width/height of the cropped photo in pixels. */
  const cropAspect = (crop.w / crop.h) * ratio;

  // Live: changes while the frame or the centre moves.
  const preview = natural ? (
    <div>
      <p className="photo-editor__label">Assim vai aparecer:</p>
      <div className="photo-editor__previews">
        {previews.map((p) => (
          <figure key={p.label} className="photo-editor__preview" style={{ width: p.width }}>
            <div className="photo-editor__preview-box" style={{ aspectRatio: String(p.aspect ?? cropAspect) }}>
              <Cropped src={src} crop={crop} style={cover(cropAspect, p.aspect ?? cropAspect, inner)} />
            </div>
            <figcaption>{p.label}</figcaption>
          </figure>
        ))}
      </div>
    </div>
  ) : null;

  async function save() {
    setSaving(true);
    setError(undefined);
    try {
      await onSave({ crop: isFullPhoto(crop) ? FULL_PHOTO : crop, focus: inner });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível guardar.");
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={saving ? () => undefined : onClose} title={title}>
      {withFocus ? <ol className="photo-editor__steps" aria-label="Passos">
        <li><button type="button" className="photo-editor__step" aria-current={step === 1 ? "step" : undefined} onClick={() => setStep(1)}><span aria-hidden="true">1</span> Recortar</button></li>
        <li><button type="button" className="photo-editor__step" aria-current={step === 2 ? "step" : undefined} onClick={() => setStep(2)}><span aria-hidden="true">2</span> Centrar</button></li>
      </ol> : null}

      {step === 1 ? (
        <div className="gn-stack gn-stack--s">
          <p className="photo-editor__help">Use «Aproximar» para ver o gato mais de perto. Arraste o quadro para o pôr no sítio certo, ou puxe as bolas dos cantos. O que fica de fora não aparece.</p>
          <div className="photo-editor__shapes" role="group" aria-label="Forma do recorte">
            {SHAPES.map((s) => (
              <button key={s.id} type="button" className="photo-editor__shape" aria-pressed={shape === s.id} onClick={() => chooseShape(s.id)}>{s.label}</button>
            ))}
          </div>
          <div className="photo-editor__zoom" role="group" aria-label="Aproximar ou afastar">
            <Button variant="secondary" onClick={() => zoomBy(1 / 1.25)} disabled={crop.w <= MIN + 0.5 || crop.h <= MIN + 0.5}><span className="photo-editor__zoom-sign" aria-hidden="true">+</span> Aproximar</Button>
            <Button variant="secondary" onClick={() => zoomBy(1.25)} disabled={isFullPhoto(crop)}><span className="photo-editor__zoom-sign" aria-hidden="true">−</span> Afastar</Button>
          </div>
          <CropStage src={src} ratio={ratio} crop={crop} onLoad={setNatural} onChange={(c) => { setCrop(c); if (shape === "toda") setShape("livre"); }} lockedRatio={aspectOf(shape) ? pctRatio(aspectOf(shape)!.aspect) : undefined} />
          {preview}
          {withFocus ? (
            <div className="action-row">
              <Button variant="secondary" onClick={() => setStep(2)}>Seguinte: escolher o centro</Button>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="gn-stack gn-stack--s">
          <p className="photo-editor__help">Toque na cara do gato (ou no que é mais importante). Quando a fotografia aparece mais estreita ou mais larga, o site corta à volta deste ponto.</p>
          <FocusStage src={src} crop={crop} cropAspect={cropAspect} inner={inner} onChange={(p) => setFocus({ x: crop.x + (p.x / 100) * crop.w, y: crop.y + (p.y / 100) * crop.h })} />
          {preview}
        </div>
      )}

      {error ? <Notice tone="error" title="A fotografia não foi guardada">{error}</Notice> : null}
      <div className="action-row photo-editor__footer">
        <Button onClick={() => void save()} disabled={saving || !natural}>{saving ? "A guardar…" : "Guardar"}</Button>
        <Button variant="quiet" onClick={() => { setCrop(FULL_PHOTO); setShape("toda"); setFocus({ x: 50, y: 50 }); }} disabled={saving}>Desfazer tudo</Button>
        <Button variant="quiet" onClick={onClose} disabled={saving}>Cancelar</Button>
      </div>
      {saving ? <p className="muted" role="status">A guardar a fotografia…</p> : null}
    </Modal>
  );
}

/** The cropped part of the photo, filling its parent: the whole photo scaled and moved so only the crop shows. */
function Cropped({ src, crop, style }: { src: string; crop: CropArea; style?: CSSProperties }) {
  return (
    <div className="photo-editor__cropped" style={style}>
      <img src={photoSrc(src)} alt="" draggable={false} style={{ width: `${(100 / crop.w) * 100}%`, height: `${(100 / crop.h) * 100}%`, left: `${(-crop.x / crop.w) * 100}%`, top: `${(-crop.y / crop.h) * 100}%` }} />
    </div>
  );
}

/** Like CSS object-fit: cover + object-position, for a box of `box` shape showing a photo of `photo` shape. */
function cover(photo: number, box: number, focus: Point): CSSProperties {
  if (photo > box) {
    const w = (photo / box) * 100;
    return { width: `${w}%`, height: "100%", left: `${-(w - 100) * (focus.x / 100)}%`, top: 0 };
  }
  const h = (box / photo) * 100;
  return { width: "100%", height: `${h}%`, top: `${-(h - 100) * (focus.y / 100)}%`, left: 0 };
}

type Drag = { kind: "move" | "nw" | "ne" | "sw" | "se"; start: Point; crop: CropArea; rect: DOMRect };

function CropStage({ src, ratio, crop, lockedRatio, onLoad, onChange }: { src: string; ratio: number; crop: CropArea; lockedRatio?: number; onLoad: (n: { w: number; h: number }) => void; onChange: (c: CropArea) => void }) {
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | undefined>(undefined);

  function begin(kind: Drag["kind"], e: ReactPointerEvent) {
    e.preventDefault();
    e.stopPropagation();
    const rect = stage.current!.getBoundingClientRect();
    drag.current = { kind, start: { x: e.clientX, y: e.clientY }, crop, rect };
    (e.target as Element).setPointerCapture?.(e.pointerId);
  }

  function move(e: ReactPointerEvent) {
    const d = drag.current;
    if (!d) return;
    const dx = ((e.clientX - d.start.x) / d.rect.width) * 100;
    const dy = ((e.clientY - d.start.y) / d.rect.height) * 100;
    onChange(d.kind === "move" ? moved(d.crop, dx, dy) : resized(d.crop, d.kind, dx, dy, lockedRatio));
  }

  function keys(kind: Drag["kind"], e: KeyboardEvent) {
    const step = e.shiftKey ? 10 : 2;
    const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!delta) return;
    e.preventDefault();
    onChange(kind === "move" ? moved(crop, delta[0]!, delta[1]!) : resized(crop, kind, delta[0]!, delta[1]!, lockedRatio));
  }

  const end = () => { drag.current = undefined; };
  const corner = (kind: "nw" | "ne" | "sw" | "se", name: string) => (
    <span role="slider" tabIndex={0} aria-label={`Canto ${name}: use as setas para aumentar ou diminuir o recorte`} aria-valuenow={Math.round(crop.w)} aria-valuetext={`${Math.round(crop.w)}% da largura`} className={`photo-editor__handle photo-editor__handle--${kind}`} onPointerDown={(e) => begin(kind, e)} onKeyDown={(e) => keys(kind, e)} />
  );

  return (
    <div className="photo-editor__frame">
      <div ref={stage} className="photo-editor__stage" style={{ aspectRatio: String(ratio), ["--r" as string]: ratio } as CSSProperties} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
        <img src={photoSrc(src)} alt="" draggable={false} onLoad={(e) => onLoad({ w: e.currentTarget.naturalWidth || 4, h: e.currentTarget.naturalHeight || 3 })} />
        <div
          className="photo-editor__crop"
          style={{ left: `${crop.x}%`, top: `${crop.y}%`, width: `${crop.w}%`, height: `${crop.h}%` }}
          tabIndex={0}
          role="group"
          aria-label="Recorte: arraste ou use as setas para o mover"
          onPointerDown={(e) => begin("move", e)}
          onKeyDown={(e) => keys("move", e)}
        >
          <span className="photo-editor__grid" aria-hidden="true" />
          {corner("nw", "de cima à esquerda")}
          {corner("ne", "de cima à direita")}
          {corner("sw", "de baixo à esquerda")}
          {corner("se", "de baixo à direita")}
        </div>
      </div>
    </div>
  );
}

/** The frame made smaller (zoom in) or bigger (zoom out) around its middle; it keeps its shape and stays in the photo. */
export function zoomed(c: CropArea, factor: number): CropArea {
  const k = Math.max(Math.min(factor, 100 / c.w, 100 / c.h), MIN / c.w, MIN / c.h);
  const w = c.w * k, h = c.h * k;
  const cx = c.x + c.w / 2, cy = c.y + c.h / 2;
  return { x: round(clamp(cx - w / 2, 0, 100 - w)), y: round(clamp(cy - h / 2, 0, 100 - h)), w: round(w), h: round(h) };
}

function moved(c: CropArea, dx: number, dy: number): CropArea {
  return { ...c, x: round(clamp(c.x + dx, 0, 100 - c.w)), y: round(clamp(c.y + dy, 0, 100 - c.h)) };
}

/** Moves one corner; the opposite corner stays put. With a locked shape, the height follows the width. */
export function resized(c: CropArea, corner: "nw" | "ne" | "sw" | "se", dx: number, dy: number, lockedRatio?: number): CropArea {
  const left = corner === "nw" || corner === "sw";
  const top = corner === "nw" || corner === "ne";
  const ax = left ? c.x + c.w : c.x; // the corner that stays
  const ay = top ? c.y + c.h : c.y;
  const roomX = left ? ax : 100 - ax;
  const roomY = top ? ay : 100 - ay;
  let w = clamp(c.w + (left ? -dx : dx), MIN, roomX);
  let h = clamp(c.h + (top ? -dy : dy), MIN, roomY);
  if (lockedRatio) {
    h = w / lockedRatio;
    if (h > roomY) { h = roomY; w = h * lockedRatio; }
    if (h < MIN) { h = MIN; w = Math.min(roomX, h * lockedRatio); }
  }
  return { x: round(left ? ax - w : ax), y: round(top ? ay - h : ay), w: round(w), h: round(h) };
}

function FocusStage({ src, crop, cropAspect, inner, onChange }: { src: string; crop: CropArea; cropAspect: number; inner: Point; onChange: (p: Point) => void }) {
  const stage = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  function pick(e: ReactPointerEvent) {
    const r = stage.current!.getBoundingClientRect();
    onChange({ x: round(clamp(((e.clientX - r.left) / r.width) * 100, 0, 100)), y: round(clamp(((e.clientY - r.top) / r.height) * 100, 0, 100)) });
  }

  function keys(e: KeyboardEvent) {
    const step = e.shiftKey ? 10 : 2;
    const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!delta) return;
    e.preventDefault();
    onChange({ x: clamp(inner.x + delta[0]!, 0, 100), y: clamp(inner.y + delta[1]!, 0, 100) });
  }

  return (
    <div className="photo-editor__frame">
      <div
        ref={stage}
        className="photo-editor__stage photo-editor__stage--focus"
        style={{ aspectRatio: String(cropAspect), ["--r" as string]: cropAspect } as CSSProperties}
        onPointerDown={(e) => { e.preventDefault(); dragging.current = true; e.currentTarget.setPointerCapture?.(e.pointerId); pick(e); }}
        onPointerMove={(e) => { if (dragging.current) pick(e); }}
        onPointerUp={() => { dragging.current = false; }}
        onPointerCancel={() => { dragging.current = false; }}
      >
        <Cropped src={src} crop={crop} style={{ inset: 0 }} />
        <span
          className="photo-editor__focus"
          style={{ left: `${inner.x}%`, top: `${inner.y}%` }}
          role="slider"
          tabIndex={0}
          aria-label="Centro da fotografia: toque na fotografia ou use as setas"
          aria-valuenow={Math.round(inner.x)}
          aria-valuetext={`${Math.round(inner.x)}% da esquerda, ${Math.round(inner.y)}% de cima`}
          onKeyDown={keys}
        />
      </div>
    </div>
  );
}
