import * as v from "valibot";

const Reply = v.object({ icon_svg_uri: v.pipe(v.string(), v.url()) });
/** La finesse du symbole, avant qu'il prenne sa taille sur la carte. */
const SIDE = 512;
const TIMEOUT_MS = 10_000;

const known = new Map<string, Promise<HTMLCanvasElement>>();

/** Certains dessins flottent dans une grande marge : seul le symbole compte. */
function trimmed(image: HTMLImageElement): HTMLCanvasElement {
  const sheet = document.createElement("canvas");
  sheet.width = image.width;
  sheet.height = image.height;
  const pen = sheet.getContext("2d", { willReadFrequently: true });
  if (!pen) throw new Error("Dessin impossible");
  pen.drawImage(image, 0, 0);
  const { data, width, height } = pen.getImageData(0, 0, sheet.width, sheet.height);
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let index = 3; index < data.length; index += 4) {
    if ((data[index] ?? 0) < 40) continue;
    const x = ((index - 3) / 4) % width;
    const y = Math.floor((index - 3) / 4 / width);
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  if (right < 0) throw new Error("Symbole vide");
  const shown = document.createElement("canvas");
  shown.width = right - left + 1;
  shown.height = bottom - top + 1;
  shown.getContext("2d")?.drawImage(sheet, -left, -top);
  return shown;
}

async function read(code: string): Promise<HTMLCanvasElement> {
  const get = async (url: string) => {
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) throw new Error(`Symbole introuvable : ${response.status}`);
    return response;
  };
  const answer = await get(`https://api.scryfall.com/sets/${encodeURIComponent(code)}`);
  const { icon_svg_uri } = v.parse(Reply, await answer.json());
  const source = await (await get(icon_svg_uri)).text();
  const { documentElement: svg } = new DOMParser().parseFromString(source, "image/svg+xml");
  const [, , width = 0, height = 0] = (svg.getAttribute("viewBox") ?? "")
    .split(/[\s,]+/)
    .map(Number);
  if (svg.tagName !== "svg" || !(width > 0 && height > 0)) throw new Error("Symbole illisible");
  // Sans taille écrite, certains navigateurs refusent de dessiner un SVG.
  const scale = SIDE / Math.max(width, height);
  svg.setAttribute("width", String(width * scale));
  svg.setAttribute("height", String(height * scale));
  const url = URL.createObjectURL(
    new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" }),
  );
  const image = new Image();
  image.src = url;
  await image.decode();
  URL.revokeObjectURL(url);
  return trimmed(image);
}

/** Le symbole d'une extension, lu chez Scryfall à la demande. `null` : il n'a pas pu l'être. */
export async function readSetSymbol(code: string): Promise<HTMLCanvasElement | null> {
  const loading = known.get(code) ?? read(code);
  known.set(code, loading);
  try {
    return await loading;
  } catch {
    // Le prochain dessin réessaie.
    known.delete(code);
    return null;
  }
}
