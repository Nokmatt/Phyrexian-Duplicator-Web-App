import type { Card } from "../domain/card.ts";
import { distance, MAX_DISTANCE, SIGNATURE, signatureOf } from "../domain/likeness.ts";
import { listPrintings, type PrintingOptions } from "./printings.ts";

const CARD_RATIO = 63.5 / 88.9;
/** Assez pour aller vite, sans noyer le site d'images. */
const AT_ONCE = 8;

async function readSignature(image: Blob): Promise<number[]> {
  const bitmap = await createImageBitmap(image);
  const canvas = document.createElement("canvas");
  canvas.width = SIGNATURE.width;
  canvas.height = SIGNATURE.height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Dessin impossible");
  context.imageSmoothingQuality = "high";
  // Une image plus large ou plus haute qu'une carte se lit en son milieu.
  const width = Math.min(bitmap.width, bitmap.height * CARD_RATIO);
  const height = width / CARD_RATIO;
  context.drawImage(
    bitmap,
    (bitmap.width - width) / 2,
    (bitmap.height - height) / 2,
    width,
    height,
    0,
    0,
    canvas.width,
    canvas.height,
  );
  bitmap.close();
  return signatureOf(context.getImageData(0, 0, canvas.width, canvas.height).data);
}

/** Le tirage que montre cette image, parmi tous ceux de la carte. `null` : aucun ne lui ressemble. */
export async function findPrinting(
  image: Blob,
  card: Card,
  {
    onProgress,
    ...options
  }: Omit<PrintingOptions, "onPage"> & { onProgress?: (part: number) => void } = {},
): Promise<Card | null> {
  const wanted = await readSignature(image);
  const waiting = await listPrintings(card, options);
  const { length: total } = waiting;
  let best: { card: Card; away: number } | null = null;
  let done = 0;
  const work = async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) {
      const url = next.card.faces[0]?.previewUrl.replace("/normal/", "/small/") ?? "";
      const init = options.signal ? { signal: options.signal } : {};
      const response = await (options.fetch ?? fetch)(url, init).catch(() => null);
      options.signal?.throwIfAborted();
      if (response?.ok) {
        const away = distance(wanted, await readSignature(await response.blob()));
        if (!best || away < best.away) best = { card: next.card, away };
      }
      done += 1;
      onProgress?.(done / total);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  const found = best as { card: Card; away: number } | null;
  return found && found.away <= MAX_DISTANCE ? found.card : null;
}
