import { CARD_IMAGE_ORIGIN, isCreationUrl } from "../domain/card.ts";
import type { ImageSize } from "../domain/resolution.ts";
import { readableUrl } from "./creation-urls.ts";

/** Un fichier PNG donne sa taille dans ses 24 premiers octets : l'image entière reste où elle est. */
const PNG_HEADER = 24;
const PNG_SIGNATURE = 0x89504e47;

const known = new Map<string, Promise<ImageSize>>();

function pngSize(bytes: ArrayBuffer): ImageSize | null {
  if (bytes.byteLength < PNG_HEADER) return null;
  const view = new DataView(bytes);
  if (view.getUint32(0) !== PNG_SIGNATURE) return null;
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

/** Autre format ou autre source : le navigateur lit l'image lui-même, sans droit d'accès particulier. */
async function decodedSize(url: string): Promise<ImageSize> {
  const image = new Image();
  image.src = url;
  await image.decode();
  return { width: image.naturalWidth, height: image.naturalHeight };
}

async function measure(url: string): Promise<ImageSize> {
  if (isCreationUrl(url)) {
    // Le rendu fait toujours 600 DPI : c'est l'illustration qui dit si la carte sera nette.
    const drawn = await (await import("./creations.ts")).drawnSize(url);
    if (drawn) return drawn;
  }
  // Seul Scryfall laisse une page lire le début d'un fichier.
  if (!url.startsWith(CARD_IMAGE_ORIGIN)) return decodedSize(await readableUrl(url));
  const response = await fetch(url, { headers: { Range: `bytes=0-${PNG_HEADER - 1}` } });
  if (!response.ok) throw new Error(`Image illisible : ${response.status}`);
  return pngSize(await response.arrayBuffer()) ?? decodedSize(url);
}

export const forgetImageSizes = () => known.clear();

/** Taille réelle de l'image à imprimer. Une même image n'est mesurée qu'une fois ; un échec se retente. */
export function imageSize(url: string): Promise<ImageSize> {
  const pending = known.get(url);
  if (pending) return pending;
  const measured = measure(url);
  known.set(url, measured);
  measured.catch(() => known.delete(url));
  return measured;
}
