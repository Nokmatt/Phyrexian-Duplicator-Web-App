import { type Corners, isUsable, type Point } from "./perspective.ts";

/** Une photo réduite : quatre octets par pixel. */
type Photo = { data: Uint8ClampedArray; width: number; height: number };

/** Un écart au fond plus petit ne se voit pas. */
const MIN_GAP = 42;
/** De combien la carte doit dépasser les veines et le grain de la table. */
const NOISE = 1.7;
/** Le saut de couleur en dessous duquel un trait n'est pas un bord. */
const EDGE = 22;
const SHARP = 0.72;
/** Les coins d'une carte sont ronds : ses bords se lisent entre eux. */
const FIRST = 0.12;
const LAST = 0.88;

/** Résout un petit système linéaire symétrique, par élimination. */
function solve(rows: number[][]): number[] {
  const size = rows.length;
  for (let pivot = 0; pivot < size; pivot += 1) {
    const top = rows[pivot] as number[];
    const head = top[pivot] || 1e-9;
    for (const [index, row] of rows.entries()) {
      if (index === pivot) continue;
      const factor = (row[pivot] ?? 0) / head;
      for (let column = pivot; column <= size; column += 1)
        row[column] = (row[column] ?? 0) - factor * (top[column] ?? 0);
    }
  }
  return rows.map((row, index) => (row[size] ?? 0) / (row[index] || 1e-9));
}

/** L'écart de chaque pixel à la table, dont la lumière peut varier d'un bord à l'autre de la photo. */
function gapsToGround({ data, width, height }: Photo): { gaps: Float32Array; limit: number } {
  const terms = (x: number, y: number) => [1, x / width, y / height];
  const edge: [number, number][] = [];
  const band = Math.max(2, Math.round(Math.min(width, height) * 0.03));
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1)
      if (x < band || y < band || x >= width - band || y >= height - band) edge.push([x, y]);
  const value = (x: number, y: number, channel: number) => data[(y * width + x) * 4 + channel] ?? 0;
  let kept = edge;
  let planes: number[][] = [];
  const gapAt = (x: number, y: number) => {
    const at = terms(x, y);
    return planes.reduce(
      (sum, plane, channel) =>
        sum +
        Math.abs(
          value(x, y, channel) - plane.reduce((all, each, term) => all + each * (at[term] ?? 0), 0),
        ),
      0,
    );
  };
  let limit = MIN_GAP;
  // Le second passage oublie ce qui dépasse sur le bord : un stylo, un coin d'une autre carte.
  for (let pass = 0; pass < 2; pass += 1) {
    planes = [0, 1, 2].map((channel) => {
      const rows = [0, 1, 2].map(() => [0, 0, 0, 0]);
      for (const [x, y] of kept) {
        const at = terms(x, y);
        for (const [index, row] of rows.entries()) {
          for (let column = 0; column < 3; column += 1)
            row[column] = (row[column] ?? 0) + (at[index] ?? 0) * (at[column] ?? 0);
          row[3] = (row[3] ?? 0) + (at[index] ?? 0) * value(x, y, channel);
        }
      }
      return solve(rows);
    });
    const sorted = edge.map(([x, y]) => gapAt(x, y)).sort((a, b) => a - b);
    const usual = sorted[Math.floor(sorted.length * 0.8)] ?? 0;
    limit = Math.max(MIN_GAP, usual * NOISE);
    kept = edge.filter(([x, y]) => gapAt(x, y) <= limit);
    if (kept.length < edge.length / 3) kept = edge;
  }
  const gaps = new Float32Array(width * height);
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) gaps[y * width + x] = gapAt(x, y);
  return { gaps: blurred(gaps, width, height), limit };
}

/** La moyenne des 25 pixels autour de chacun : une veine du bois s'y perd, une carte non. */
function blurred(values: Float32Array, width: number, height: number): Float32Array {
  const pass = (from: Float32Array, step: number, count: number, end: number, across: number) => {
    const to = new Float32Array(from.length);
    for (let line = 0; line < end; line += 1)
      for (let index = 0; index < count; index += 1) {
        let sum = 0;
        for (let by = -2; by <= 2; by += 1)
          sum += from[line * across + Math.min(count - 1, Math.max(0, index + by)) * step] ?? 0;
        to[line * across + index * step] = sum / 5;
      }
    return to;
  };
  return pass(pass(values, 1, width, height, width), width, height, width, 1);
}

/** Ne garde que les pixels dont tout le voisinage est dans la tache, en ligne puis en colonne. */
function eroded(mask: Float32Array, width: number, height: number, by: number): Float32Array {
  const pass = (from: Float32Array, step: number) =>
    from.map((_, index) => {
      const at = step === 1 ? index % width : Math.floor(index / width);
      const count = step === 1 ? width : height;
      for (let away = -by; away <= by; away += 1)
        if (at + away >= 0 && at + away < count && !from[index + away * step]) return 0;
      return 1;
    });
  return pass(pass(mask, 1), width);
}

/** Tous les pixels d'un seul tenant avec ceux du départ. */
function spread(
  starts: number[],
  seen: Uint8Array,
  isIn: (index: number) => boolean,
  width: number,
): number[] {
  const patch = starts.filter((index) => !seen[index] && isIn(index));
  for (const index of patch) seen[index] = 1;
  for (let read = 0; read < patch.length; read += 1) {
    const index = patch[read] as number;
    const x = index % width;
    for (const [next, isInside] of [
      [index - 1, x > 0],
      [index + 1, x < width - 1],
      [index - width, index >= width],
      [index + width, index + width < seen.length],
    ] as const)
      if (isInside && !seen[next] && isIn(next)) {
        seen[next] = 1;
        patch.push(next);
      }
  }
  return patch;
}

/** Bouche les trous : un texte clair sur une table claire reste dans sa carte, tenu par le cadre. */
function filled(mask: Float32Array, width: number, height: number): Float32Array {
  const outside = new Uint8Array(mask.length);
  const rim = Array.from(mask.keys()).filter((index) => {
    const x = index % width;
    return x === 0 || x === width - 1 || index < width || index >= width * (height - 1);
  });
  spread(rim, outside, (index) => !mask[index], width);
  return mask.map((_, index) => (outside[index] ? 0 : 1));
}

/** La plus grande tache d'un seul tenant : ni les grains, ni les autres objets de la table. */
function largestPatch(mask: Float32Array, width: number): number[] {
  const seen = new Uint8Array(mask.length);
  let best: number[] = [];
  for (const start of mask.keys()) {
    if (seen[start] || !mask[start]) continue;
    const patch = spread([start], seen, (index) => mask[index] === 1, width);
    if (patch.length > best.length) best = patch;
  }
  return best;
}

type Line = { at: Point; along: Point };

function crossing(a: Line, b: Line): Point | null {
  const det = a.along.x * b.along.y - a.along.y * b.along.x;
  if (Math.abs(det) < 0.2) return null;
  const t = ((b.at.x - a.at.x) * b.along.y - (b.at.y - a.at.y) * b.along.x) / det;
  return { x: a.at.x + a.along.x * t, y: a.at.y + a.along.y * t };
}

/** Le bord de la carte près du trait qui va d'un coin à l'autre. */
function sharpEdge({ data, width, height }: Photo, from: Point, to: Point): Line {
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const along = { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
  // Vers l'extérieur de la carte, ses coins se suivant dans le sens des aiguilles d'une montre.
  const out = { x: along.y, y: -along.x };
  const place = (part: number, step: number): Point => ({
    x: from.x + along.x * length * part + out.x * step,
    y: from.y + along.y * length * part + out.y * step,
  });
  const pixel = ({ x, y }: Point) =>
    (Math.min(height - 1, Math.max(0, Math.round(y))) * width +
      Math.min(width - 1, Math.max(0, Math.round(x)))) *
    4;
  const reach = Math.round(Math.min(width, height) * 0.08);
  const lean = Math.round(reach * 0.7);
  /** Le saut de couleur moyen le long d'un trait : sur un vrai bord, il va partout dans le même sens. */
  const scores = new Map<string, number>();
  const jumpOf = (start: number, end: number, apart = 1) => {
    const key = `${start} ${end}`;
    const known = apart === 1 ? scores.get(key) : undefined;
    if (known !== undefined) return known;
    const sums = [0, 0, 0];
    for (let sample = 0; sample < 36; sample += 1) {
      const step = start + ((end - start) * sample) / 35;
      const part = FIRST + ((LAST - FIRST) * sample) / 35;
      const inside = pixel(place(part, step - apart));
      const outside = pixel(place(part, step + apart));
      for (let channel = 0; channel < 3; channel += 1)
        sums[channel] =
          (sums[channel] ?? 0) + (data[inside + channel] ?? 0) - (data[outside + channel] ?? 0);
    }
    const score = sums.reduce((sum, each) => sum + Math.abs(each), 0) / 36;
    if (apart === 1) scores.set(key, score);
    return score;
  };
  let strongest = 0;
  for (let start = -reach; start <= reach; start += 1)
    for (let end = Math.max(-reach, start - lean); end <= Math.min(reach, start + lean); end += 1)
      strongest = Math.max(strongest, jumpOf(start, end));
  // Le cadre imprimé fait aussi un bord net : celui de la carte est le plus à l'extérieur.
  const enough = Math.max(EDGE, strongest * 0.24);
  let best = { start: 0, end: 0 };
  let farthest = Number.NEGATIVE_INFINITY;
  for (const [key, score] of [...scores]) {
    const [start = 0, end = 0] = key.split(" ").map(Number);
    if (score < enough || start + end <= farthest) continue;
    const isPeak = [-1, 0, 1].every((a) =>
      [-1, 0, 1].every((b) => jumpOf(start + a, end + b) <= score),
    );
    // Une ombre s'étale sur plusieurs pixels, le bord d'une carte tient en un seul.
    if (!isPeak || score < jumpOf(start, end, 3) * SHARP) continue;
    farthest = start + end;
    best = { start, end };
  }
  const first = place(FIRST, best.start);
  const last = place(LAST, best.end);
  const size = Math.hypot(last.x - first.x, last.y - first.y) || 1;
  return { at: first, along: { x: (last.x - first.x) / size, y: (last.y - first.y) / size } };
}

/**
 * Cherche une carte posée sur une table. D'abord la tache qui se détache du fond, puis ses quatre
 * bords, lus là où la couleur change d'un coup : une ombre est douce, le bord d'une carte est net.
 * Une simple proposition ; `null` quand rien ne ressemble à une carte.
 */
export function findCard(photo: Photo): Corners | null {
  const { width, height } = photo;
  const { gaps, limit } = gapsToGround(photo);
  // Les bords de la tache rongés d'abord : ce qui ne tient que par un fil, veine ou reflet, s'en va.
  const thin = Math.round(Math.min(width, height) * 0.03);
  const mask = gaps.map((gap) => (gap > limit ? 1 : 0));
  const shrunk = eroded(filled(mask, width, height), width, height, thin);
  const patch = largestPatch(shrunk, width);
  const share = patch.length / (width * height);
  if (share < 0.06 || share > 0.97) return null;
  const rough = [0, 1, 2, 3].map(() => ({ score: Number.POSITIVE_INFINITY, x: 0, y: 0 }));
  for (const index of patch) {
    const x = index % width;
    const y = (index - x) / width;
    for (const [corner, score] of [x + y, y - x, -x - y, x - y].entries()) {
      const held = rough[corner];
      if (held && score < held.score) rough[corner] = { score, x, y };
    }
  }
  // Les bords rongés se rendent : chaque coin repart vers l'extérieur.
  for (const [index, corner] of rough.entries()) {
    corner.x += index === 1 || index === 2 ? thin : -thin;
    corner.y += index >= 2 ? thin : -thin;
  }
  const sides = rough.map((from, index) => sharpEdge(photo, from, rough[(index + 1) % 4] as Point));
  const corners = sides.map((side, index) => {
    const before = sides[(index + 3) % 4];
    const met = side && before && crossing(before, side);
    const { x, y } = met ?? (rough[index] as Point);
    return {
      x: Math.min(1, Math.max(0, (x + 0.5) / width)),
      y: Math.min(1, Math.max(0, (y + 0.5) / height)),
    };
  }) as Corners;
  const long = (a: Point, b: Point) => Math.hypot((a.x - b.x) * width, (a.y - b.y) * height);
  const [a, b, c, d] = corners;
  const ratio = (long(a, b) + long(d, c)) / (long(a, d) + long(b, c));
  // Une carte fait 63 sur 88 : très loin de là, mieux vaut laisser la personne placer les coins.
  return isUsable(corners) && ratio > 0.5 && ratio < 1.05 ? corners : null;
}
