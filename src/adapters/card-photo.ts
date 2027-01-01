import * as v from "valibot";
import type { Card } from "../domain/card.ts";
import { closestNames } from "../domain/closest-name.ts";
import { distance, SIGNATURE, SURE_DISTANCE, signatureOf } from "../domain/likeness.ts";
import { listPrintings, type PrintingOptions } from "./printings.ts";
import { BARE, isBare } from "./read-name.ts";
import { findCards, type LookupOptions } from "./scryfall.ts";
import { flatten } from "./straighten.ts";

const CARD_RATIO = 63.5 / 88.9;
/** Assez pour aller vite, sans noyer le site d'images. */
const AT_ONCE = 8;
/** Les noms approchés essayés avant de demander à la personne. */
const MOST_TRIES = 4;

/** `isTrimmed` : l'image s'arrête au cadre, le bord de la carte lui est rendu. `null` : elle a déjà le sien. */
async function readSignature(image: Blob): Promise<number[]>;
async function readSignature(image: Blob, isTrimmed: true): Promise<number[] | null>;
async function readSignature(image: Blob, isTrimmed = false): Promise<number[] | null> {
  const bitmap = await createImageBitmap(image);
  const canvas = document.createElement("canvas");
  canvas.width = SIGNATURE.width;
  canvas.height = SIGNATURE.height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Dessin impossible");
  context.imageSmoothingQuality = "high";
  if (isTrimmed) {
    const isCut = isBare(bitmap);
    const [x, y, width, height] = BARE;
    context.fillRect(0, 0, canvas.width, canvas.height);
    const place = [
      x * canvas.width,
      y * canvas.height,
      width * canvas.width,
      height * canvas.height,
    ];
    const [left = 0, top = 0, across = 0, down = 0] = place;
    context.drawImage(bitmap, left, top, across, down);
    bitmap.close();
    return isCut ? signatureOf(context.getImageData(0, 0, canvas.width, canvas.height).data) : null;
  }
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
  const bordered = await readSignature(image, true);
  const wanted = [
    ...(await Promise.all([image, ...(flat ? [flat] : [])].map((each) => readSignature(each)))),
    ...(bordered ? [bordered] : []),
  ];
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

const Catalog = v.object({ data: v.array(v.string()) });
let catalog: Promise<string[]> | null = null;
/** Tous les noms de cartes, environ 250 Ko, pour les images difficiles seulement. */
function allNames(options: LookupOptions): Promise<string[]> {
  const load = async () => {
    const response = await (options.fetch ?? fetch)("https://api.scryfall.com/catalog/card-names");
    if (!response.ok) throw new Error(`Noms introuvables : ${response.status}`);
    return v.parse(Catalog, await response.json()).data;
  };
  catalog ??= load();
  catalog.catch(() => {
    catalog = null;
  });
  return catalog;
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
  const seen = new Set(guess ? [guess.card.oracleId] : []);
  const tryCard = async (card: Card | null | "", isClose = true) => {
    if (!card || seen.has(card.oracleId)) return null;
    seen.add(card.oracleId);
    const other = await compared(card);
    // Un nom trop loin de ce qui est lu ne compte que si l'image le confirme.
    if (isClose) guess ??= other;
    return other.isSure ? other : null;
  };
  for (const name of read) {
    const nearest = (await find(name)) ? name : await nearestName(name, options);
    const sure = await tryCard(nearest && (await find(nearest)));
    if (sure) return sure;
  }
  // Une petite image se lit de travers : les noms les plus proches, départagés par leur ressemblance.
  const known = read.length > 0 ? await allNames(options).catch(() => []) : [];
  for (const name of read.flatMap((each) => closestNames(each, known, 2)).slice(0, MOST_TRIES)) {
    const sure = await tryCard(await find(name), false);
    if (sure) return sure;
  }
  return guess;
}
