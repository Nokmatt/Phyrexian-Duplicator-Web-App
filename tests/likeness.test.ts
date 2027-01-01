import { expect, test } from "vitest";
import { distance, SURE_DISTANCE, signatureOf } from "../src/domain/likeness.ts";

const image = (values: number[]) => values.flatMap((value) => [value, value, 255 - value, 255]);
const card = image([10, 200, 40, 90, 160, 30]);

test("93 : un scan plus clair ou plus contrasté reste la même carte", () => {
  const clearer = card.map((value, index) => (index % 4 === 3 ? 255 : value * 0.7 + 60));
  expect(distance(signatureOf(card), signatureOf(clearer))).toBeLessThan(0.01);
});

test("93 : une autre carte est bien plus loin", () => {
  const other = image([200, 20, 180, 240, 10, 220]);
  expect(distance(signatureOf(card), signatureOf(other))).toBeGreaterThan(SURE_DISTANCE);
  expect(signatureOf([5, 5, 5, 255])).toEqual([0, 0, 0]);
});
