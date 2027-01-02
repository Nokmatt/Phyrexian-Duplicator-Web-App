import * as v from "valibot";
import { CARD_IMAGE_ORIGIN } from "../domain/card.ts";
import type { CardArt } from "../domain/card-art.ts";
import { CREATION_SET } from "../domain/creation.ts";
import type { OnlyFace } from "../domain/faces.ts";
import { createClient, type LookupOptions } from "./scryfall.ts";

const API = "https://api.scryfall.com/cards";
const Art = {
  illustration_id: v.optional(v.nullable(v.string())),
  artist: v.optional(v.nullable(v.string())),
  image_uris: v.optional(
    v.object({ art_crop: v.pipe(v.string(), v.startsWith(CARD_IMAGE_ORIGIN)) }),
  ),
};
const Raw = v.object({
  ...Art,
  id: v.string(),
  oracle_id: v.optional(v.string()),
  set: v.string(),
  set_name: v.optional(v.string(), ""),
  collector_number: v.string(),
  released_at: v.optional(v.string(), ""),
  image_status: v.optional(v.nullable(v.string())),
  card_faces: v.optional(v.array(v.object(Art))),
});

function toArt(raw: unknown, index: OnlyFace): CardArt[] {
  const parsed = v.safeParse(Raw, raw);
  if (!parsed.success) return [];
  const card = parsed.output;
  const face = card.card_faces?.[index];
  if (index === 1 && !face?.image_uris) return [];
  const url = (face?.image_uris ?? card.image_uris)?.art_crop;
  // Une image provisoire de Scryfall n'est pas une illustration.
  if (!url || card.image_status === "missing" || card.image_status === "placeholder") return [];
  return [
    {
      id: face?.illustration_id ?? card.illustration_id ?? `${card.id}/${index}`,
      artist: face?.artist ?? card.artist ?? "",
      set: card.set.toUpperCase(),
      setName: card.set_name,
      number: card.collector_number,
      releasedAt: card.released_at,
      url,
      isSharp: card.image_status === "highres_scan",
    },
  ];
}

/** La carte dont on cherche les illustrations : son nom anglais suffit. */
export type ArtOwner = { name: string; oracleId?: string | undefined };

/**
 * Toutes les illustrations différentes d'une face, des éditions les plus récentes aux plus
 * anciennes. `onPage` rend tout ce qui est déjà reçu. Une panne lance une erreur.
 */
export async function listCardArts(
  { name, oracleId: known }: ArtOwner,
  face: OnlyFace,
  {
    onPage,
    ...options
  }: LookupOptions & { onPage?: (arts: CardArt[], progress: number) => void } = {},
): Promise<CardArt[]> {
  if (known?.startsWith(`${CREATION_SET}:`)) return [];
  const request = createClient(options);
  let oracleId = known;
  if (!oracleId) {
    const { data } = await request(`${API}/collection`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifiers: [{ name: name.split(" // ")[0] }] }),
    });
    const found = v.safeParse(Raw, data[0]);
    oracleId = found.success ? found.output.oracle_id : undefined;
  }
  if (!oracleId) return [];
  const query = new URLSearchParams({
    q: `oracleid:${oracleId}`,
    unique: "prints",
    order: "released",
    include_extras: "true",
    include_variations: "true",
  });
  const arts = new Map<string, CardArt>();
  let next: string | undefined = `${API}/search?${query}`;
  let read = 0;
  while (next) {
    const { data, nextPage, total } = await request(next);
    read += data.length;
    for (const art of data.flatMap((raw) => toArt(raw, face))) {
      const previous = arts.get(art.id);
      const best = previous && (previous.isSharp || !art.isSharp) ? previous : art;
      const editions = previous?.editions ?? [];
      const { set, setName, number } = art;
      if (!editions.some((e) => e.set === set && e.number === number))
        editions.push({ set, setName, number });
      const alternate = previous?.alternate ?? [];
      const other = best === art ? previous : art;
      if (other && other.url !== best.url && !alternate.includes(other.url))
        alternate.push(other.url);
      arts.set(art.id, { ...best, editions, alternate });
    }
    onPage?.([...arts.values()], total ? Math.min(1, read / total) : 1);
    next = nextPage?.startsWith(`${API}/search`) ? nextPage : undefined;
  }
  return [...arts.values()];
}

/** L'image d'une illustration, prête pour l'éditeur. */
export async function readArtImage(
  { url, alternate = [] }: CardArt,
  { fetch: send = fetch, signal }: LookupOptions = {},
): Promise<Blob> {
  for (const candidate of [url, ...alternate.slice(0, 2)]) {
    signal?.throwIfAborted();
    try {
      const response = await send(candidate, signal ? { signal } : {});
      if (response.ok) {
        const image = await response.blob();
        if (
          image.size &&
          image.size <= 40_000_000 &&
          /^image\/(?:jpeg|png|webp|avif)$/i.test(image.type)
        )
          return image;
      }
      if (response.status === 429) break;
    } catch {
      signal?.throwIfAborted();
    }
  }
  throw new Error("Illustration indisponible");
}

/** La fiche publique peut indiquer qu'il n'y a pas d'illustration. Ne jamais en déduire une URL d'image. */
export function mtgPicsPage(set: string, number: string) {
  if (!/^[a-z0-9]{3}$/i.test(set) || !/^\d{1,4}$/.test(number)) return null;
  // Commander 2013 à 2017 suit l'ordre 13c…17c dans le sélecteur MTGPics.
  const code = set.toLowerCase().replace(/^c(1[3-7])$/, "$1c");
  return `https://www.mtgpics.com/card?ref=${code}${number.padStart(3, "0")}`;
}

/** Le fichier d'origine reste intact. Une seule image décodée à la fois. */
export async function bestArt(files: readonly Blob[], signal: AbortSignal) {
  let best: { image: Blob; pixels: number; width: number; height: number } | undefined;
  for (const image of files) {
    signal.throwIfAborted();
    if (image.size > 40_000_000 || !/^image\/(?:jpeg|png|webp|avif)$/i.test(image.type)) continue;
    const bitmap = await createImageBitmap(image).catch(() => null);
    if (!bitmap) continue;
    const { width, height } = bitmap;
    bitmap.close();
    const pixels = width * height;
    if (pixels > 0 && (!best || pixels > best.pixels)) best = { image, pixels, width, height };
  }
  signal.throwIfAborted();
  if (!best) throw new Error("Illustration indisponible");
  return best;
}
