import { expect, test } from "vitest";
import { CARD, cardPosition, PAGE } from "../src/domain/sheet.ts";

test("la grille est centrée", () => {
  const first = cardPosition(0, 0.508);
  const last = cardPosition(8, 0.508);
  expect(first.x).toBeCloseTo(PAGE.width - last.x - CARD.width, 6);
  expect(last.y).toBeCloseTo(PAGE.height - first.y - CARD.height, 6);
});
