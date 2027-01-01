import { CARD } from "./sheet.ts";

export type Point = { x: number; y: number };
/** Les coins de la carte sur la photo : haut gauche, haut droite, bas droite, bas gauche. De 0 à 1. */
export type Corners = [Point, Point, Point, Point];

export const INSET_CORNERS: Corners = [
  { x: 0.08, y: 0.08 },
  { x: 0.92, y: 0.08 },
  { x: 0.92, y: 0.92 },
  { x: 0.08, y: 0.92 },
];

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Pour chaque point du carré de côté 1, le point correspondant du quadrilatère. */
export function squareTo([p0, p1, p2, p3]: Corners): (u: number, v: number) => Point {
  const dx1 = p1.x - p2.x;
  const dx2 = p3.x - p2.x;
  const dy1 = p1.y - p2.y;
  const dy2 = p3.y - p2.y;
  const sx = p0.x - p1.x + p2.x - p3.x;
  const sy = p0.y - p1.y + p2.y - p3.y;
  const det = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / det;
  const h = (dx1 * sy - sx * dy1) / det;
  const a = p1.x - p0.x + g * p1.x;
  const b = p3.x - p0.x + h * p3.x;
  const d = p1.y - p0.y + g * p1.y;
  const e = p3.y - p0.y + h * p3.y;
  return (u, v) => {
    const w = g * u + h * v + 1;
    return { x: (a * u + b * v + p0.x) / w, y: (d * u + e * v + p0.y) / w };
  };
}

/** Quatre coins dans l'ordre, sans croisement ni angle plat : sinon, rien ne peut se redresser. */
export function isUsable(corners: Corners): boolean {
  return corners.every((corner, index) => {
    const next = corners[(index + 1) % 4] as Point;
    const after = corners[(index + 2) % 4] as Point;
    const turn =
      (next.x - corner.x) * (after.y - next.y) - (next.y - corner.y) * (after.x - next.x);
    return turn > 0.005;
  });
}

/** La taille de sortie : celle de la carte sur la photo, sans rien inventer, 600 DPI au plus. */
export function straightSize(corners: Corners, photo: { width: number; height: number }) {
  const [p0, p1, p2, p3] = corners.map(({ x, y }) => ({
    x: x * photo.width,
    y: y * photo.height,
  })) as Corners;
  const across = (distance(p0, p1) + distance(p3, p2)) / 2;
  const down = (distance(p0, p3) + distance(p1, p2)) / 2;
  const width = Math.max(
    1,
    Math.round(Math.min(1500, Math.max(across, (down * CARD.width) / CARD.height))),
  );
  return { width, height: Math.round((width * CARD.height) / CARD.width) };
}

/**
 * Devine les coins d'une carte posée sur un fond assez uni : ce qui diffère du bord de la photo.
 * Une simple proposition ; `null` quand rien ne se détache.
 */
export function guessCorners(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
): Corners | null {
  const at = (x: number, y: number) => (y * width + x) * 4;
  const border: number[] = [];
  for (let x = 0; x < width; x += 1) border.push(at(x, 0), at(x, height - 1));
  for (let y = 0; y < height; y += 1) border.push(at(0, y), at(width - 1, y));
  const middle = (channel: number) => {
    const values = border.map((index) => pixels[index + channel] ?? 0).sort((a, b) => a - b);
    return values[values.length >> 1] ?? 0;
  };
  const ground = [middle(0), middle(1), middle(2)];
  const isCard = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return false;
    const index = at(x, y);
    return (
      ground.reduce((sum, value, c) => sum + Math.abs((pixels[index + c] ?? 0) - value), 0) > 90
    );
  };
  const best = [
    { score: Number.POSITIVE_INFINITY, x: 0, y: 0 },
    { score: Number.POSITIVE_INFINITY, x: 0, y: 0 },
    { score: Number.POSITIVE_INFINITY, x: 0, y: 0 },
    { score: Number.POSITIVE_INFINITY, x: 0, y: 0 },
  ];
  let count = 0;
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      // Un grain isolé n'est pas un coin : ses voisins doivent différer du fond aussi.
      if (!isCard(x, y)) continue;
      const around = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ].filter(([dx = 0, dy = 0]) => isCard(x + dx, y + dy)).length;
      if (around < 2) continue;
      count += 1;
      for (const [corner, score] of [x + y, y - x, -x - y, x - y].entries()) {
        const held = best[corner];
        if (held && score < held.score) best[corner] = { score, x, y };
      }
    }
  const share = count / (width * height);
  if (share < 0.1 || share > 0.97) return null;
  // Le bord droit et le bas d'un pixel : sans ce demi-pas, la carte perdrait un liseré.
  const corners = best.map(({ x, y }, index) => ({
    x: (x + (index === 1 || index === 2 ? 1 : 0)) / width,
    y: (y + (index >= 2 ? 1 : 0)) / height,
  })) as Corners;
  return isUsable(corners) ? corners : null;
}

/** Un coin reste sur la photo. */
export const moveCorner = (corners: Corners, index: number, { x, y }: Point): Corners =>
  corners.map((corner, each) =>
    each === index ? { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) } : corner,
  ) as Corners;
