/** Géométrie d'une feuille A4 de 9 cartes. Toutes les longueurs sont en points PDF (1/72 pouce). */
export const POINTS_PER_MM = 72 / 25.4;
export const PAGE = { width: 210 * POINTS_PER_MM, height: 297 * POINTS_PER_MM } as const;
export const CARD = { width: 180, height: 252 } as const;
export const CARDS_PER_PAGE = 9;

/** Position du coin bas gauche d'une carte, origine en bas à gauche de la page. */
export function cardPosition(slot: number, gapMm: number): { x: number; y: number } {
  if (!Number.isInteger(slot) || slot < 0 || slot >= CARDS_PER_PAGE)
    throw new RangeError("Emplacement hors de la feuille");
  const gap = gapMm * POINTS_PER_MM;
  const left = (PAGE.width - 3 * CARD.width - 2 * gap) / 2;
  const bottom = (PAGE.height - 3 * CARD.height - 2 * gap) / 2;
  const column = slot % 3;
  const row = Math.floor(slot / 3);
  return {
    x: left + column * (CARD.width + gap),
    y: bottom + (2 - row) * (CARD.height + gap),
  };
}
