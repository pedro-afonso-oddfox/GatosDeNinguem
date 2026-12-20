import type { PhotoPreview } from "../components/PhotoEditor";

/**
 * The shapes in which each kind of photo shows, for the previews while cropping. Keep in step with the site's CSS
 * (apps/web/app/globals.css and packages/ui/src/styles.css): `aspect` is width ÷ height of that place.
 */
export const CAT_PREVIEWS: PhotoPreview[] = [
  { label: "Lista de gatos", aspect: 5 / 4, width: "10rem" },
  { label: "Ficha do gato", aspect: 4 / 3, width: "12rem" },
  { label: "Aviso de gato novo (telemóvel)", aspect: 3 / 2, width: "11rem" },
  { label: "Área dos voluntários", aspect: 1, width: "5rem" },
];

/** The full-width photos at the top of the home page: tall on phones, very wide on computers. */
export const GALLERY_PREVIEWS: PhotoPreview[] = [
  { label: "Telemóvel", aspect: 390 / 444, width: "8rem" },
  { label: "Tablet", aspect: 16 / 9, width: "12rem" },
  { label: "Computador", aspect: 1440 / 540, width: "18rem" },
];

export const PRODUCT_PREVIEWS: PhotoPreview[] = [
  { label: "Cartão da loja", aspect: 4 / 3, width: "10rem" },
  { label: "Página do artigo", aspect: 4 / 3, width: "12rem" },
];

export const NEWS_PREVIEWS: PhotoPreview[] = [
  { label: "Cartão das notícias", aspect: 4 / 3, width: "10rem" },
  { label: "Notícia (inteira)", width: "12rem" },
  { label: "Instagram", aspect: 1, width: "8rem" },
  { label: "Story", aspect: 9 / 16, width: "6rem" },
];

/** Social posts use the cropped photo as it is; these are how the networks show it in the feed and in stories. */
export const SOCIAL_PREVIEWS: PhotoPreview[] = [
  { label: "Facebook", width: "12rem" },
  { label: "Instagram", aspect: 1, width: "8rem" },
  { label: "Story", aspect: 9 / 16, width: "6rem" },
];

export const LETTER_PREVIEWS: PhotoPreview[] = [
  { label: "Novidade aos padrinhos", aspect: 4 / 3, width: "12rem" },
];

/** The family photo of a happy ending: the cards in Finais felizes, and the cat's page. */
export const HAPPY_ENDING_PREVIEWS: PhotoPreview[] = [
  { label: "Cartão de final feliz", aspect: 5 / 4, width: "10rem" },
  { label: "Ficha do gato", aspect: 4 / 3, width: "12rem" },
];
