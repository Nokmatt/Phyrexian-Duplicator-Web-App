/** Seule origine admise pour une image, qu'elle vienne du réseau, du stockage ou d'un fichier. */
export const CARD_IMAGE_ORIGIN = "https://cards.scryfall.io/";
export type CardFace = { name: string; previewUrl: string; originalUrl: string };
export type Card = {
  id: string;
  name: string;
  set: string;
  number: string;
  lang: string;
  faces: CardFace[];
};
