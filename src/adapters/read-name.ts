const CARD_RATIO = 63.5 / 88.9;
/** La hauteur donnée au bandeau. Plus petite pour les lettres claires : le grain du fond s'y perd. */
const DARK_HEIGHT = 96;
const LIGHT_HEIGHT = 48;
/** Un bandeau de quelques points se lit mieux agrandi davantage, puis moins : deux essais. */
const SMALL = 24;
const SMALL_HEIGHTS = [60, 36] as const;
/** Au-delà, sur 100, les autres lectures n'apprendraient rien. */
const SURE = 88;
const LEAST = 30;
const MAX_NAMES = 3;

/** Le cadre des anciennes cartes, en parts de la carte : gauche, haut, largeur, hauteur. */
export const BARE = [74 / 1500, 82 / 2100, 1352 / 1500, 1932 / 2100] as const;

/** Le bord noir ou blanc manque : le tour de l'image a la couleur du cadre. */
export function isBare(image: ImageBitmap): boolean {
  const canvas = document.createElement("canvas");
  canvas.width = 40;
  canvas.height = 56;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return false;
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, 40, 56);
  // Loin des coins, ronds et parfois vides.
  return [0, 39].every((side) => {
    const { data } = context.getImageData(side, 12, 1, 32);
    const sums = [0, 0, 0];
    for (const [index, value] of data.entries())
      if (index % 4 < 3) sums[index % 4] = (sums[index % 4] ?? 0) + (value * 4) / data.length;
    const [low, high] = [Math.min(...sums), Math.max(...sums)];
    return high > 70 && !(low > 190 && high - low < 22);
  });
}

/** Le bandeau du nom, en parts de la carte. Les premiers cadres l'écrivent plus haut, en clair. */
const BANDS = [
  // 2015 et après.
  { left: 0.06, right: 0.75, top: 0.045, bottom: 0.105, isLight: false },
  // 2003.
  { left: 0.08, right: 0.75, top: 0.06, bottom: 0.104, isLight: false },
  // 1997, puis 1993.
  { left: 0.1, right: 0.75, top: 0.046, bottom: 0.092, isLight: true },
  { left: 0.06, right: 0.72, top: 0.037, bottom: 0.084, isLight: true },
  // Nom clair sur une grande illustration.
  { left: 0.06, right: 0.75, top: 0.045, bottom: 0.105, isLight: true },
] as const;
type Band = { left: number; right: number; top: number; bottom: number; isLight: boolean };

/** Une image rognée au ras du cadre : les mêmes bandeaux, une fois le bord de la carte enlevé. */
const BARE_BANDS = [BANDS[3], BANDS[2], BANDS[0], BANDS[1]].map((band): Band => {
  const [side, top, width, height] = BARE;
  return {
    left: Math.max(0, (band.left - side) / width),
    right: (band.right - side) / width,
    top: Math.max(0, (band.top - top) / height),
    bottom: (band.bottom - top) / height,
    isLight: band.isLight,
  };
});

/** Le bandeau en gris, contrasté, lettres sombres sur fond clair. */
function drawBand(image: ImageBitmap, band: Band, tall: number): HTMLCanvasElement {
  // Une image plus large ou plus haute qu'une carte se lit en son milieu.
  const width = Math.min(image.width, image.height * CARD_RATIO);
  const height = width / CARD_RATIO;
  const source = {
    x: (image.width - width) / 2 + band.left * width,
    y: (image.height - height) / 2 + band.top * height,
    width: (band.right - band.left) * width,
    height: (band.bottom - band.top) * height,
  };
  const canvas = document.createElement("canvas");
  canvas.height = tall;
  canvas.width = Math.round((source.width / source.height) * canvas.height);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Dessin impossible");
  context.imageSmoothingQuality = "high";
  context.drawImage(
    image,
    source.x,
    source.y,
    source.width,
    source.height,
    0,
    0,
    canvas.width,
    canvas.height,
  );
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = pixels;
  const grays = new Uint8Array(data.length / 4);
  for (let index = 0; index < grays.length; index += 1) {
    const at = index * 4;
    const color = [data[at] ?? 0, data[at + 1] ?? 0, data[at + 2] ?? 0];
    // Un fond de couleur s'éloigne ainsi des lettres, qui sont presque noires ou presque blanches.
    grays[index] = band.isLight ? Math.min(...color) : Math.max(...color);
  }
  const sorted = grays.slice().sort();
  const dark = sorted[Math.floor(sorted.length * 0.02)] ?? 0;
  const light = sorted[Math.floor(sorted.length * 0.98)] ?? 255;
  const range = Math.max(1, light - dark);
  for (const [index, gray] of grays.entries()) {
    const level = Math.min(255, Math.max(0, ((gray - dark) * 255) / range));
    data.fill(band.isLight ? 255 - level : level, index * 4, index * 4 + 3);
  }
  context.putImageData(pixels, 0, 0);
  return canvas;
}

export type ReadWord = { text: string; confidence: number };

/** Le nom, sans ce que le bord du cadre ou le coût de mana font lire autour. */
export function nameOf(words: readonly ReadWord[]): { text: string; confidence: number } | null {
  const isWord = ({ text, confidence }: ReadWord) =>
    confidence >= LEAST && /\p{L}{2}|^[àyoaAI]$/u.test(text);
  const first = words.findIndex((each) => isWord(each) && /\p{L}{2}/u.test(each.text));
  const last = words.findLastIndex((each) => isWord(each) && /\p{L}{2}/u.test(each.text));
  if (first < 0) return null;
  // « A » ou « L' » en tête font partie du nom.
  const start = first > 0 && /^(?:A|À|Y)$/.test(words[first - 1]?.text ?? "") ? first - 1 : first;
  const kept = words.slice(start, last + 1);
  const text = kept
    .map((each) => each.text)
    .join(" ")
    .replace(/[’‘`´]/g, "'")
    .replace(/[^\p{L}\p{N} ',&!?:/-]/gu, "")
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}!?]+$/gu, "")
    .replace(/\s+/g, " ");
  if (text.length < 3) return null;
  // Un mot écarté compte dans le total : un nom à moitié lu n'est jamais sûr.
  const letters = words.reduce((sum, each) => sum + each.text.length, 0);
  const confidence =
    kept.reduce((sum, each) => sum + each.confidence * each.text.length, 0) / letters;
  return { text, confidence };
}

export type ReadNameOptions = {
  signal?: AbortSignal | undefined;
  /** De 0 à 1. */
  onProgress?: ((progress: number) => void) | undefined;
};

/**
 * Le nom écrit en haut d'une carte vue de face, le plus sûr d'abord. Aucun : rien de lisible.
 * Tout se passe dans le navigateur. Le lecteur ne se charge qu'ici ; s'il manque, une erreur.
 */
export async function readCardName(
  image: Blob,
  { signal, onProgress }: ReadNameOptions = {},
): Promise<string[]> {
  signal?.throwIfAborted();
  const [{ createWorker, OEM, PSM }, bitmap] = await Promise.all([
    import("tesseract.js"),
    createImageBitmap(image),
  ]);
  const folder = new URL(`${import.meta.env.BASE_URL}ocr`, location.href).href;
  const loading = createWorker("eng+fra", OEM.LSTM_ONLY, {
    workerPath: `${folder}/worker.min.js`,
    corePath: `${folder}/tesseract-core-simd-lstm.wasm.js`,
    langPath: folder,
    // Le navigateur garde déjà ces fichiers : inutile d'en ranger une copie.
    cacheMethod: "none",
    workerBlobURL: false,
    errorHandler: () => {},
  });
  // Un abandon pendant le chargement ferme le lecteur dès qu'il arrive.
  const close = () => void loading.then((worker) => worker.terminate()).catch(() => {});
  signal?.addEventListener("abort", close, { once: true });
  const aborted = new Promise<never>((_, reject) =>
    signal?.addEventListener("abort", () => reject(signal.reason), { once: true }),
  );
  aborted.catch(() => {});
  try {
    const worker = await Promise.race([loading, aborted]);
    onProgress?.(0.5);
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_LINE });
    const found = new Map<string, number>();
    const bands: readonly Band[] = isBare(bitmap) ? [...BARE_BANDS, ...BANDS] : BANDS;
    const tries = bands.flatMap((band) => {
      const isSmall = (band.bottom - band.top) * bitmap.height < SMALL;
      const heights = !band.isLight ? [DARK_HEIGHT] : isSmall ? SMALL_HEIGHTS : [LIGHT_HEIGHT];
      return heights.map((height) => ({ band, height }));
    });
    for (const [index, { band, height }] of tries.entries()) {
      const { data } = await Promise.race([
        worker.recognize(drawBand(bitmap, band, height), {}, { text: true, blocks: true }),
        aborted,
      ]);
      const words = (data.blocks ?? []).flatMap((block) =>
        block.paragraphs.flatMap((paragraph) => paragraph.lines.flatMap((line) => line.words)),
      );
      const name = nameOf(words);
      if (name) found.set(name.text, Math.max(name.confidence, found.get(name.text) ?? 0));
      onProgress?.(0.5 + (0.5 * (index + 1)) / tries.length);
      if (name && name.confidence >= SURE) break;
    }
    onProgress?.(1);
    return [...found]
      .filter(([, confidence]) => confidence >= LEAST)
      .sort(([, a], [, b]) => b - a)
      .slice(0, MAX_NAMES)
      .map(([text]) => text);
  } finally {
    signal?.removeEventListener("abort", close);
    bitmap.close();
    if (!signal?.aborted) close();
  }
}
