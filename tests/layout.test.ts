import { expect, test } from "vitest";
import {
  CARD,
  CARD_BACK,
  cardPosition,
  cutMarks,
  HISTORIQUE,
  listSurfaces,
  MASSICOT,
  PAGE,
  POINTS_PER_MM,
  type PrintProblem,
  type PrintSettings,
  planPages,
  printProblems,
  readPrintSettings,
  type Segment,
} from "../src/domain/sheet.ts";

const faces = (...urls: string[]) => urls.map((url) => ({ originalUrl: url, previewUrl: url }));
const cards = (count: number) => [{ quantity: count, faces: faces("a") }];
const profiles = { historique: HISTORIQUE, massicot: MASSICOT };
type Profile = keyof typeof profiles;

test.each([
  [0, 0],
  [1, 1],
  [8, 1],
  [9, 1],
  [10, 2],
  [19, 3],
])("%i cartes donnent %i pages, le double en recto verso", (count, pages) => {
  expect(planPages(cards(count), MASSICOT)).toHaveLength(pages);
  expect(planPages(cards(count), { ...MASSICOT, duplex: true })).toHaveLength(2 * pages);
});

test("les deux faces de chaque exemplaire se suivent", () => {
  const listed = listSurfaces([{ quantity: 2, faces: faces("face 1", "face 2") }]);
  expect(listed.map((surface) => surface.imageUrl)).toEqual([
    "face 1",
    "face 2",
    "face 1",
    "face 2",
  ]);
});

test.each<[Profile, number]>([
  ["historique", 0.508],
  ["massicot", 0],
])("profil %s : espace de %f mm à 0,001 point près", (profile, gapMm) => {
  const [page] = planPages(cards(2), profiles[profile]);
  const gap = (page?.placements[1]?.x ?? 0) - (page?.placements[0]?.x ?? 0) - CARD.width;
  expect(Math.abs(gap - gapMm * POINTS_PER_MM)).toBeLessThan(0.001);
});

const mm = (points: number) => points / POINTS_PER_MM;
const lengthOf = ({ x1, y1, x2, y2 }: Segment) => Math.hypot(x2 - x1, y2 - y1);

test.each<[Profile, number, number]>([
  ["historique", 9, 24],
  ["massicot", 9, 16],
  ["massicot", 1, 16],
  ["historique", 1, 8],
  ["historique", 4, 20],
])("profil %s, %i cartes : %i traits, aucun sur une carte", (profile, cardCount, count) => {
  const { segments } = cutMarks(profiles[profile], cardCount);
  expect(segments).toHaveLength(count);
  const [page] = planPages(cards(cardCount), profiles[profile]);
  const touching = segments.filter((mark) =>
    page?.placements.some(
      (card) =>
        Math.max(mark.x1, mark.x2) >= card.x &&
        Math.min(mark.x1, mark.x2) <= card.x + CARD.width &&
        Math.max(mark.y1, mark.y2) >= card.y &&
        Math.min(mark.y1, mark.y2) <= card.y + CARD.height,
    ),
  );
  expect(touching).toEqual([]);
});

test("massicot : 8 traits de 12,40 mm et 8 de 7,00 mm, noirs, épais de 0,15 mm", () => {
  const { segments, width, gray } = cutMarks(MASSICOT, 9);
  const lengths = (vertical: boolean) =>
    segments.filter((mark) => (mark.x1 === mark.x2) === vertical).map((mark) => mm(lengthOf(mark)));
  expect(lengths(true)).toHaveLength(8);
  expect(lengths(false)).toHaveLength(8);
  for (const length of lengths(true)) expect(length).toBeCloseTo(12.4, 3);
  for (const length of lengths(false)) expect(length).toBeCloseTo(7, 3);
  expect(mm(width)).toBeCloseTo(0.15, 6);
  expect(gray).toBe(0);
});

test("historique : traits de 4 points à 1 point de la carte, gris 0,25, épais de 0,35 point", () => {
  const { segments, width, gray } = cutMarks(HISTORIQUE, 9);
  for (const mark of segments) expect(lengthOf(mark)).toBeCloseTo(4, 6);
  const { x } = cardPosition(0, HISTORIQUE);
  expect(segments[0]).toMatchObject({ x1: x - 5, x2: x - 1 });
  expect([width, gray]).toEqual([0.35, 0.25]);
});

const custom = (changes: Partial<PrintSettings>): PrintSettings => ({ ...MASSICOT, ...changes });

test("espace positif : 6 axes par direction, soit 24 traits", () => {
  expect(cutMarks(custom({ gapMm: 1 }), 9).segments).toHaveLength(24);
});

test("décalage : la grille et ses traits bougent, sans changer de taille", () => {
  const moved = custom({ offsetXMm: 2, offsetYMm: -3 });
  const before = cardPosition(4, MASSICOT);
  const after = cardPosition(4, moved);
  expect(mm(after.x - before.x)).toBeCloseTo(2, 6);
  expect(mm(after.y - before.y)).toBeCloseTo(-3, 6);
  const vertical = cutMarks(moved, 9).segments.filter((mark) => mark.x1 === mark.x2);
  expect(mm(lengthOf(vertical[0] as Segment))).toBeCloseTo(9.4, 3);
});

test("recto verso : colonnes en miroir, deuxième face ou dos commun, aucun trait au verso", () => {
  const [front, back] = planPages(
    [
      { quantity: 1, faces: faces("recto", "verso") },
      { quantity: 1, faces: faces("simple") },
    ],
    custom({ duplex: true, offsetXMm: 1 }),
  );
  expect(front?.placements.map(({ imageUrl }) => imageUrl)).toEqual(["recto", "simple"]);
  expect(back?.placements.map(({ imageUrl }) => imageUrl)).toEqual(["verso", CARD_BACK.imageUrl]);
  for (const [index, placement] of (back?.placements ?? []).entries()) {
    const recto = front?.placements[index];
    expect(placement.x).toBeCloseTo(PAGE.width - (recto?.x ?? 0) - CARD.width, 6);
    expect(placement.y).toBe(recto?.y);
  }
  expect(back?.marks).toBeNull();
});

test("décalage du verso : s'ajoute au miroir", () => {
  const plan = (backOffsetXMm: number) =>
    planPages(cards(1), custom({ duplex: true, backOffsetXMm }))[1]?.placements[0]?.x ?? 0;
  expect(mm(plan(0.5) - plan(0))).toBeCloseTo(0.5, 6);
});

test("mire : 50 mm, première feuille seulement, hors des cartes", () => {
  const pages = planPages(cards(10), custom({ ruler: true }));
  const ruler = pages[0]?.ruler as Segment;
  expect(mm(lengthOf(ruler))).toBeCloseTo(50, 6);
  expect(ruler.y1).toBeLessThan(cardPosition(8, MASSICOT).y);
  expect(pages[1]?.ruler).toBeNull();
});

test.each<[string, Partial<PrintSettings>, PrintProblem[]]>([
  ["Massicot", {}, []],
  ["0,508 mm, hors du pas", { gapMm: 0.508 }, []],
  ["sans traits, 5 mm", { gapMm: 5, marks: "none" }, []],
  ["espace trop court", { gapMm: 5, fromCardMm: 5, fromPageMm: 8 }, [{ code: "marks" }]],
  ["grille hors de la feuille", { offsetXMm: 9, gapMm: 1, marks: "none" }, [{ code: "page" }]],
  ["traits qui se recouvrent", { gapMm: 0.25, thicknessMm: 0.25 }, [{ code: "overlap" }]],
  ["valeur absente", { gapMm: Number.NaN }, [{ code: "range", field: "gapMm" }]],
  ["trop épais", { thicknessMm: 1.01 }, [{ code: "range", field: "thicknessMm" }]],
  [
    "verso hors de la feuille",
    { duplex: true, marks: "none", offsetXMm: -6, backOffsetXMm: 5 },
    [{ code: "page" }],
  ],
])("contrôle : %s", (_name, changes, problems) => {
  expect(printProblems(custom(changes))).toEqual(problems);
});

test("réglages relus : les valeurs illisibles reprennent celles de Massicot", () => {
  expect(readPrintSettings(null)).toEqual(MASSICOT);
  expect(readPrintSettings({ gapMm: 2, marks: "x", thicknessMm: "gros", duplex: 1 })).toEqual(
    custom({ gapMm: 2 }),
  );
  const saved = custom({ marks: "short", duplex: true, ruler: true, light: true, offsetXMm: -1 });
  expect(readPrintSettings(JSON.parse(JSON.stringify(saved)))).toEqual(saved);
});
