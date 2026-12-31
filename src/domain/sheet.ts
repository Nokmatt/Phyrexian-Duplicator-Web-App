/** Géométrie d'une feuille A4 de 9 cartes. Toutes les longueurs sont en points PDF (1/72 pouce). */
export const POINTS_PER_MM = 72 / 25.4;
export const PAGE = { width: 210 * POINTS_PER_MM, height: 297 * POINTS_PER_MM } as const;
export const CARD = { width: 180, height: 252 } as const;
export const CARDS_PER_PAGE = 9;

/** Bornes en millimètres de chaque réglage. Le pas est celui des flèches ; 0,508 reste permis. */
export const PRINT_LIMITS = {
  gapMm: { min: 0, max: 5, step: 0.25 },
  thicknessMm: { min: 0.1, max: 1, step: 0.05 },
  fromCardMm: { min: 0, max: 5, step: 0.25 },
  fromPageMm: { min: 0, max: 8, step: 0.25 },
  offsetXMm: { min: -9.75, max: 9.75, step: 0.25 },
  offsetYMm: { min: -15.15, max: 15.15, step: 0.25 },
  backOffsetXMm: { min: -5, max: 5, step: 0.1 },
  backOffsetYMm: { min: -5, max: 5, step: 0.1 },
} as const;
export type PrintField = keyof typeof PRINT_LIMITS;

/** `long` : du bord de la feuille à la carte. `short` : petits traits de l'application de bureau. */
export type MarkStyle = "long" | "short" | "none";
export type PrintSettings = Record<PrintField, number> & {
  marks: MarkStyle;
  /** Recto verso, retourné sur le bord long. */
  duplex: boolean;
  /** Mire de 50 mm sur la première feuille, pour vérifier l'échelle de l'imprimante. */
  ruler: boolean;
  /** Images en JPEG : un fichier bien plus petit. */
  light: boolean;
};

export const MASSICOT: PrintSettings = {
  gapMm: 0,
  marks: "long",
  thicknessMm: 0.15,
  fromCardMm: 1.25,
  fromPageMm: 1.5,
  offsetXMm: 0,
  offsetYMm: 0,
  duplex: false,
  backOffsetXMm: 0,
  backOffsetYMm: 0,
  ruler: false,
  light: false,
};
/** Rendu de l'application de bureau. */
export const HISTORIQUE: PrintSettings = { ...MASSICOT, gapMm: 0.508, marks: "short" };

type Layout = Pick<PrintSettings, "gapMm" | "offsetXMm" | "offsetYMm">;

/** Coin bas gauche de la grille. Un décalage positif va vers la droite et vers le haut. */
function gridOrigin({ gapMm, offsetXMm, offsetYMm }: Layout) {
  const gap = gapMm * POINTS_PER_MM;
  return {
    gap,
    left: (PAGE.width - 3 * CARD.width - 2 * gap) / 2 + offsetXMm * POINTS_PER_MM,
    bottom: (PAGE.height - 3 * CARD.height - 2 * gap) / 2 + offsetYMm * POINTS_PER_MM,
  };
}

/** Position du coin bas gauche d'une carte, origine en bas à gauche de la page. */
export function cardPosition(slot: number, layout: Layout): { x: number; y: number } {
  if (!Number.isInteger(slot) || slot < 0 || slot >= CARDS_PER_PAGE)
    throw new RangeError("Emplacement hors de la feuille");
  const { gap, left, bottom } = gridOrigin(layout);
  const column = slot % 3;
  const row = Math.floor(slot / 3);
  return {
    x: left + column * (CARD.width + gap),
    y: bottom + (2 - row) * (CARD.height + gap),
  };
}

export type PrintProblem =
  | { code: "range"; field: PrintField }
  /** `page` : la grille sort de la feuille. `marks` : plus de place pour les traits. */
  | { code: "page" | "marks" | "overlap" };

/** Réglages impossibles à imprimer. Rien n'est corrigé en silence. */
export function printProblems(settings: PrintSettings): PrintProblem[] {
  const fields = (Object.keys(PRINT_LIMITS) as PrintField[]).filter((field) => {
    const { min, max } = PRINT_LIMITS[field];
    return !(settings[field] >= min && settings[field] <= max);
  });
  if (fields.length > 0) return fields.map((field) => ({ code: "range", field }));

  const problems: PrintProblem[] = [];
  const { gapMm, marks, duplex, offsetXMm, offsetYMm, backOffsetXMm, backOffsetYMm } = settings;
  const marginX = 9.75 - gapMm;
  const marginY = 15.15 - gapMm;
  // Comparer en micromètres : 9,75 − 5 ne doit pas perdre un cas limite.
  const below = (a: number, b: number) => Math.round(a * 1000) < Math.round(b * 1000);
  const isOut = (x: number, y: number) =>
    below(marginX, Math.abs(x)) || below(marginY, Math.abs(y));
  if (
    isOut(offsetXMm, offsetYMm) ||
    (duplex && isOut(backOffsetXMm - offsetXMm, offsetYMm + backOffsetYMm))
  )
    problems.push({ code: "page" });
  const smallest = Math.min(marginX - Math.abs(offsetXMm), marginY - Math.abs(offsetYMm));
  const needed =
    marks === "long" ? settings.fromCardMm + settings.fromPageMm : SHORT_MARK.far / POINTS_PER_MM;
  if (marks !== "none" && !below(needed, smallest)) problems.push({ code: "marks" });
  if (marks === "long" && gapMm > 0 && !below(settings.thicknessMm, gapMm))
    problems.push({ code: "overlap" });
  return problems;
}

/** Relit des réglages enregistrés : une valeur illisible ou hors bornes reprend celle de Massicot. */
export function readPrintSettings(raw: unknown): PrintSettings {
  const saved = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const settings = { ...MASSICOT };
  for (const field of Object.keys(PRINT_LIMITS) as PrintField[]) {
    const value = saved[field];
    const { min, max } = PRINT_LIMITS[field];
    if (typeof value === "number" && value >= min && value <= max) settings[field] = value;
  }
  if (saved.marks === "short" || saved.marks === "none") settings.marks = saved.marks;
  settings.duplex = saved.duplex === true;
  settings.ruler = saved.ruler === true;
  settings.light = saved.light === true;
  return settings;
}

export type Surface = { imageUrl: string; previewUrl: string };
export type Placement = Surface & { x: number; y: number };
type PrintedEntry = { quantity: number; faces: { originalUrl: string; previewUrl: string }[] };

/** Dos classique de Magic, donné à une carte sans deuxième face en recto verso. */
export const CARD_BACK: Surface = {
  imageUrl: "https://backs.scryfall.io/png/0/a/0aeebaf5-8c7d-4636-9e82-8c27447861f7.png",
  previewUrl: "https://backs.scryfall.io/normal/0/a/0aeebaf5-8c7d-4636-9e82-8c27447861f7.jpg",
};

/** Une surface par face et par exemplaire, dans l'ordre de la liste. */
export function listSurfaces(entries: PrintedEntry[]): Surface[] {
  return entries.flatMap(({ quantity, faces }) =>
    Array.from({ length: quantity }, () =>
      faces.map(({ originalUrl, previewUrl }) => ({ imageUrl: originalUrl, previewUrl })),
    ).flat(),
  );
}

/** Une paire recto et verso par exemplaire physique. */
function listCopies(
  entries: PrintedEntry[],
  cardBack: Surface,
): { front: Surface; back: Surface }[] {
  return entries.flatMap(({ quantity, faces }) => {
    const [front, back = cardBack] = listSurfaces([{ quantity: 1, faces }]);
    return front ? Array.from({ length: quantity }, () => ({ front, back })) : [];
  });
}

/** Découpe en feuilles de 9, dans l'ordre. */
function inSheets<Item>(items: Item[]): Item[][] {
  return Array.from({ length: Math.ceil(items.length / CARDS_PER_PAGE) }, (_, index) =>
    items.slice(index * CARDS_PER_PAGE, (index + 1) * CARDS_PER_PAGE),
  );
}

export type Segment = { x1: number; y1: number; x2: number; y2: number };

/** Traits d'une page : épaisseur en points, gris de 0 (noir) à 1 (blanc). */
export type CutMarks = { segments: Segment[]; width: number; gray: number };

/** Traits courts de l'application de bureau, de 1 à 5 points de la carte. */
const SHORT_MARK = { width: 0.35, gray: 0.25, near: 1, far: 5 };

/** Bords des trois cartes sur un axe, sans doublon quand les cartes se touchent. */
function cardEdges(start: number, cardSize: number, gap: number): number[] {
  const edges = [0, 1, 2].flatMap((index) => {
    const edge = start + index * (cardSize + gap);
    return [edge, edge + cardSize];
  });
  return [...new Set(edges.map((edge) => Number(edge.toFixed(6))))];
}

/** Chaque bord traverse la marge, sur la grille entière même si la page est partielle. */
function longSegments(settings: PrintSettings): Segment[] {
  const { gap, left: gridLeft, bottom: gridBottom } = gridOrigin(settings);
  const fromCard = settings.fromCardMm * POINTS_PER_MM;
  const fromPage = settings.fromPageMm * POINTS_PER_MM;
  const xs = cardEdges(gridLeft, CARD.width, gap);
  const ys = cardEdges(gridBottom, CARD.height, gap);
  const left = Math.min(...xs) - fromCard;
  const right = Math.max(...xs) + fromCard;
  const bottom = Math.min(...ys) - fromCard;
  const top = Math.max(...ys) + fromCard;
  return [
    ...xs.flatMap((x) => [
      { x1: x, y1: fromPage, x2: x, y2: bottom },
      { x1: x, y1: top, x2: x, y2: PAGE.height - fromPage },
    ]),
    ...ys.flatMap((y) => [
      { x1: fromPage, y1: y, x2: left, y2: y },
      { x1: right, y1: y, x2: PAGE.width - fromPage, y2: y },
    ]),
  ];
}

/** Traits courts autour des cartes présentes, du côté sans carte voisine. */
function shortSegments(settings: PrintSettings, cardCount: number): Segment[] {
  const { near, far } = SHORT_MARK;
  return Array.from({ length: cardCount }, (_, slot) => {
    const { x, y } = cardPosition(slot, settings);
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

/** Traits de coupe d'une page, jamais sur une carte. */
export function cutMarks(settings: PrintSettings, cardCount: number): CutMarks {
  const { width, gray } = SHORT_MARK;
  if (settings.marks === "short")
    return { segments: shortSegments(settings, cardCount), width, gray };
  return {
    segments: settings.marks === "long" ? longSegments(settings) : [],
    width: settings.thicknessMm * POINTS_PER_MM,
    gray: 0,
  };
}

/** Mire de 50 mm, au milieu de la plus grande marge du haut ou du bas, entre deux traits. */
function rulerSegment(settings: PrintSettings): Segment {
  const { gap, left, bottom } = gridOrigin(settings);
  const top = PAGE.height - (bottom + 3 * CARD.height + 2 * gap);
  // À marges égales, le bas : un arrondi ne doit pas changer de côté.
  const y = bottom >= top - 0.001 ? bottom / 2 : PAGE.height - top / 2;
  const middle = left + 1.5 * CARD.width + gap;
  const half = 25 * POINTS_PER_MM;
  return { x1: middle - half, y1: y, x2: middle + half, y2: y };
}

/** Une page du PDF, dans l'ordre d'impression. L'aperçu et le PDF lisent le même plan. */
export type PrintPage = {
  placements: Placement[];
  marks: CutMarks | null;
  ruler: Segment | null;
};

/** Plan complet : une page par feuille, ou recto puis verso en recto verso. */
export function planPages(
  entries: PrintedEntry[],
  settings: PrintSettings,
  cardBack: Surface = CARD_BACK,
): PrintPage[] {
  const place = (surfaces: Surface[]) =>
    surfaces.map((surface, slot) => ({ ...surface, ...cardPosition(slot, settings) }));
  const front = (surfaces: Surface[], sheet: number): PrintPage => ({
    placements: place(surfaces),
    marks: settings.marks === "none" ? null : cutMarks(settings, surfaces.length),
    ruler: settings.ruler && sheet === 0 ? rulerSegment(settings) : null,
  });
  if (!settings.duplex) return inSheets(listSurfaces(entries)).map(front);
  return inSheets(listCopies(entries, cardBack)).flatMap((copies, sheet) => [
    front(
      copies.map((copy) => copy.front),
      sheet,
    ),
    {
      // Le verso est retourné sur le bord long : les colonnes s'inversent, pas les images.
      placements: place(copies.map((copy) => copy.back)).map((placement) => ({
        ...placement,
        x: PAGE.width - placement.x - CARD.width + settings.backOffsetXMm * POINTS_PER_MM,
        y: placement.y + settings.backOffsetYMm * POINTS_PER_MM,
      })),
      marks: null,
      ruler: null,
    },
  ]);
}
