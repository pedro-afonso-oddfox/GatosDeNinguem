/**
 * Lighter copies of photos uploaded in the back office: the API serves each one 480, 960 and 1600 px wide as WebP
 * (`?w=`). Given with `sizes` (how wide the photo shows), the browser downloads the smallest copy that is still
 * sharp on that screen. Photos from anywhere else are used as they are.
 */
const UPLOADED = /\/uploads\/[0-9a-f-]{36}\.(jpg|png|webp)$/;

export function photoSrcSet(src: string): string | undefined {
  if (!UPLOADED.test(src)) return undefined;
  return `${src}?w=480 480w, ${src}?w=960 960w, ${src}?w=1600 1600w`;
}

/** `srcSet` and `sizes` for an <img>, ready to spread; nothing for photos that have no lighter copies. */
export function photoSizes(src: string, sizes: string): { srcSet?: string; sizes?: string } {
  const srcSet = photoSrcSet(src);
  return srcSet ? { srcSet, sizes } : {};
}

/** Common widths: a card in the grid (one column on phones, up to four on wide screens), a photo across the page. */
export const SIZES_CARD = "(min-width: 64rem) 22rem, (min-width: 40rem) 45vw, 92vw";
export const SIZES_FULL = "100vw";

/**
 * Where a photo is cut when it is shown in another shape (a square card, a wide banner): around the point chosen in
 * the back office (usually the cat's face), in % from the left and from the top. Spread on the <img>, like photoSizes.
 */
export function photoFocus(focus?: { x: number; y: number }): { style?: { objectPosition: string } } {
  if (!focus) return {};
  const pct = (n: number) => `${Math.round(Math.min(100, Math.max(0, n)) * 10) / 10}%`;
  return { style: { objectPosition: `${pct(focus.x)} ${pct(focus.y)}` } };
}
