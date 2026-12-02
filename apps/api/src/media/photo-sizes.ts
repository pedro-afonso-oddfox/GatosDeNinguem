import sharp from "sharp";
import type { PhotoStore } from "./photo-store";

/**
 * Smaller copies of an uploaded photo, so phones never download the full 1600 px photo to show it in a card.
 * The site asks for one with `?w=480` (cards on phones), `?w=960` (cards on large screens, photos across a phone) or
 * `?w=1600` (the full photo, as WebP): a third to a tenth of the bytes of the original JPEG. Each copy is made the
 * first time it is asked for and kept next to the original, so it is made only once; old photos get them too.
 */
export const PHOTO_WIDTHS = [480, 960, 1600] as const;
export type PhotoWidth = (typeof PHOTO_WIDTHS)[number];

export const isPhotoWidth = (w: number): w is PhotoWidth => (PHOTO_WIDTHS as readonly number[]).includes(w);

/** Stored as `<photo>.w480.webp` beside `<photo>.jpg`. */
export const sizedName = (name: string, width: PhotoWidth) => `${name}.w${width}.webp`;

/** Makes one resized WebP copy of a photo. Never enlarges; keeps the photo's orientation; drops its metadata (GPS). */
export async function resizePhoto(original: Buffer, width: PhotoWidth): Promise<Buffer> {
  return sharp(original, { limitInputPixels: 40_000_000 })
    .rotate()
    .resize({ width, withoutEnlargement: true })
    .webp({ quality: 74, effort: 4 })
    .toBuffer();
}

/** The resized copy, made now if it does not exist yet; undefined when the photo itself does not exist. */
export async function readSized(store: PhotoStore, name: string, width: PhotoWidth): Promise<Buffer | undefined> {
  const kept = await store.read(sizedName(name, width));
  if (kept) return kept;
  const original = await store.read(name);
  if (!original) return undefined;
  let bytes: Buffer;
  try { bytes = await resizePhoto(original, width); } catch { return original; /* unreadable: send it as it is */ }
  // A copy bigger than the original (an already small photo) is not worth it.
  if (bytes.length >= original.length) return original;
  await store.save(sizedName(name, width), "image/webp", bytes).catch(() => undefined);
  return bytes;
}
