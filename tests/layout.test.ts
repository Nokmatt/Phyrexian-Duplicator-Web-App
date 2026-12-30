import { expect, test } from "vitest";
import {
  CARD,
  cutMarks,
  layoutPages,
  listSurfaces,
  POINTS_PER_MM,
  type PrintProfile,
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

test.each<[PrintProfile, number]>([
  ["historique", 24],
  ["massicot", 16],
])("profil %s : %i traits, aucun sur une carte", (profile, count) => {
  const marks = cutMarks(profile);
  expect(marks).toHaveLength(count);
  const [page = []] = layoutPages(surfaces(9), profile);
  const touching = marks.filter((mark) =>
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
