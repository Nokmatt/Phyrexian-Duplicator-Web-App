/** Seule origine admise pour une image, qu'elle vienne du réseau, du stockage ou d'un fichier. */
export const CARD_IMAGE_ORIGIN = "https://cards.scryfall.io/";
/**
 * Un nom imprimé et son coût, comme « {3}{B}{B} ». Coût vide : la carte n'en a pas.
 * Coût absent : inconnu, sur un deck enregistré avant l'affichage des coûts.
 */
export type CardPart = { name: string; manaCost?: string | undefined };
/** `parts` : une partie par face, deux pour une carte scindée ou une aventure. */
export type CardFace = {
  name: string;
  previewUrl: string;
  originalUrl: string;
  parts?: CardPart[] | undefined;
};
export type Card = {
  id: string;
  oracleId?: string | undefined;
  name: string;
  set: string;
  number: string;
  lang: string;
  faces: CardFace[];
};
