import {
  grayscale,
  PDFDocument,
  type PDFImage,
  type PDFDocument as Pdf,
  PrintScaling,
  StandardFonts,
} from "@cantoo/pdf-lib";
import { CARD, PAGE, type PrintPage, type Segment } from "../domain/sheet.ts";
import { isPng } from "./lighten.ts";

export type PdfInput = {
  pages: PrintPage[];
  loadImage: (url: string) => Promise<Uint8Array>;
  onProgress: (done: number, total: number) => void;
};

/** Trait de la mire et demi-hauteur de ses bouts, en points. */
const RULER = { width: 0.5, tick: 3 };
/** Images téléchargées en même temps. */
const READ_AHEAD = 4;
const JPEG_START = [0xff, 0xd8, 0xff];

function startsWith(bytes: Uint8Array, signature: number[]): boolean {
  return signature.every((value, index) => bytes[index] === value);
}

const isWebp = (bytes: Uint8Array) =>
  String.fromCharCode(...bytes.subarray(0, 4), ...bytes.subarray(8, 12)) === "RIFFWEBP";

/** Un PDF ne sait pas lire le WebP : les mêmes pixels, en PNG, donc sans perte. */
async function webpToPng(bytes: Uint8Array): Promise<Uint8Array> {
  const image = await createImageBitmap(new Blob([bytes as Uint8Array<ArrayBuffer>]));
  const canvas = new OffscreenCanvas(image.width, image.height);
  canvas.getContext("2d")?.drawImage(image, 0, 0);
  image.close();
  return new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer());
}

/** Incorpore l'image d'origine. Le format vient des octets, car une adresse peut mentir. */
async function embed(pdf: Pdf, bytes: Uint8Array): Promise<PDFImage> {
  if (isPng(bytes)) return pdf.embedPng(bytes);
  if (startsWith(bytes, JPEG_START)) return pdf.embedJpg(bytes);
  if (isWebp(bytes)) return pdf.embedPng(await webpToPng(bytes));
  throw new Error("Format d'image non pris en charge");
}

/** Une image refusée ou impossible à lire, avec son adresse pour nommer la carte. */
export class ImageError extends Error {
  readonly url: string;
  constructor(url: string, cause: unknown) {
    super(cause instanceof Error ? cause.message : "Image illisible", { cause });
    this.url = url;
  }
}

/** Fabrique le PDF complet, ou échoue : jamais de document avec une image manquante. */
export async function buildPdf({ pages, loadImage, onProgress }: PdfInput): Promise<Uint8Array> {
  if (pages.length === 0) throw new Error("Aucune page à imprimer");
  const pdf = await PDFDocument.create();
  // Demande au lecteur de PDF d'imprimer à 100 % par défaut.
  pdf.catalog.getOrCreateViewerPreferences().setPrintScaling(PrintScaling.None);
  const urls = [
    ...new Set(pages.flatMap(({ placements }) => placements.map(({ imageUrl }) => imageUrl))),
  ];
  const images = new Map<string, PDFImage>();
  // Quelques images d'avance, jamais plus : la mémoire reste bornée, même avec un gros deck.
  const ahead: Promise<Uint8Array>[] = [];
  const start = (index: number) => {
    const url = urls[index];
    if (url === undefined) return;
    const loading = loadImage(url);
    // L'échec se lit à son tour, plus bas : d'ici là, il ne doit pas passer pour oublié.
    loading.catch(() => {});
    ahead.push(loading);
  };
  for (let index = 0; index < READ_AHEAD; index += 1) start(index);
  for (const [index, url] of urls.entries()) {
    try {
      const image = await embed(pdf, (await ahead.shift()) ?? new Uint8Array());
      // Compressée tout de suite : en attendant la fin, chaque image garderait ses pixels bruts en mémoire.
      await image.embed();
      images.set(url, image);
    } catch (error) {
      throw new ImageError(url, error);
    }
    start(index + READ_AHEAD);
    onProgress(images.size, urls.length);
  }
  for (const { placements, marks, ruler } of pages) {
    const page = pdf.addPage([PAGE.width, PAGE.height]);
    for (const { imageUrl, x, y } of placements) {
      const image = images.get(imageUrl);
      if (!image) throw new Error("Image absente du document");
      page.drawImage(image, { x, y, width: CARD.width, height: CARD.height });
    }
    const draw = ({ x1, y1, x2, y2 }: Segment, thickness: number, gray: number) =>
      page.drawLine({
        start: { x: x1, y: y1 },
        end: { x: x2, y: y2 },
        thickness,
        color: grayscale(gray),
      });
    for (const segment of marks?.segments ?? []) draw(segment, marks?.width ?? 0, marks?.gray ?? 0);
    if (ruler) {
      const { x1, x2, y1: y } = ruler;
      draw(ruler, RULER.width, 0);
      for (const x of [x1, x2])
        draw({ x1: x, y1: y - RULER.tick, x2: x, y2: y + RULER.tick }, RULER.width, 0);
      page.drawText("50 mm", {
        x: (x1 + x2) / 2 - 9,
        y: y + 3,
        size: 7,
        font: await pdf.embedFont(StandardFonts.Helvetica),
      });
    }
  }
  return pdf.save();
}
