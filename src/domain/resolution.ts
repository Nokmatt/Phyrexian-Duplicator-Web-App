import { CARD } from "./sheet.ts";

/** Taille d'une image, en pixels. */
export type ImageSize = { width: number; height: number };

/** Sous cette valeur, l'image risque d'être floue une fois imprimée. */
export const LOW_DPI = 200;

/** `CARD` est en points : 72 par pouce. */
const POINTS_PER_INCH = 72;

/** Points par pouce obtenus à la taille réelle d'une carte, sur le côté le moins bien servi. */
export function printDpi({ width, height }: ImageSize): number {
  const exact = Math.min(width / CARD.width, height / CARD.height) * POINTS_PER_INCH;
  // Jamais arrondi vers le haut : 199,7 n'atteint pas le seuil. Le reste infime du calcul, lui, ne compte pas.
  return Math.floor(exact + 1e-6);
}

/** La face la moins nette décide pour toute la carte. */
export function worstSize(sizes: ImageSize[]): ImageSize | undefined {
  return sizes.toSorted((a, b) => printDpi(a) - printDpi(b))[0];
}
