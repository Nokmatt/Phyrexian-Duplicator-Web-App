import { expect, test } from "vitest";
import { LOW_DPI, printDpi, worstSize } from "../src/domain/resolution.ts";

test("le DPI est celui de la carte imprimée à sa taille réelle, 63,5 × 88,9 mm", () => {
  expect(printDpi({ width: 750, height: 1050 })).toBe(300);
  expect(printDpi({ width: 745, height: 1040 })).toBe(297);
});

test("le côté le moins bien servi décide", () => {
  expect(printDpi({ width: 750, height: 700 })).toBe(200);
  expect(printDpi({ width: 223, height: 310 })).toBeLessThan(LOW_DPI);
  // 199,7 : pas encore 200.
  expect(printDpi({ width: 500, height: 699 })).toBe(199);
});

test("la face la moins nette décide pour toute la carte", () => {
  const sharp = { width: 745, height: 1040 };
  const blurry = { width: 223, height: 310 };
  expect(worstSize([sharp, blurry])).toBe(blurry);
  expect(worstSize([])).toBeUndefined();
});
