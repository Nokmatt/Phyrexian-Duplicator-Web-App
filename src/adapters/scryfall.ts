import * as v from "valibot";
import type { Card } from "../domain/card.ts";

export type LookupResult = { found: Map<string, Card>; missing: string[] };
export type LookupOptions = {
  fetch?: typeof fetch;
  wait?: (ms: number) => Promise<void>;
  signal?: AbortSignal;
};

const API = "https://api.scryfall.com/cards";
const BATCH_SIZE = 75;
/** Scryfall accepte 2 requêtes par seconde. */
const PAUSE_MS = 550;
const RATE_LIMIT_PAUSE_MS = 30_000;

const ImageUrl = v.pipe(v.string(), v.startsWith("https://cards.scryfall.io/"));
const ImageUris = v.object({ normal: ImageUrl, png: ImageUrl });
const RawCard = v.object({
  id: v.string(),
  name: v.string(),
  set: v.string(),
  collector_number: v.string(),
  lang: v.string(),
  image_uris: v.optional(ImageUris),
  card_faces: v.optional(
    v.array(v.object({ name: v.string(), image_uris: v.optional(ImageUris) })),
  ),
});
/** Chaque carte est validée à part : une carte refusée n'empêche pas de lire les autres. */
const CardList = v.object({ data: v.array(v.unknown()) });

const unavailable = (cause?: unknown) => new Error("Scryfall indisponible", { cause });
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Scryfall reçoit seulement la première face d'un nom avec « // ». */
const firstFace = (name: string) => (name.split("//")[0] ?? "").trim();
const keyOf = (name: string) => firstFace(name).toLowerCase();

/** Rend `null` si la carte est mal formée, sans image, ou avec une image d'un autre site. */
function toCard(raw: unknown): Card | null {
  const parsed = v.safeParse(RawCard, raw);
  if (!parsed.success) return null;
  const { id, name, set, collector_number: number, lang, image_uris, card_faces } = parsed.output;
  const sides = image_uris ? [{ name, image_uris }] : (card_faces ?? []);
  const faces = sides.flatMap((side) =>
    side.image_uris
      ? [
          {
            name: side.name,
            previewUrl: side.image_uris.normal,
            originalUrl: side.image_uris.png,
          },
        ]
      : [],
  );
  return faces.length > 0 ? { id, name, set, number, lang, faces } : null;
}

/** Fait les requêtes l'une après l'autre, avec les pauses demandées. Un 404 rend une liste vide. */
function createClient(options: LookupOptions) {
  const { fetch: send = fetch, wait = pause, signal } = options;
  let isFirst = true;

  async function attempt(url: string, init: RequestInit): Promise<Response> {
    signal?.throwIfAborted();
    try {
      return await send(url, signal ? { ...init, signal } : init);
    } catch (error) {
      signal?.throwIfAborted();
      throw unavailable(error);
    }
  }

  return async (url: string, init: RequestInit = {}): Promise<unknown[]> => {
    if (!isFirst) await wait(PAUSE_MS);
    isFirst = false;

    let response = await attempt(url, init);
    if (response.status === 429) {
      await wait(RATE_LIMIT_PAUSE_MS);
      response = await attempt(url, init);
    }
    if (response.status === 404) return [];
    if (!response.ok) throw unavailable();

    try {
      return v.parse(CardList, await response.json()).data;
    } catch (error) {
      signal?.throwIfAborted();
      throw unavailable(error);
    }
  };
}

export async function findCards(
  names: string[],
  options: LookupOptions = {},
): Promise<LookupResult> {
  const request = createClient(options);
  // Un nom à envoyer par clé : « sol ring » et « Sol Ring » font une seule demande.
  const wanted = new Map<string, string>();
  for (const name of names) {
    const key = keyOf(name);
    if (key && !wanted.has(key)) wanted.set(key, firstFace(name));
  }
  const cards = new Map<string, Card>();

  const toSend = [...wanted.values()];
  for (let start = 0; start < toSend.length; start += BATCH_SIZE) {
    const identifiers = toSend.slice(start, start + BATCH_SIZE).map((name) => ({ name }));
    const data = await request(`${API}/collection`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifiers }),
    });
    for (const raw of data) {
      const card = toCard(raw);
      if (card) cards.set(keyOf(card.name), card);
    }
  }

  // Noms français, ou cartes sans image utilisable : recherche dans toutes les langues.
  for (const [key, name] of wanted) {
    if (cards.has(key)) continue;
    const query = encodeURIComponent(`!"${name.replaceAll('"', "")}" lang:any`);
    const [first] = await request(`${API}/search?include_multilingual=true&q=${query}`);
    const card = toCard(first);
    if (card) cards.set(key, card);
  }

  // On part des noms demandés, donc aucun ne peut disparaître.
  const found = new Map<string, Card>();
  const missing: string[] = [];
  for (const name of new Set(names)) {
    const card = cards.get(keyOf(name));
    if (card) found.set(name, card);
    else missing.push(name);
  }
  return { found, missing };
}
