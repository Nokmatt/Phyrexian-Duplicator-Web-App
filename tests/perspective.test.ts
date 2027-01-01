import { expect, test } from "vitest";
import {
  type Corners,
  guessCorners,
  INSET_CORNERS,
  isUsable,
  moveCorner,
  squareTo,
  straightSize,
} from "../src/domain/perspective.ts";

const TILTED: Corners = [
  { x: 0.2, y: 0.1 },
  { x: 0.9, y: 0.2 },
  { x: 0.8, y: 0.9 },
  { x: 0.1, y: 0.7 },
];

test("64 : chaque coin du carré tombe sur un coin de la carte, et le milieu reste dedans", () => {
  const from = squareTo(TILTED);
  for (const [index, [u, v]] of (
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ] as const
  ).entries()) {
    expect(from(u, v).x).toBeCloseTo(TILTED[index]?.x ?? 0);
    expect(from(u, v).y).toBeCloseTo(TILTED[index]?.y ?? 0);
  }
  const middle = from(0.5, 0.5);
  expect(middle.x).toBeGreaterThan(0.3);
  expect(middle.x).toBeLessThan(0.7);
});

test("64 : des coins croisés ou alignés sont refusés", () => {
  expect(isUsable(INSET_CORNERS)).toBe(true);
  expect(isUsable(TILTED)).toBe(true);
  const [a, b, c, d] = TILTED;
  expect(isUsable([b, a, c, d])).toBe(false);
  expect(isUsable([a, b, { x: 0.55, y: 0.15 }, d])).toBe(false);
});

test("64 : la taille de sortie suit la photo, sans dépasser 600 DPI", () => {
  const whole = INSET_CORNERS;
  expect(straightSize(whole, { width: 1000, height: 1400 }).width).toBe(840);
  expect(straightSize(whole, { width: 8000, height: 11_200 })).toEqual({
    width: 1500,
    height: 2100,
  });
});

function photo(draw: (x: number, y: number) => number, size = 100) {
  const pixels = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y += 1)
    for (let x = 0; x < size; x += 1)
      pixels.set([draw(x, y), draw(x, y), draw(x, y), 255], (y * size + x) * 4);
  return pixels;
}

test("64 : une carte sombre sur une table claire se trouve seule, un grain ne trompe pas", () => {
  const pixels = photo((x, y) =>
    (x >= 20 && x < 70 && y >= 10 && y < 80) || (x === 95 && y === 95) ? 20 : 220,
  );
  expect(guessCorners(pixels, 100, 100)).toEqual([
    { x: 0.2, y: 0.1 },
    { x: 0.7, y: 0.1 },
    { x: 0.7, y: 0.8 },
    { x: 0.2, y: 0.8 },
  ]);
});

test("64 : rien ne se détache, rien n'est proposé", () => {
  expect(
    guessCorners(
      photo(() => 128),
      100,
      100,
    ),
  ).toBeNull();
});

test("64 : un coin déplacé reste sur la photo", () => {
  expect(moveCorner(TILTED, 2, { x: 1.4, y: -1 })[2]).toEqual({ x: 1, y: 0 });
});
