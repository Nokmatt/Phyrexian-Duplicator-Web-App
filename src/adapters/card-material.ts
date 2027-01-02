import { hexToRgb, rgbToHex } from "../domain/layers.ts";
import type { SceneColor } from "../domain/scene.ts";

/**
 * Les matières du cadre, calculées ici : aucune image, aucun fichier de cadre venu d'ailleurs.
 * Un grain sans raccord, puis trois tons d'une même couleur.
 */
type Grain = "marble" | "water" | "slate" | "ember" | "leaf" | "foil" | "metal" | "stone";

export type Material = {
  /** Le filet de couleur qui court autour de l'illustration et des textes. */
  line: string;
  /** La couronne, quand elle est plus claire ou plus sourde que le filet. */
  crown?: string;
  /** La matière, du creux à l'arête. */
  low: string;
  base: string;
  high: string;
  /** Les bandeaux du nom et du type. */
  bar: string;
  /** Le fond du texte. */
  paper: string;
  grain: Grain;
};

export const MATERIALS: Record<SceneColor, Material> = {
  white: {
    line: "#e9e4d8",
    crown: "#efefea",
    low: "#c3b27f",
    base: "#e6dab2",
    high: "#fffdf2",
    bar: "#f2f0ea",
    paper: "#fbfaf7",
    grain: "marble",
  },
  blue: {
    line: "#075a9f",
    crown: "#0361a4",
    low: "#0c4a80",
    base: "#4593cd",
    high: "#afd9f5",
    bar: "#c6d6ea",
    paper: "#dfe6f2",
    grain: "water",
  },
  black: {
    line: "#302f2c",
    crown: "#50524c",
    low: "#0e0c0d",
    base: "#3a3738",
    high: "#8f898a",
    bar: "#d2cac9",
    paper: "#f4f1f1",
    grain: "slate",
  },
  red: {
    line: "#cb2f1a",
    crown: "#c93018",
    low: "#93200f",
    base: "#c94026",
    high: "#ec9a82",
    bar: "#ebcbbf",
    paper: "#f4e9e6",
    grain: "ember",
  },
  green: {
    line: "#046743",
    crown: "#046645",
    low: "#2c6b42",
    base: "#43906a",
    high: "#cfe6cf",
    bar: "#d0e4dc",
    paper: "#eaf4f0",
    grain: "leaf",
  },
  gold: {
    line: "#d3b750",
    crown: "#dcc76c",
    low: "#8d6b20",
    base: "#cdae58",
    high: "#f8eab2",
    bar: "#dac37e",
    paper: "#f2ebd8",
    grain: "foil",
  },
  artifact: {
    line: "#cfcfd2",
    crown: "#cdccd2",
    low: "#4d5962",
    base: "#9fadb8",
    high: "#e6eef3",
    bar: "#d6dadf",
    paper: "#e3e6ea",
    grain: "metal",
  },
  land: {
    line: "#a8978a",
    low: "#54432f",
    base: "#b49c7e",
    high: "#e6d7bf",
    bar: "#d6cec7",
    paper: "#dad4cf",
    grain: "stone",
  },
};

/** Les matières des premiers cadres : plus sourdes, et le fond du texte en garde la teinte. */
const OLD: Record<SceneColor, Omit<Material, "line" | "bar">> = {
  white: { low: "#9a8d6f", base: "#c6bda5", high: "#e9e2cf", paper: "#f2f0ea", grain: "marble" },
  blue: { low: "#14608f", base: "#2a98bf", high: "#8cd6ea", paper: "#d3e9f1", grain: "water" },
  black: { low: "#0e1413", base: "#232c2a", high: "#4a5854", paper: "#d3a888", grain: "slate" },
  red: { low: "#5f2418", base: "#9c432e", high: "#b9644b", paper: "#c48a80", grain: "stone" },
  green: { low: "#16352c", base: "#2c5a49", high: "#557f69", paper: "#bd9b70", grain: "stone" },
  gold: { low: "#43330f", base: "#8f701f", high: "#dcc05a", paper: "#dcc9be", grain: "foil" },
  artifact: { low: "#4b3422", base: "#7b5c46", high: "#a88a6b", paper: "#cfbca4", grain: "stone" },
  land: { low: "#5b5043", base: "#8f8375", high: "#b8ad9d", paper: "#cdc2b1", grain: "stone" },
};
export const oldMaterial = (color: SceneColor): Material => {
  const { base, paper } = OLD[color];
  return { ...OLD[color], line: base, bar: paper };
};

export const mixed = (one: string, other: string, part: number) => {
  const end = hexToRgb(other);
  return rgbToHex(
    hexToRgb(one).map((value, index) => Math.round(value + ((end[index] ?? 0) - value) * part)),
  );
};

/** Une matière entière tirée d'une seule couleur, au choix de la personne. */
export const materialOf = (tint: string): Material => ({
  line: tint,
  low: mixed(tint, "#000000", 0.5),
  base: mixed(tint, "#8a8480", 0.12),
  high: mixed(tint, "#ffffff", 0.62),
  bar: mixed(tint, "#ffffff", 0.68),
  paper: mixed(tint, "#ffffff", 0.84),
  grain: "foil",
});

/** La couleur d'un élément que la personne a colorié : exactement la sienne, sans l'éclaircir. */
export const exactMaterial = (color: string): Material => ({
  line: color,
  low: mixed(color, "#000000", 0.16),
  base: color,
  high: mixed(color, "#ffffff", 0.16),
  bar: color,
  paper: color,
  grain: "foil",
});

const SIZE = 384;

/** Un hasard toujours le même : la carte ne change pas de grain d'un dessin à l'autre. */
const random = (x: number, y: number, seed: number) => {
  let value = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1274126177);
  value = Math.imul(value ^ (value >>> 13), 1103515245);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
};
const ease = (part: number) => part * part * (3 - 2 * part);

/** Des valeurs au hasard, adoucies entre elles. `cells` cases par côté, et le motif se répète. */
function noise(u: number, v: number, cells: number, seed: number, rows = cells): number {
  const x = u * cells;
  const y = v * rows;
  const left = Math.floor(x);
  const top = Math.floor(y);
  const at = (column: number, row: number) =>
    random(((column % cells) + cells) % cells, ((row % rows) + rows) % rows, seed);
  const fx = ease(x - left);
  const fy = ease(y - top);
  const upper = at(left, top) * (1 - fx) + at(left + 1, top) * fx;
  const lower = at(left, top + 1) * (1 - fx) + at(left + 1, top + 1) * fx;
  return upper * (1 - fy) + lower * fy;
}
const clouds = (u: number, v: number, cells: number, seed: number, depth = 4) => {
  let sum = 0;
  let weight = 0.5;
  for (let octave = 0; octave < depth; octave += 1) {
    sum += noise(u, v, cells * 2 ** octave, seed + octave) * weight;
    weight /= 2;
  }
  return sum / (1 - 0.5 ** depth);
};
/** Des veines : les lignes où les nuages passent par leur milieu. */
const veins = (u: number, v: number, cells: number, seed: number) =>
  1 - Math.abs(2 * clouds(u, v, cells, seed, 3) - 1);

/** La distance aux bords des cellules : 0 sur une nervure, 1 au cœur. */
function cellular(u: number, v: number, cells: number, seed: number): number {
  const x = u * cells;
  const y = v * cells;
  let first = 9;
  let second = 9;
  for (let row = Math.floor(y) - 1; row <= Math.floor(y) + 1; row += 1)
    for (let column = Math.floor(x) - 1; column <= Math.floor(x) + 1; column += 1) {
      const wrapped = [
        ((column % cells) + cells) % cells,
        ((row % cells) + cells) % cells,
      ] as const;
      const away = Math.hypot(
        column + random(...wrapped, seed) - x,
        row + random(...wrapped, seed + 7) - y,
      );
      if (away < first) [first, second] = [away, first];
      else if (away < second) second = away;
    }
  return Math.min(1, (second - first) * 1.6);
}

/** La hauteur de chaque matière, de 0 (creux) à 1 (arête). */
const GRAINS: Record<Grain, (u: number, v: number) => number> = {
  marble: (u, v) => 0.25 + 0.55 * clouds(u, v, 4, 11) + 0.25 * veins(u, v, 3, 15) ** 6,
  water: (u, v) => {
    const drift = clouds(u, v, 3, 21, 3);
    return (
      0.15 +
      0.5 * (0.5 + 0.5 * Math.sin((v * 9 + drift * 2.2) * Math.PI * 2)) * drift * 1.6 +
      0.25 * veins(u, v, 5, 25) ** 4
    );
  },
  slate: (u, v) =>
    0.05 +
    1.1 * clouds(u, v, 16, 31, 4) ** 3 +
    0.45 * clouds(u, v, 4, 38) ** 2 +
    0.8 * noise(u, v, 96, 39) ** 9,
  ember: (u, v) =>
    0.05 +
    0.55 * veins(u, v, 11, 41) ** 4 +
    0.55 * clouds(u, v, 30, 45, 3) ** 1.5 +
    0.25 * clouds(u, v, 3, 48),
  leaf: (u, v) => 0.12 + 0.5 * (1 - cellular(u, v, 30, 51)) ** 3 + 0.5 * clouds(u, v, 5, 55),
  foil: (u, v) =>
    0.1 + 0.5 * clouds(u, v, 9, 61) + 0.5 * veins(u, v, 8, 65) ** 4 + 0.14 * noise(u, v, 128, 68),
  metal: (u, v) =>
    0.1 +
    0.45 * clouds(u, v, 5, 71) +
    0.14 * noise(u + v, v, 128, 75, 6) +
    0.12 * noise(u, v, 128, 77) +
    0.25 * veins(u + v, v, 4, 78) ** 10,
  stone: (u, v) =>
    0.55 * clouds(u, v, 11, 81, 5) +
    0.35 * (1 - cellular(u, v, 9, 85)) * clouds(u, v, 5, 86) +
    0.22 * noise(u, v, 110, 88),
};

const heights = new Map<Grain, Float32Array>();
function heightsOf(grain: Grain): Float32Array {
  const known = heights.get(grain);
  if (known) return known;
  const made = new Float32Array(SIZE * SIZE);
  const height = GRAINS[grain];
  for (let y = 0; y < SIZE; y += 1)
    for (let x = 0; x < SIZE; x += 1) made[y * SIZE + x] = height(x / SIZE, y / SIZE);
  heights.set(grain, made);
  return made;
}

/** Un carreau de matière, éclairé d'en haut à gauche, à répéter sans raccord visible. */
export function tileOf({ grain, low, base, high }: Material): HTMLCanvasElement {
  const tile = document.createElement("canvas");
  tile.width = SIZE;
  tile.height = SIZE;
  const context = tile.getContext("2d");
  if (!context) throw new Error("Dessin impossible");
  const image = context.createImageData(SIZE, SIZE);
  const tones = [hexToRgb(low), hexToRgb(base), hexToRgb(high)] as const;
  const height = heightsOf(grain);
  for (let index = 0; index < height.length; index += 1) {
    const x = index % SIZE;
    const here = height[index] ?? 0;
    const before = height[index - x + ((x + SIZE - 1) % SIZE)] ?? 0;
    const above = height[(index + height.length - SIZE) % height.length] ?? 0;
    const relief = (2 * here - before - above) * 190;
    const level = Math.min(1, Math.max(0, here)) * 2;
    const from = tones[level < 1 ? 0 : 1];
    const to = tones[level < 1 ? 1 : 2];
    const part = level < 1 ? level : level - 1;
    for (let channel = 0; channel < 3; channel += 1) {
      const start = from[channel] ?? 0;
      image.data[index * 4 + channel] = start + ((to[channel] ?? 0) - start) * part + relief;
    }
    image.data[index * 4 + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  return tile;
}
