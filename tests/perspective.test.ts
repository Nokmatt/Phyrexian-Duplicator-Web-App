import { expect, test } from "vitest";
import { findCard } from "../src/domain/find-card.ts";
import {
  type Corners,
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

/** Une photo de 180 sur 240, dessinée pixel par pixel en gris. */
function photo(draw: (x: number, y: number) => number) {
  const data = new Uint8ClampedArray(180 * 240 * 4);
  for (let y = 0; y < 240; y += 1)
    for (let x = 0; x < 180; x += 1) {
      const tone = draw(x, y);
      data.set([tone, tone, tone, 255], (y * 180 + x) * 4);
    }
  return { data, width: 180, height: 240 };
}
/** Une carte penchée, son cadre noir puis son intérieur clair. Négatif : en dehors. */
const LEAN = 0.16;
const MIDDLE = { x: 92, y: 118 };
const HALF = { x: 50, y: 70 };
function depth(x: number, y: number) {
  const dx = x + 0.5 - MIDDLE.x;
  const dy = y + 0.5 - MIDDLE.y;
  const across = Math.abs(dx * Math.cos(LEAN) + dy * Math.sin(LEAN));
  const down = Math.abs(dy * Math.cos(LEAN) - dx * Math.sin(LEAN));
  return Math.min(HALF.x - across, HALF.y - down);
}
const cardTone = (x: number, y: number) => (depth(x, y) < 5 ? 12 : 170 + ((x * 7 + y * 3) % 40));
const expected = (
  [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ] as const
).map(([a, b]) => ({
  x: (MIDDLE.x + a * HALF.x * Math.cos(LEAN) - b * HALF.y * Math.sin(LEAN)) / 180,
  y: (MIDDLE.y + a * HALF.x * Math.sin(LEAN) + b * HALF.y * Math.cos(LEAN)) / 240,
}));
const tables: Record<string, (x: number, y: number) => number> = {
  "une nappe unie": () => 215,
  "une lumière qui baisse d'un côté": (x) => 225 - x * 0.5,
  "du bois veiné": (_, y) => 130 + Math.round(14 * Math.sin(y * 1.7)),
  // L'ombre tombe à droite et en bas, et s'étale.
  "une ombre portée": (x, y) =>
    220 - Math.max(0, Math.min(1, (depth(x - 5, y - 6) + 10) / 14)) * 90,
  "un autre objet à côté": (x, y) => (x < 22 && y < 30 ? 20 : 210),
};
for (const [table, tone] of Object.entries(tables))
  test(`70 : les coins de la carte se trouvent seuls sur ${table}`, () => {
    const found = findCard(photo((x, y) => (depth(x, y) >= 0 ? cardTone(x, y) : tone(x, y))));
    for (const [index, corner] of expected.entries()) {
      expect(Math.abs((found?.[index]?.x ?? 9) - corner.x)).toBeLessThan(0.02);
      expect(Math.abs((found?.[index]?.y ?? 9) - corner.y)).toBeLessThan(0.02);
    }
  });

test("70 : rien ne se détache, ou ce n'est pas une carte : rien n'est proposé", () => {
  expect(findCard(photo(() => 128))).toBeNull();
  expect(findCard(photo((_, y) => (y > 90 && y < 130 ? 20 : 220)))).toBeNull();
});

test("64 : un coin déplacé reste sur la photo", () => {
  expect(moveCorner(TILTED, 2, { x: 1.4, y: -1 })[2]).toEqual({ x: 1, y: 0 });
});
