/** Chaque effet et ses bornes. À 0, il ne fait rien. */
export const EFFECT_LIMITS = {
  vignette: [0, 100],
  light: [-100, 100],
  contrast: [-100, 100],
  saturation: [-100, 100],
  warmth: [-100, 100],
  sharpness: [0, 100],
  sepia: [0, 100],
  grain: [0, 100],
  glow: [0, 100],
} as const;
export type EffectId = keyof typeof EFFECT_LIMITS;
export const EFFECTS = Object.keys(EFFECT_LIMITS) as EffectId[];
/** `glowColor` ne sert qu'à la lueur. */
export type ArtEffects = Partial<Record<EffectId, number>> & { glowColor?: string };
export const GLOW = "#ff8a2a";

/** Des ambiances toutes prêtes, à retoucher ensuite. */
export const MOODS = {
  none: {},
  shadow: { vignette: 75 },
  vivid: { saturation: 35, contrast: 15, sharpness: 30 },
  fire: { warmth: 45, contrast: 12, glow: 45, glowColor: GLOW, vignette: 30 },
  ice: { warmth: -55, contrast: 8, glow: 35, glowColor: "#7ad0ff" },
  old: { sepia: 65, contrast: -12, grain: 30, vignette: 40 },
  mono: { saturation: -100, contrast: 18 },
} as const satisfies Record<string, ArtEffects>;
export type Mood = keyof typeof MOODS;
const MOOD_IDS = Object.keys(MOODS) as Mood[];

const isSet = (effects: ArtEffects, id: EffectId) => (effects[id] ?? 0) !== 0;
export const hasEffects = (effects: ArtEffects | undefined): effects is ArtEffects =>
  effects !== undefined && EFFECTS.some((id) => isSet(effects, id));
/** L'ambiance que ces réglages reproduisent exactement, s'il y en a une. */
export const moodOf = (effects: ArtEffects = {}): Mood | null =>
  MOOD_IDS.find((mood) => {
    const wanted: ArtEffects = MOODS[mood];
    return (
      EFFECTS.every((id) => (effects[id] ?? 0) === (wanted[id] ?? 0)) &&
      (!isSet(wanted, "glow") || effects.glowColor === wanted.glowColor)
    );
  }) ?? null;

/** Des points en rouge, vert, bleu et opacité, comme ceux d'un canevas. */
export type Pixels = { data: Uint8ClampedArray; width: number; height: number };

const LUMA = [0.2126, 0.7152, 0.0722] as const;
const smooth = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
/** Un hasard toujours le même au même endroit : l'image finale a le grain de l'aperçu. */
const noise = (x: number, y: number) => {
  let seed = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  seed = Math.imul(seed ^ (seed >>> 13), 1274126177);
  return ((seed ^ (seed >>> 16)) >>> 0) / 4294967295 - 0.5;
};

/** La moyenne de chaque point avec ses voisins, dans les deux sens. */
function blurred(source: Float32Array, width: number, height: number, radius: number) {
  const pass = (
    from: Float32Array,
    step: number,
    length: number,
    across: number,
    lines: number,
  ) => {
    const to = new Float32Array(from.length);
    for (let line = 0; line < lines; line += 1) {
      const start = line * across;
      const at = (index: number) =>
        from[start + Math.min(length - 1, Math.max(0, index)) * step] ?? 0;
      let sum = 0;
      for (let index = -radius; index <= radius; index += 1) sum += at(index);
      for (let index = 0; index < length; index += 1) {
        to[start + index * step] = sum / (2 * radius + 1);
        sum += at(index + radius + 1) - at(index - radius);
      }
    }
    return to;
  };
  return pass(pass(source, 1, width, width, height), width, height, 1, width);
}

/** Renforce les détails sans liseré : chaque point bouge d'un pas limité. */
export function sharpen({ data, width, height }: Pixels, amount: number, radius: number): void {
  const light = new Float32Array(width * height);
  for (let i = 0; i < light.length; i += 1)
    light[i] =
      LUMA[0] * (data[4 * i] ?? 0) +
      LUMA[1] * (data[4 * i + 1] ?? 0) +
      LUMA[2] * (data[4 * i + 2] ?? 0);
  const soft = blurred(light, width, height, Math.max(1, Math.round(radius)));
  for (let i = 0; i < light.length; i += 1) {
    const more = Math.min(26, Math.max(-26, ((light[i] ?? 0) - (soft[i] ?? 0)) * amount));
    for (let channel = 0; channel < 3; channel += 1)
      data[4 * i + channel] = (data[4 * i + channel] ?? 0) + more;
  }
}

/** Les parties claires, étalées sur une petite grille, puis relues entre ses cases. */
function glowMap({ data, width, height }: Pixels): (x: number, y: number) => number {
  const cell = Math.max(1, width / 64);
  const across = Math.ceil(width / cell);
  const down = Math.ceil(height / cell);
  const sums = new Float32Array(across * down);
  const counts = new Float32Array(across * down);
  const step = Math.max(1, Math.floor(cell / 4));
  for (let y = 0; y < height; y += step)
    for (let x = 0; x < width; x += step) {
      const i = 4 * (y * width + x);
      const light =
        LUMA[0] * (data[i] ?? 0) + LUMA[1] * (data[i + 1] ?? 0) + LUMA[2] * (data[i + 2] ?? 0);
      const at = Math.floor(y / cell) * across + Math.floor(x / cell);
      sums[at] = (sums[at] ?? 0) + smooth(95, 215, light);
      counts[at] = (counts[at] ?? 0) + 1;
    }
  const means = sums.map((sum, at) => sum / Math.max(1, counts[at] ?? 1));
  const soft = blurred(blurred(means, across, down, 3), across, down, 3);
  const at = (x: number, y: number) =>
    soft[Math.min(down - 1, Math.max(0, y)) * across + Math.min(across - 1, Math.max(0, x))] ?? 0;
  return (x, y) => {
    const [u, v] = [x / cell - 0.5, y / cell - 0.5];
    const [column, row] = [Math.floor(u), Math.floor(v)];
    const [right, low] = [u - column, v - row];
    return (
      (at(column, row) * (1 - right) + at(column + 1, row) * right) * (1 - low) +
      (at(column, row + 1) * (1 - right) + at(column + 1, row + 1) * right) * low
    );
  };
}

/** Applique les effets sur place. `unit` : les points de cette image pour un point de la carte à 600 DPI. */
export function applyEffects(pixels: Pixels, effects: ArtEffects, unit = 1): void {
  const { data, width, height } = pixels;
  const part = (id: EffectId) => (effects[id] ?? 0) / 100;
  if (isSet(effects, "sharpness")) sharpen(pixels, 1.6 * part("sharpness"), 3 * unit);

  // La lumière garde le noir et le blanc ; le contraste tourne autour du gris moyen.
  const gamma = 2 ** -part("light");
  const contrast = part("contrast");
  const slope = contrast >= 0 ? 1 + contrast : 1 + 0.75 * contrast;
  const curve = Float32Array.from({ length: 256 }, (_, value) => {
    const lit = (value / 255) ** gamma - 0.5;
    return 255 * Math.min(1, Math.max(0, lit * slope + 0.5));
  });
  const saturation = part("saturation");
  const vivid = saturation >= 0 ? 1 + 1.2 * saturation : 1 + saturation;
  const warmth = part("warmth");
  const gains = [1 + 0.26 * warmth, 1 + 0.03 * warmth, 1 - 0.3 * warmth] as const;
  const sepia = part("sepia");
  const glow = isSet(effects, "glow") ? glowMap(pixels) : null;
  const tint = Number.parseInt((effects.glowColor ?? GLOW).slice(1), 16);
  const lamp = [(tint >> 16) & 255, (tint >> 8) & 255, tint & 255] as const;
  const shade = part("vignette");
  const grain = 46 * part("grain");
  const cell = Math.max(1, 2.5 * unit);

  for (let y = 0; y < height; y += 1) {
    const down = (2 * y) / height - 1;
    for (let x = 0; x < width; x += 1) {
      const i = 4 * (y * width + x);
      let red = curve[data[i] ?? 0] ?? 0;
      let green = curve[data[i + 1] ?? 0] ?? 0;
      let blue = curve[data[i + 2] ?? 0] ?? 0;
      let light = LUMA[0] * red + LUMA[1] * green + LUMA[2] * blue;
      red = (light + (red - light) * vivid) * gains[0];
      green = (light + (green - light) * vivid) * gains[1];
      blue = (light + (blue - light) * vivid) * gains[2];
      if (sepia) {
        light = LUMA[0] * red + LUMA[1] * green + LUMA[2] * blue;
        red += (Math.min(255, light * 1.06 + 22) - red) * sepia;
        green += (light * 0.92 + 12 - green) * sepia;
        blue += (light * 0.7 + 4 - blue) * sepia;
      }
      if (glow) {
        // Deux lumières s'ajoutent sans jamais dépasser le blanc.
        const force = 1.15 * part("glow") * glow(x, y);
        red += (255 - red) * (lamp[0] / 255) * force;
        green += (255 - green) * (lamp[1] / 255) * force;
        blue += (255 - blue) * (lamp[2] / 255) * force;
      }
      if (shade) {
        const across = (2 * x) / width - 1;
        // Un léger hasard évite les marches dans le dégradé.
        const far = across * across + down * down + 0.02 * noise(x, y);
        const left = 1 - shade * 0.96 * smooth(0.3, 1.75, far);
        red *= left;
        green *= left;
        blue *= left;
      }
      if (grain) {
        const speck = grain * noise(Math.floor(x / cell), Math.floor(y / cell));
        red += speck;
        green += speck;
        blue += speck;
      }
      data[i] = red;
      data[i + 1] = green;
      data[i + 2] = blue;
    }
  }
}

const lanczos = (x: number) => {
  if (x === 0) return 1;
  if (Math.abs(x) >= 3) return 0;
  const turn = Math.PI * x;
  return (3 * Math.sin(turn) * Math.sin(turn / 3)) / (turn * turn);
};

/**
 * Agrandit une partie de l'image jusqu'à cette taille, plus nettement que ne le fait un canevas.
 * `crop` est en points de l'image, et reste dedans.
 */
export function enlarged(
  { data, width, height }: Pixels,
  crop: { x: number; y: number; width: number; height: number },
  size: { width: number; height: number },
): Uint8ClampedArray<ArrayBuffer> {
  /** Pour chaque point d'arrivée, ses six voisins et leur part. */
  const taps = (from: number, length: number, count: number, whole: number) =>
    Array.from({ length: count }, (_, index) => {
      const center = from + ((index + 0.5) * length) / count - 0.5;
      const first = Math.floor(center) - 2;
      const shares = Array.from({ length: 6 }, (_, tap) => lanczos(center - first - tap));
      const sum = shares.reduce((total, share) => total + share, 0);
      return shares.map((share, tap) => ({
        at: Math.min(whole - 1, Math.max(0, first + tap)),
        share: share / sum,
      }));
    });
  const columns = taps(crop.x, crop.width, size.width, width);
  const rows = taps(crop.y, crop.height, size.height, height);
  const top = Math.min(...rows.flatMap((row) => row.map(({ at }) => at)).slice(0, 6));
  const bottom = Math.max(...rows.flatMap((row) => row.map(({ at }) => at)).slice(-6));
  const middle = new Float32Array(3 * size.width * (bottom - top + 1));
  for (let y = top; y <= bottom; y += 1)
    for (let x = 0; x < size.width; x += 1)
      for (const { at, share } of columns[x] ?? []) {
        const to = 3 * ((y - top) * size.width + x);
        const from = 4 * (y * width + at);
        for (let channel = 0; channel < 3; channel += 1)
          middle[to + channel] = (middle[to + channel] ?? 0) + share * (data[from + channel] ?? 0);
      }
  const result = new Uint8ClampedArray(4 * size.width * size.height);
  const line = new Float32Array(3 * size.width);
  for (let y = 0; y < size.height; y += 1) {
    line.fill(0);
    for (const { at, share } of rows[y] ?? []) {
      const start = 3 * (at - top) * size.width;
      for (let i = 0; i < line.length; i += 1)
        line[i] = (line[i] ?? 0) + share * (middle[start + i] ?? 0);
    }
    for (let x = 0; x < size.width; x += 1) {
      const i = 4 * (y * size.width + x);
      for (let channel = 0; channel < 3; channel += 1)
        result[i + channel] = line[3 * x + channel] ?? 0;
      result[i + 3] = 255;
    }
  }
  return result;
}
