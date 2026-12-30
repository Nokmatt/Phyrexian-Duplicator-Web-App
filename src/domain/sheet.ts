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

export type PrintProfile = "historique" | "massicot";
/** Espace entre deux cartes, en millimètres. */
export const GAP_MM: Record<PrintProfile, number> = { historique: 0.508, massicot: 0 };

export type Surface = { imageUrl: string };
export type Placement = Surface & { x: number; y: number };

/** Une surface par face et par exemplaire, dans l'ordre de la liste. */
export function listSurfaces(
  entries: { quantity: number; faces: { originalUrl: string }[] }[],
): Surface[] {
  return entries.flatMap(({ quantity, faces }) =>
    Array.from({ length: quantity }, () =>
      faces.map((face) => ({ imageUrl: face.originalUrl })),
    ).flat(),
  );
}

/** Découpe les surfaces en pages de 9, dans l'ordre. */
export function layoutPages(surfaces: Surface[], profile: PrintProfile): Placement[][] {
  const pages: Placement[][] = [];
  for (let start = 0; start < surfaces.length; start += CARDS_PER_PAGE) {
    pages.push(
      surfaces
        .slice(start, start + CARDS_PER_PAGE)
        .map((surface, slot) => ({ ...surface, ...cardPosition(slot, GAP_MM[profile]) })),
    );
  }
  return pages;
}

export type Segment = { x1: number; y1: number; x2: number; y2: number };

const MARK_FROM_PAGE_EDGE = 3 * POINTS_PER_MM;
const MARK_FROM_GRID = 1 * POINTS_PER_MM;

/** Bords des trois cartes sur un axe, sans doublon quand les cartes se touchent. */
function cardEdges(pageSize: number, cardSize: number, gap: number): number[] {
  const start = (pageSize - 3 * cardSize - 2 * gap) / 2;
  const edges = [0, 1, 2].flatMap((index) => {
    const edge = start + index * (cardSize + gap);
    return [edge, edge + cardSize];
  });
  return [...new Set(edges.map((edge) => Number(edge.toFixed(6))))];
}

/** Traits de coupe, uniquement dans les marges, jamais sur une carte. */
export function cutMarks(profile: PrintProfile): Segment[] {
  const gap = GAP_MM[profile] * POINTS_PER_MM;
  const xs = cardEdges(PAGE.width, CARD.width, gap);
  const ys = cardEdges(PAGE.height, CARD.height, gap);
  const gridLeft = Math.min(...xs) - MARK_FROM_GRID;
  const gridRight = Math.max(...xs) + MARK_FROM_GRID;
  const gridBottom = Math.min(...ys) - MARK_FROM_GRID;
  const gridTop = Math.max(...ys) + MARK_FROM_GRID;
  return [
    ...xs.flatMap((x) => [
      { x1: x, y1: MARK_FROM_PAGE_EDGE, x2: x, y2: gridBottom },
      { x1: x, y1: gridTop, x2: x, y2: PAGE.height - MARK_FROM_PAGE_EDGE },
    ]),
    ...ys.flatMap((y) => [
      { x1: MARK_FROM_PAGE_EDGE, y1: y, x2: gridLeft, y2: y },
      { x1: gridRight, y1: y, x2: PAGE.width - MARK_FROM_PAGE_EDGE, y2: y },
    ]),
  ];
}
