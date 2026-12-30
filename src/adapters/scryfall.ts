import * as v from "valibot";
import type { Card } from "../domain/card.ts";

export type CardRequest = { name: string; set?: string | undefined; number?: string | undefined };
export type CardLookupResult = {
  request: CardRequest;
  card: Card | null;
  /** Vrai quand l'édition demandée n'existe pas et que la carte vient d'une recherche par nom. */
  fallback: boolean;
};
export type LookupResult = { results: CardLookupResult[] };
export type LookupOptions = {
  fetch?: typeof fetch;
  wait?: (ms: number) => Promise<void>;
  signal?: AbortSignal;
};

const API = "https://api.scryfall.com/cards";
const BATCH_SIZE = 75;
/** Groupe de `oracle_id` par recherche française : assez petit pour limiter les requêtes. */
const FRENCH_BATCH_SIZE = 10;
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
  oracle_id: v.optional(v.string()),
  printed_name: v.optional(v.string()),
  released_at: v.optional(v.string()),
  image_status: v.optional(v.string()),
  digital: v.optional(v.boolean()),
  image_uris: v.optional(ImageUris),
  card_faces: v.optional(
    v.array(
      v.object({
        name: v.string(),
        printed_name: v.optional(v.string()),
        image_uris: v.optional(ImageUris),
      }),
    ),
  ),
});
/** Chaque carte est validée à part : une carte refusée n'empêche pas de lire les autres. */
const CardList = v.object({
  data: v.array(v.unknown()),
  next_page: v.optional(v.string()),
});

const unavailable = (cause?: unknown) => new Error("Scryfall indisponible", { cause });
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Scryfall reçoit seulement la première face d'un nom avec « // ». */
const firstFace = (name: string) => (name.split("//")[0] ?? "").trim();
const keyOf = (name: string) => firstFace(name).toLowerCase();

type ValidCard = {
  card: Card;
  oracleId: string | undefined;
  /** Noms acceptables : anglais, `printed_name` et faces. */
  names: string[];
  /** Noms de la carte entière et de sa première face, sans les autres faces. */
  mainNames: string[];
  imageStatus: string | undefined;
  releasedAt: string | undefined;
};

/** Compare sans casse ni accents ; œ, æ et l'apostrophe courbe valent oe, ae et '. */
const foldName = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replaceAll("œ", "oe")
    .replaceAll("æ", "ae")
    .replaceAll("’", "'")
    .trim();
const namesMatch = (requested: string, names: string[]): boolean => {
  const wanted = new Set([foldName(requested), foldName(firstFace(requested))]);
  return names.some((name) => wanted.has(foldName(name)));
};
/** Le meilleur tirage français : haute qualité d'abord, puis le plus récent. */
const isBetterFrench = (candidate: ValidCard, current: ValidCard): boolean => {
  const candidateHigh = candidate.imageStatus === "highres_scan";
  const currentHigh = current.imageStatus === "highres_scan";
  if (candidateHigh !== currentHigh) return candidateHigh;
  return (candidate.releasedAt ?? "") > (current.releasedAt ?? "");
};

/** Rend `null` si la carte est mal formée, numérique, sans vraie image, ou avec une image d'un autre site. */
function toCard(raw: unknown): ValidCard | null {
  const parsed = v.safeParse(RawCard, raw);
  if (!parsed.success) return null;
  const {
    id,
    name,
    set,
    collector_number: number,
    lang,
    oracle_id,
    printed_name,
    released_at,
    image_status,
    digital,
    image_uris,
    card_faces,
  } = parsed.output;
  if (digital === true) return null;
  if (image_status === "missing" || image_status === "placeholder") return null;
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
  // Le nom français d'une carte à plusieurs faces est sur chaque face.
  const faceNames = (face: { name: string; printed_name?: string | undefined }) =>
    face.printed_name ? [face.name, face.printed_name] : [face.name];
  const [firstSide, ...otherFaces] = card_faces ?? [];
  const mainNames = [
    ...faceNames({ name, printed_name }),
    ...(firstSide ? faceNames(firstSide) : []),
  ];
  return faces.length > 0
    ? {
        card: { id, name, set, number, lang, faces },
        oracleId: oracle_id,
        names: [...mainNames, ...otherFaces.flatMap(faceNames)],
        mainNames,
        imageStatus: image_status,
        releasedAt: released_at,
      }
    : null;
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

  return async (
    url: string,
    init: RequestInit = {},
  ): Promise<{ data: unknown[]; nextPage?: string | undefined }> => {
    if (!isFirst) await wait(PAUSE_MS);
    isFirst = false;

    let response = await attempt(url, init);
    if (response.status === 429) {
      await wait(RATE_LIMIT_PAUSE_MS);
      response = await attempt(url, init);
    }
    if (response.status === 404) return { data: [] };
    if (!response.ok) throw unavailable();

    try {
      const parsed = v.parse(CardList, await response.json());
      return { data: parsed.data, nextPage: parsed.next_page };
    } catch (error) {
      signal?.throwIfAborted();
      throw unavailable(error);
    }
  };
}

type Request = {
  key: string;
  request: CardRequest;
  /** Édition demandée : extension écrite, avec ou sans numéro. */
  requested: boolean;
  card: Card | null;
  oracleId: string | undefined;
  /** Tirage au bon numéro mais au nom différent : peut-être le même, écrit en français. */
  otherName: ValidCard | undefined;
  fallback: boolean;
};

const requestKey = (request: CardRequest): string =>
  request.set && request.number
    ? // Le nom fait partie de la clé : deux noms pour le même set+numéro
      // ne doivent pas partager le tirage de l'un (P1).
      `set:${request.set.toLowerCase()}:${request.number}:${foldName(firstFace(request.name))}`
    : request.set
      ? `set-name:${request.set.toLowerCase()}:${keyOf(request.name)}`
      : `name:${keyOf(request.name)}`;

const isRequested = (request: CardRequest): boolean => Boolean(request.set);

export async function findCards(
  requests: CardRequest[],
  options: LookupOptions = {},
): Promise<LookupResult> {
  const request = createClient(options);

  // Une demande par clé : les doublons partagent le même tirage, dans l'ordre d'entrée.
  const unique = new Map<string, Request>();
  for (const raw of requests) {
    const key = requestKey(raw);
    if (!unique.has(key)) {
      unique.set(key, {
        key,
        request: { ...raw },
        requested: isRequested(raw),
        card: null,
        oracleId: undefined,
        otherName: undefined,
        fallback: false,
      });
    }
  }
  const pending = [...unique.values()].filter((entry) => keyOf(entry.request.name) !== "");

  /** Tous les tirages français imprimables qui répondent à la recherche, page après page. */
  const searchFrench = async (query: string): Promise<ValidCard[]> => {
    const params = new URLSearchParams({
      unique: "prints",
      include_multilingual: "true",
      q: `(${query}) lang:fr`,
    });
    const found: ValidCard[] = [];
    let url: string | undefined = `${API}/search?${params}`;
    while (url) {
      const page: Awaited<ReturnType<typeof request>> = await request(url);
      for (const raw of page.data) {
        const valid = toCard(raw);
        if (valid?.oracleId && valid.card.lang === "fr") found.push(valid);
      }
      url = page.nextPage;
    }
    return found;
  };

  const apply = (entry: Request, valid: ValidCard) => {
    entry.card = valid.card;
    entry.oracleId = valid.oracleId;
  };

  // Paquets de 75 : { set, collector_number } si numéro, { name, set } si
  // extension seule, { name } sinon.
  const identifiers = pending.map((entry) =>
    entry.request.set && entry.request.number
      ? { set: entry.request.set, collector_number: entry.request.number }
      : entry.request.set
        ? { name: firstFace(entry.request.name), set: entry.request.set }
        : { name: firstFace(entry.request.name) },
  );
  for (let start = 0; start < identifiers.length; start += BATCH_SIZE) {
    const { data } = await request(`${API}/collection`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifiers: identifiers.slice(start, start + BATCH_SIZE) }),
    });
    // D'abord les éditions demandées : un nom ne doit pas capter le tirage
    // d'une édition demandée, et un nom différent ne l'octroie jamais (C3).
    for (const requested of [true, false]) {
      for (const raw of data) {
        const valid = toCard(raw);
        if (!valid) continue;
        const entry = pending.find(
          (candidate) =>
            candidate.card === null &&
            candidate.requested === requested &&
            (requested
              ? candidate.request.set?.toLowerCase() === valid.card.set.toLowerCase() &&
                (candidate.request.number === undefined ||
                  candidate.request.number === valid.card.number) &&
                namesMatch(candidate.request.name, valid.names)
              : keyOf(candidate.request.name) === keyOf(valid.card.name)),
        );
        if (entry) apply(entry, valid);
      }
    }
    for (const valid of data.map(toCard)) {
      for (const entry of pending) {
        if (
          valid &&
          entry.request.number === valid.card.number &&
          entry.request.set?.toLowerCase() === valid.card.set.toLowerCase()
        ) {
          entry.otherName = valid;
        }
      }
    }
  }

  // Sans édition écrite : chercher une version française du même tirage logique (oracle_id),
  // par petits groupes. Un tirage demandé n'est jamais remplacé par une autre édition.
  const frenchable = pending.filter(
    (entry) => !entry.requested && entry.card !== null && entry.oracleId !== undefined,
  );
  const frenchByOracle = new Map<string, ValidCard>();
  for (let start = 0; start < frenchable.length; start += FRENCH_BATCH_SIZE) {
    const query = frenchable
      .slice(start, start + FRENCH_BATCH_SIZE)
      .map((entry) => `oracle_id:"${entry.oracleId as string}"`)
      .join(" or ");
    for (const valid of await searchFrench(query)) {
      const oracleId = valid.oracleId as string;
      const current = frenchByOracle.get(oracleId);
      if (!current || isBetterFrench(valid, current)) frenchByOracle.set(oracleId, valid);
    }
  }
  for (const entry of frenchable) {
    const french = entry.oracleId ? frenchByOracle.get(entry.oracleId) : undefined;
    if (french) entry.card = french.card;
  }

  // Restes : recherche par nom, avec tous les tirages. Une édition demandée absente
  // retombe ici et est marquée comme repli ; une version française du même oracle
  // peut encore remplacer une carte anglaise trouvée par son nom.
  for (const entry of pending) {
    if (entry.card) continue;
    // Tous les tirages non numériques : un seul tirage numérique ne doit pas
    // masquer une carte imprimée (C1).
    const params = new URLSearchParams({
      unique: "prints",
      include_multilingual: "true",
      q: `!"${firstFace(entry.request.name).replaceAll('"', "")}" lang:any -is:digital`,
    });
    const { data } = await request(`${API}/search?${params}`);
    // Comme en phase collection (C3) : un candidat au nom différent est sauté,
    // jamais affiché (P2).
    const candidates = data.map(toCard).filter((candidate) => candidate !== null);
    // Le nom principal d'abord : « Lightning Bolt » est aussi la deuxième face d'une autre carte.
    const valid =
      candidates.find((candidate) => namesMatch(entry.request.name, candidate.mainNames)) ??
      candidates.find((candidate) => namesMatch(entry.request.name, candidate.names));
    if (!valid) continue;
    if (valid.oracleId && valid.oracleId === entry.otherName?.oracleId) {
      apply(entry, entry.otherName);
      continue;
    }
    entry.fallback = entry.requested;
    apply(entry, valid);
    const found = valid.card;
    if (entry.oracleId && found && found.lang !== "fr") {
      const { data: frenchData } = await request(
        `${API}/search?unique=prints&include_multilingual=true&q=${encodeURIComponent(`oracle_id:"${entry.oracleId}" lang:fr`)}`,
      );
      let french: ValidCard | undefined;
      for (const candidate of frenchData.map(toCard)) {
        if (
          candidate != null &&
          candidate.oracleId === entry.oracleId &&
          candidate.card.lang === "fr" &&
          (!french || isBetterFrench(candidate, french))
        ) {
          french = candidate;
        }
      }
      if (french) entry.card = french.card;
    }
  }

  // Édition demandée et trouvée en anglais : prendre le même tirage en français s'il existe.
  const sameEdition = pending.filter(
    (entry) =>
      entry.requested &&
      !entry.fallback &&
      entry.oracleId !== undefined &&
      entry.card !== null &&
      entry.card.lang !== "fr",
  );
  for (let start = 0; start < sameEdition.length; start += FRENCH_BATCH_SIZE) {
    const group = sameEdition.slice(start, start + FRENCH_BATCH_SIZE);
    const query = group
      .map((entry) => `(oracle_id:"${entry.oracleId as string}" set:${entry.card?.set})`)
      .join(" or ");
    const french = await searchFrench(query);
    for (const entry of group) {
      const same = french.filter(
        (valid) =>
          valid.oracleId === entry.oracleId &&
          valid.card.set === entry.card?.set &&
          (!entry.request.number || valid.card.number === entry.card?.number),
      );
      const [first, ...others] = same;
      if (!first) continue;
      entry.card = others.reduce(
        (best, valid) => (isBetterFrench(valid, best) ? valid : best),
        first,
      ).card;
    }
  }

  return {
    results: requests.map((raw) => {
      const entry = unique.get(requestKey(raw));
      return {
        request: raw,
        card: entry?.card ?? null,
        fallback: entry?.fallback ?? false,
      };
    }),
  };
}
