import {
  grayscale,
  PDFDocument,
  type PDFImage,
  type PDFDocument as Pdf,
  PrintScaling,
} from "@cantoo/pdf-lib";
import { CARD, type CutMarks, PAGE, type Placement } from "../domain/sheet.ts";

export type PdfInput = {
  pages: Placement[][];
  /** Traits de coupe, un ensemble par page. */
  marks: CutMarks[];
  loadImage: (url: string) => Promise<Uint8Array>;
  onProgress: (done: number, total: number) => void;
};

const PNG_START = [0x89, 0x50, 0x4e, 0x47];
const JPEG_START = [0xff, 0xd8, 0xff];

function startsWith(bytes: Uint8Array, signature: number[]): boolean {
  return signature.every((value, index) => bytes[index] === value);
}

/** Incorpore l'image d'origine. Le format vient des octets, car une adresse peut mentir. */
function embed(pdf: Pdf, bytes: Uint8Array): Promise<PDFImage> {
  if (startsWith(bytes, PNG_START)) return pdf.embedPng(bytes);
  if (startsWith(bytes, JPEG_START)) return pdf.embedJpg(bytes);
  throw new Error("Format d'image non pris en charge");
}

/** Fabrique le PDF complet, ou échoue : jamais de document avec une image manquante. */
export async function buildPdf({
  pages,
  marks,
  loadImage,
  onProgress,
}: PdfInput): Promise<Uint8Array> {
  if (pages.length === 0) throw new Error("Aucune page à imprimer");
  const pdf = await PDFDocument.create();
  // Demande au lecteur de PDF d'imprimer à 100 % par défaut.
  pdf.catalog.getOrCreateViewerPreferences().setPrintScaling(PrintScaling.None);
  const urls = [...new Set(pages.flat().map((placement) => placement.imageUrl))];
  const images = new Map<string, PDFImage>();
  // Une image à la fois : la mémoire reste bornée, même avec un gros deck.
  for (const url of urls) {
    images.set(url, await embed(pdf, await loadImage(url)));
    onProgress(images.size, urls.length);
  }
  for (const [index, placements] of pages.entries()) {
    const page = pdf.addPage([PAGE.width, PAGE.height]);
    for (const { imageUrl, x, y } of placements) {
      const image = images.get(imageUrl);
      if (!image) throw new Error("Image absente du document");
      page.drawImage(image, { x, y, width: CARD.width, height: CARD.height });
    }
    const sheet = marks[index];
    if (!sheet) throw new Error("Traits de coupe absents");
    for (const { x1, y1, x2, y2 } of sheet.segments) {
      page.drawLine({
        start: { x: x1, y: y1 },
        end: { x: x2, y: y2 },
        thickness: sheet.width,
        color: grayscale(sheet.gray),
      });
    }
  }
  return pdf.save();
}
