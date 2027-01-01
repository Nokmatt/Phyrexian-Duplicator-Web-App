import * as v from "valibot";
import { CARD_IMAGE_ORIGIN, type Card } from "../domain/card.ts";
import { faceOrigin } from "../domain/faces.ts";
import { imageSource } from "../domain/source.ts";
import { createClient, type LookupOptions } from "./scryfall.ts";

const API = "https://api.scryfall.com/cards";

const Text = v.optional(v.nullable(v.string()));
const Face = v.object({
  name: Text,
  printed_name: Text,
  mana_cost: Text,
  type_line: Text,
  printed_type_line: Text,
  oracle_text: Text,
  printed_text: Text,
  flavor_text: Text,
  power: Text,
  toughness: Text,
  loyalty: Text,
  defense: Text,
  artist: Text,
  image_uris: v.optional(
    v.object({ art_crop: v.pipe(v.string(), v.startsWith(CARD_IMAGE_ORIGIN)) }),
  ),
});
type Face = v.InferOutput<typeof Face>;
const Raw = v.object({
  ...Face.entries,
  lang: v.string(),
  card_faces: v.optional(v.array(Face)),
});

/** Ce qui est imprimé sur une face, pour la redessiner. */
export type CardDetails = {
  name: string;
  cost: string;
  typeText: string;
  rules: string;
  flavor: string;
  stats: string;
  artist: string;
  /** L'illustration seule, sans le cadre. */
  art: Blob | null;
  /** Faux : aucun texte français imprimé n'existe, le texte est anglais. */
  isFrench: boolean;
};

const parseCard = (raw: unknown) => {
  const parsed = v.safeParse(Raw, raw);
  return parsed.success ? parsed.output : null;
};
/** La face demandée, complétée par ce qui n'est écrit que sur la carte entière. */
const faceOf = (raw: v.InferOutput<typeof Raw>, index: number): Face => {
  const face = raw.card_faces?.[index];
  return face
    ? { ...face, image_uris: face.image_uris ?? raw.image_uris, artist: face.artist ?? raw.artist }
    : raw;
};

async function readArt(
  url: string | undefined,
  { fetch: send = fetch, signal }: LookupOptions,
): Promise<Blob | null> {
  if (!url) return null;
  // Sans illustration, la carte se reprend quand même : la personne en choisit une.
  const response = await send(url, signal ? { signal } : {}).catch(() => null);
  return response?.ok ? response.blob() : null;
}

/**
 * Le texte imprimé d'une carte du deck et son illustration. Le français d'abord : un tirage anglais
 * prend le texte d'un tirage français, s'il existe. Rien n'est traduit ni inventé.
 */
export async function readCardDetails(
  card: Card,
  index: number,
  options: LookupOptions = {},
): Promise<CardDetails | null> {
  const request = createClient(options);
  const { id } = faceOrigin(card, index);
  const name = card.name.split(" // ")[0] ?? card.name;
  const identifier =
    imageSource(card, index) === "scryfall"
      ? { id }
      : card.oracleId
        ? { oracle_id: card.oracleId }
        : { name };
  const { data } = await request(`${API}/collection`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identifiers: [identifier] }),
  });
  const shown = parseCard(data[0]);
  if (!shown) return null;
  let french = shown.lang === "fr" && faceOf(shown, index).printed_text ? shown : null;
  if (!french && card.oracleId) {
    const query = new URLSearchParams({
      q: `oracleid:${card.oracleId} lang:fr`,
      unique: "prints",
      order: "released",
    });
    const found = await request(`${API}/search?${query}`);
    french =
      found.data.map(parseCard).find((raw) => raw && faceOf(raw, index).printed_name) ?? null;
  }
  const face = faceOf(shown, index);
  const printed = french && faceOf(french, index);
  const { power, toughness, loyalty, defense } = face;
  return {
    name: printed?.printed_name ?? face.name ?? name,
    cost: face.mana_cost ?? "",
    typeText: printed?.printed_type_line ?? face.type_line ?? "",
    rules: printed?.printed_text ?? (printed && !face.oracle_text ? "" : (face.oracle_text ?? "")),
    flavor: (printed ?? face).flavor_text ?? "",
    stats: power && toughness ? `${power}/${toughness}` : (loyalty ?? defense ?? ""),
    artist: face.artist ?? "",
    art: await readArt(face.image_uris?.art_crop, options),
    isFrench: Boolean(printed),
  };
}
