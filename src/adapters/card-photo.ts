import * as v from "valibot";
import type { Card } from "../domain/card.ts";
import { distance, SIGNATURE, SURE_DISTANCE, signatureOf } from "../domain/likeness.ts";
import { listPrintings, type PrintingOptions } from "./printings.ts";
import { findCards, type LookupOptions } from "./scryfall.ts";
import { flatten } from "./straighten.ts";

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

/** Le tirage qui ressemble le plus à cette image. `null` : aucun n'a pu se lire. */
export async function findPrinting(
  image: Blob,
  card: Card,
  {
    onProgress,
    ...options
  }: Omit<PrintingOptions, "onPage"> & { onProgress?: (part: number) => void } = {},
): Promise<{ card: Card; isSure: boolean } | null> {
  // Une photo prise de travail se compare aussi une fois la carte remise à plat.
  const flat = await flatten(image).catch(() => null);
  const wanted = await Promise.all([image, ...(flat ? [flat] : [])].map(readSignature));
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
        const shown = await readSignature(await response.blob());
        const away = Math.min(...wanted.map((each) => distance(each, shown)));
        if (!best || away < best.away) best = { card: next.card, away };
      }
      done += 1;
      onProgress?.(done / total);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  const found = best as { card: Card; away: number } | null;
  return found && { card: found.card, isSure: found.away <= SURE_DISTANCE };
}

/** La carte remise à plat, si l'image montre autre chose qu'elle. Un scan déjà cadré reste tel quel. */
async function straightCard(image: Blob): Promise<Blob | null> {
  const bitmap = await createImageBitmap(image);
  const { width, height } = bitmap;
  bitmap.close();
  const isFramed = Math.abs(width / height / CARD_RATIO - 1) < 0.03;
  return isFramed ? null : flatten(image);
}

const Named = v.object({ name: v.pipe(v.string(), v.minLength(1)) });
/** Un nom lu de travers : Scryfall retrouve la carte la plus proche, ou dit qu'il hésite. */
async function nearestName(name: string, options: LookupOptions): Promise<string | null> {
  const url = `https://api.scryfall.com/cards/named?fuzzy=${encodeURIComponent(name)}`;
  const response = await (options.fetch ?? fetch)(
    url,
    options.signal ? { signal: options.signal } : {},
  );
  if (!response.ok) return null;
  const parsed = v.safeParse(Named, await response.json());
  return parsed.success ? parsed.output.name : null;
}

/** La carte qui porte ce nom. */
export async function findByName(
  name: string,
  options: LookupOptions = {},
): Promise<{ card: Card; isSure: boolean } | null> {
  // « Treasure » n'est le nom d'aucune carte, mais celui d'un jeton.
  for (const isToken of [false, true]) {
    const { results } = await findCards([{ name, isToken }], options);
    if (results[0]?.card) return { card: results[0].card, isSure: true };
  }
  return null;
}

export type PhotoStep = "naming" | "comparing";
type Options = LookupOptions & { onStep?: (step: PhotoStep, progress: number) => void };

/**
 * La carte que montre cette image, et son tirage. Les noms déjà connus d'abord ; s'ils manquent, ou si
 * aucun tirage ne ressemble à l'image, le nom se lit dessus. `null` : il faut demander le nom.
 */
export async function recogniseCard(
  image: Blob,
  names: readonly string[],
  { onStep, ...options }: Options = {},
): Promise<{ card: Card; isSure: boolean } | null> {
  const find = async (name: string) => (await findByName(name, options))?.card ?? null;
  const compared = async (card: Card) =>
    (await findPrinting(image, card, {
      ...options,
      onProgress: (progress) => onStep?.("comparing", progress),
    })) ?? { card, isSure: false };

  let guess: { card: Card; isSure: boolean } | null = null;
  for (const name of names) {
    const card = await find(name);
    if (!card) continue;
    guess = await compared(card);
    if (guess.isSure) return guess;
    break;
  }
  onStep?.("naming", 0);
  const read = await import("./read-name.ts")
    .then(async ({ readCardName }) =>
      readCardName((await straightCard(image).catch(() => null)) ?? image, {
        ...(options.signal && { signal: options.signal }),
        onProgress: (progress) => onStep?.("naming", progress),
      }),
    )
    .catch(() => []);
  options.signal?.throwIfAborted();
  for (const name of read) {
    const nearest = (await find(name)) ? name : await nearestName(name, options);
    const card = nearest && (await find(nearest));
    if (!card || (guess && card.oracleId === guess.card.oracleId)) continue;
    const other = await compared(card);
    if (other.isSure) return other;
    guess ??= other;
  }
  return guess;
}
