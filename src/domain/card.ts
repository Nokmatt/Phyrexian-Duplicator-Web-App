/** Seule origine admise pour une image, qu'elle vienne du réseau, du stockage ou d'un fichier. */
export const CARD_IMAGE_ORIGIN = "https://cards.scryfall.io/";
export const GATHERER_IMAGE_ORIGIN = "https://gatherer-static.wizards.com/Cards/";
/** Marqueur transmis à l'écran : une image Gatherer sans l'aide ne peut pas être téléchargée. */
export const GATHERER_UNAVAILABLE = "gatherer-unavailable";
const GATHERER_IMAGE_PATTERN =
  /^https:\/\/gatherer-static\.wizards\.com\/Cards\/medium\/[0-9a-fA-F]{64}\.png$/;
/** Seule liste d'origines admises : Scryfall, ou Gatherer au fichier `medium/<64 hex>.png`. */
export function isCardImage(url: string): boolean {
  return url.startsWith(CARD_IMAGE_ORIGIN) || GATHERER_IMAGE_PATTERN.test(url);
}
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
