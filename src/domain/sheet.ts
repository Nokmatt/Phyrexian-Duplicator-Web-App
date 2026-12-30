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

/** Traits d'une feuille : épaisseur en points, gris de 0 (noir) à 1 (blanc). */
export type CutMarks = { segments: Segment[]; width: number; gray: number };

const MASSICOT = {
  width: 0.15 * POINTS_PER_MM,
  gray: 0,
  fromCard: 1.25 * POINTS_PER_MM,
  fromPageEdge: 1.5 * POINTS_PER_MM,
};
/** Mêmes traits courts que l'application de bureau, de 1 à 5 points de la carte. */
const HISTORIQUE = { width: 0.35, gray: 0.25, near: 1, far: 5 };

/** Bords des trois cartes sur un axe, sans doublon quand les cartes se touchent. */
function cardEdges(pageSize: number, cardSize: number, gap: number): number[] {
  const start = (pageSize - 3 * cardSize - 2 * gap) / 2;
  const edges = [0, 1, 2].flatMap((index) => {
    const edge = start + index * (cardSize + gap);
    return [edge, edge + cardSize];
  });
  return [...new Set(edges.map((edge) => Number(edge.toFixed(6))))];
}

/** Massicot : chaque bord traverse la marge, sur la grille entière même si la page est partielle. */
function massicotSegments(): Segment[] {
  const { fromCard, fromPageEdge } = MASSICOT;
  const xs = cardEdges(PAGE.width, CARD.width, 0);
  const ys = cardEdges(PAGE.height, CARD.height, 0);
  const left = Math.min(...xs) - fromCard;
  const right = Math.max(...xs) + fromCard;
  const bottom = Math.min(...ys) - fromCard;
  const top = Math.max(...ys) + fromCard;
  return [
    ...xs.flatMap((x) => [
      { x1: x, y1: fromPageEdge, x2: x, y2: bottom },
      { x1: x, y1: top, x2: x, y2: PAGE.height - fromPageEdge },
    ]),
    ...ys.flatMap((y) => [
      { x1: fromPageEdge, y1: y, x2: left, y2: y },
      { x1: right, y1: y, x2: PAGE.width - fromPageEdge, y2: y },
    ]),
  ];
}

/** Historique : traits courts autour des cartes présentes, du côté sans carte voisine. */
function historiqueSegments(cardCount: number): Segment[] {
  const { near, far } = HISTORIQUE;
  return Array.from({ length: cardCount }, (_, slot) => {
    const { x, y } = cardPosition(slot, GAP_MM.historique);
    const right = x + CARD.width;
    const top = y + CARD.height;
    const row = (x1: number, x2: number) => [y, top].map((at) => ({ x1, y1: at, x2, y2: at }));
    const column = (y1: number, y2: number) => [x, right].map((at) => ({ x1: at, y1, x2: at, y2 }));
    return [
      ...(slot % 3 === 0 ? row(x - far, x - near) : []),
      ...(slot % 3 === 2 || slot === cardCount - 1 ? row(right + near, right + far) : []),
      ...(slot < 3 ? column(top + near, top + far) : []),
      ...(slot + 3 >= cardCount ? column(y - far, y - near) : []),
    ];
  }).flat();
}

/** Traits de coupe d'une feuille, jamais sur une carte. */
export function cutMarks(profile: PrintProfile, cardCount: number): CutMarks {
  return profile === "massicot"
    ? { segments: massicotSegments(), width: MASSICOT.width, gray: MASSICOT.gray }
    : {
        segments: historiqueSegments(cardCount),
        width: HISTORIQUE.width,
        gray: HISTORIQUE.gray,
      };
}
