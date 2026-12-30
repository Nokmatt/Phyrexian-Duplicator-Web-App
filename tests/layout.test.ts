import { expect, test } from "vitest";
import {
  CARD,
  cardPosition,
  cutMarks,
  GAP_MM,
  layoutPages,
  listSurfaces,
  POINTS_PER_MM,
  type PrintProfile,
  type Segment,
} from "../src/domain/sheet.ts";

const faces = (...urls: string[]) => urls.map((originalUrl) => ({ originalUrl }));
const surfaces = (count: number) =>
  Array.from({ length: count }, (_, index) => ({ imageUrl: String(index) }));

test("4 exemplaires d'une carte à une face donnent 4 surfaces sur 1 page", () => {
  const listed = listSurfaces([{ quantity: 4, faces: faces("a") }]);
  expect(listed).toHaveLength(4);
  expect(layoutPages(listed, "historique")).toHaveLength(1);
});

test.each([
  [0, 0],
  [9, 1],
  [10, 2],
])("%i surfaces donnent %i pages", (count, pages) => {
  expect(layoutPages(surfaces(count), "massicot")).toHaveLength(pages);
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

test.each<[PrintProfile, number]>([
  ["historique", 0.508],
  ["massicot", 0],
])("profil %s : espace de %f mm à 0,001 point près", (profile, gapMm) => {
  const [page = []] = layoutPages(surfaces(2), profile);
  const gap = (page[1]?.x ?? 0) - (page[0]?.x ?? 0) - CARD.width;
  expect(Math.abs(gap - gapMm * POINTS_PER_MM)).toBeLessThan(0.001);
});

const mm = (points: number) => points / POINTS_PER_MM;
const lengthOf = ({ x1, y1, x2, y2 }: Segment) => Math.hypot(x2 - x1, y2 - y1);

test.each<[PrintProfile, number, number]>([
  ["historique", 9, 24],
  ["massicot", 9, 16],
  ["massicot", 1, 16],
  ["historique", 1, 8],
  ["historique", 4, 20],
])("profil %s, %i cartes : %i traits, aucun sur une carte", (profile, cards, count) => {
  const { segments } = cutMarks(profile, cards);
  expect(segments).toHaveLength(count);
  const [page = []] = layoutPages(surfaces(cards), profile);
  const touching = segments.filter((mark) =>
    page.some(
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
  const { segments, width, gray } = cutMarks("massicot", 9);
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
  const { segments, width, gray } = cutMarks("historique", 9);
  for (const mark of segments) expect(lengthOf(mark)).toBeCloseTo(4, 6);
  const { x } = cardPosition(0, GAP_MM.historique);
  expect(segments[0]).toMatchObject({ x1: x - 5, x2: x - 1 });
  expect([width, gray]).toEqual([0.35, 0.25]);
});
