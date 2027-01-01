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
    unique: "art",
    order: "released",
    include_extras: "true",
  });
  const arts = new Map<string, CardArt>();
  let next: string | undefined = `${API}/search?${query}`;
  let read = 0;
  while (next) {
    const { data, nextPage, total } = await request(next);
    read += data.length;
    for (const art of data.flatMap((raw) => toArt(raw, face)))
      if (!arts.has(art.id)) arts.set(art.id, art);
    onPage?.([...arts.values()], total ? Math.min(1, read / total) : 1);
    next = nextPage?.startsWith(`${API}/search`) ? nextPage : undefined;
  }
  return [...arts.values()];
}

/** L'image d'une illustration, prête pour l'éditeur. */
export async function readArtImage(
  { url }: CardArt,
  { fetch: send = fetch, signal }: LookupOptions = {},
): Promise<Blob> {
  const response = await send(url, signal ? { signal } : {});
  if (!response.ok) throw new Error("Illustration indisponible");
  return response.blob();
}
