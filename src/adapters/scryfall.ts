import * as v from "valibot";
import { CARD_IMAGE_ORIGIN, type Card, type CardPart } from "../domain/card.ts";
import { MANA_COST_PATTERN } from "../domain/mana.ts";

export type CardRequest = {
  name: string;
  set?: string | undefined;
  number?: string | undefined;
  /** Une ligne de la section Jetons. */
  isToken?: boolean | undefined;
  /** Le jeton exact, quand il est déjà connu : plusieurs portent parfois le même nom. */
  oracleId?: string | undefined;
};
export type CardLookupResult = {
  request: CardRequest;
  card: Card | null;
  /** Vrai quand l'édition demandée n'existe pas et que la carte vient d'une recherche par nom. */
  fallback: boolean;
  /** Vrai quand le tirage trouvé porte le nom demandé comme nom alternatif. */
  flavor: boolean;
};
export type LookupResult = { results: CardLookupResult[] };
/** Le verrou partagé entre onglets, injectable pour les tests. */
export type LockManagerLike = {
  request: {
    (name: string, callback: () => Promise<void> | void): Promise<unknown>;
    (
      name: string,
      options: { steal: true },
      callback: () => Promise<void> | void,
    ): Promise<unknown>;
  };
};
/** Le stockage partagé entre onglets, injectable pour les tests. */
export type StorageLike = {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
};
export type LookupOptions = {
  fetch?: typeof fetch;
  wait?: (ms: number) => Promise<void>;
  signal?: AbortSignal;
  locks?: LockManagerLike | undefined;
  storage?: StorageLike | undefined;
};
/** Ce que la recherche fait en ce moment. `from` et `to` comptent les cartes, à partir de 1. */
export type SearchStep =
  | {
      kind: "lookup" | "french" | "name" | "flavor" | "edition" | "token";
      from: number;
      to: number;
      total: number;
      names: string[];
      page?: { number: number; total: number };
    }
  | { kind: "pause"; seconds: number };
export type FindOptions = LookupOptions & {
  /** Annoncé avant chaque requête. */
  onStep?: (step: SearchStep) => void;
  /** Avancement de 0 à 1. Il ne recule jamais et finit à 1. */
  onProgress?: (progress: number) => void;
};

const API = "https://api.scryfall.com/cards";
const BATCH_SIZE = 75;
/** Nombre de tirages dans une page de recherche de Scryfall. */
const SEARCH_PAGE_SIZE = 175;
/** Groupe de `oracle_id` par recherche française : assez petit pour limiter les requêtes. */
const FRENCH_BATCH_SIZE = 10;
/** Scryfall accepte 2 requêtes par seconde. */
const PAUSE_MS = 550;
const RATE_LIMIT_PAUSE_MS = 30_000;
const MAX_RETRY_AFTER_MS = 300_000;

const ImageUrl = v.pipe(v.string(), v.startsWith(CARD_IMAGE_ORIGIN));
const ImageUris = v.object({ normal: ImageUrl, png: ImageUrl });
const RawCard = v.object({
  id: v.string(),
  name: v.string(),
  set: v.string(),
  collector_number: v.string(),
  lang: v.string(),
  type_line: v.optional(v.string()),
  oracle_id: v.optional(v.string()),
  all_parts: v.optional(v.unknown()),
  oracle_text: v.optional(v.unknown()),
  set_name: v.optional(v.string()),
  layout: v.optional(v.string()),
  full_art: v.optional(v.boolean()),
  finishes: v.optional(v.array(v.string())),
  printed_name: v.optional(v.string()),
  flavor_name: v.optional(v.string()),
  released_at: v.optional(v.string()),
  image_status: v.optional(v.string()),
  digital: v.optional(v.boolean()),
  mana_cost: v.optional(v.string()),
  image_uris: v.optional(ImageUris),
  card_faces: v.optional(
    v.array(
      v.object({
        name: v.string(),
        oracle_text: v.optional(v.unknown()),
        type_line: v.optional(v.string()),
        printed_name: v.optional(v.string()),
        flavor_name: v.optional(v.string()),
        mana_cost: v.optional(v.string()),
        image_uris: v.optional(ImageUris),
      }),
    ),
  ),
});
/** Chaque carte est validée à part : une carte refusée n'empêche pas de lire les autres. */
const CardList = v.object({
  data: v.array(v.unknown()),
  next_page: v.optional(v.string()),
  total_cards: v.optional(v.number()),
});

const unavailable = (cause?: unknown) => new Error("Scryfall indisponible", { cause });
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Une carte à deux noms s'écrit « A // B », « A / B », « A//B » ou « A/B » selon les sites. */
const splitFaces = (name: string) =>
  name
    .split(/\/+/)
    .map((part) => part.trim())
    .filter((part) => part !== "");
/** Scryfall reçoit la première face : il ne connaît pas « A // B » dans un paquet. */
const firstFace = (name: string) => splitFaces(name)[0] ?? "";
/**
 * Quelques cartes ont une barre dans leur vrai nom (« Summon: Choco/Mog »).
 * Une barre sans espaces peut donc être les deux : on demande aussi le nom entier.
 */
const namesToAsk = (name: string) =>
  /[^\s/]\/+[^\s/]/.test(name) ? [name.trim(), firstFace(name)] : [firstFace(name)];

type ValidCard = {
  card: Card;
  oracleId: string | undefined;
  /** Noms acceptables : anglais, `printed_name`, nom alternatif et faces. */
  names: string[];
  /** Noms de la carte entière et de sa première face, sans les autres faces. */
  mainNames: string[];
  /** Noms complets, avec toutes les faces, en anglais et en français. */
  fullNames: string[];
  /** Noms alternatifs : « Air Shoes » est imprimé à la place de « Swiftfoot Boots ». */
  flavorNames: string[];
  imageStatus: string | undefined;
  releasedAt: string | undefined;
  setName: string;
  layout: string;
  fullArt: boolean;
  finishes: string[];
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
/** Le même nom, quelle que soit la façon d'écrire la barre. */
const nameKey = (name: string) => splitFaces(name).map(foldName).join(" // ");
const hasFlavorName = (requested: string, valid: ValidCard): boolean =>
  valid.flavorNames.some((name) => nameKey(name) === nameKey(requested));
/**
 * À quel point la carte répond au nom demandé : 3 nom entier, 2 première face,
 * 1 autre face, 0 autre carte. « A // B » demande les deux noms : « Start // Fire »
 * n'est pas « Start // Finish ».
 */
const matchLevel = (requested: string, valid: ValidCard): number => {
  const wanted = nameKey(requested);
  if (valid.fullNames.some((name) => nameKey(name) === wanted)) return 3;
  // Après le vrai nom entier : une vraie carte passe avant un nom alternatif identique.
  if (hasFlavorName(requested, valid)) return 2;
  const [first, ...others] = splitFaces(requested).map(foldName);
  if (others.length > 0) {
    const known = new Set(valid.names.map(foldName));
    return [first, ...others].every((part) => known.has(part ?? "")) ? 2 : 0;
  }
  if (valid.mainNames.some((name) => foldName(name) === first)) return 2;
  return valid.names.some((name) => foldName(name) === first) ? 1 : 0;
};
/** La première carte qui répond le mieux au nom demandé. */
const bestMatch = (requested: string, cards: ValidCard[], minimum = 1): ValidCard | undefined => {
  let best: ValidCard | undefined;
  let bestLevel = minimum - 1;
  for (const valid of cards) {
    const level = matchLevel(requested, valid);
    if (level > bestLevel) {
      best = valid;
      bestLevel = level;
    }
  }
  return best;
};
/** Recherche du nom exact. Avec une barre : la première face ou le nom entier. */
export const exactName = (name: string): string => {
  const exact = (value: string) => `!"${value.replaceAll('"', "")}"`;
  const first = firstFace(name);
  return first === name.trim() ? exact(first) : `(${exact(first)} or ${exact(name.trim())})`;
};
/** Le meilleur tirage français : haute qualité d'abord, puis le plus récent. */
const isBetterFrench = (candidate: ValidCard, current: ValidCard): boolean => {
  const candidateHigh = candidate.imageStatus === "highres_scan";
  const currentHigh = current.imageStatus === "highres_scan";
  if (candidateHigh !== currentHigh) return candidateHigh;
  return (candidate.releasedAt ?? "") > (current.releasedAt ?? "");
};

/** Le jeton simple avant celui qui a un autre jeton au dos, puis le français, puis le meilleur. */
const isBetterToken = (name: string, candidate: ValidCard, current: ValidCard): boolean => {
  const isSimple = ({ fullNames }: ValidCard) =>
    fullNames.some((fullName) => nameKey(fullName) === nameKey(name));
  if (isSimple(candidate) !== isSimple(current)) return isSimple(candidate);
  if (candidate.card.lang !== current.card.lang) return candidate.card.lang === "fr";
  return isBetterFrench(candidate, current);
};

/** Un coût absent ou mal écrit reste inconnu : on n'en invente pas. */
const toPart = (name: string, cost: string | undefined): CardPart =>
  cost !== undefined && MANA_COST_PATTERN.test(cost) ? { name, manaCost: cost } : { name };

// Les règles et liens suivent les faces en mémoire, sans alourdir les sauvegardes.
export const tokenSources = new WeakMap<Card["faces"], unknown>();
/** Rend `null` si la carte est mal formée, numérique, sans vraie image, ou avec une image d'un autre site. */
export function toCard(raw: unknown): ValidCard | null {
  const parsed = v.safeParse(RawCard, raw);
  if (!parsed.success) return null;
  const {
    id,
    name,
    set,
    collector_number: number,
    lang,
    type_line,
    oracle_id,
    set_name,
    layout,
    full_art,
    finishes,
    printed_name,
    flavor_name,
    released_at,
    image_status,
    digital,
    mana_cost,
    image_uris,
    card_faces,
  } = parsed.output;
  if (digital === true) return null;
  if (image_status === "missing" || image_status === "placeholder") return null;
  // Une seule image pour deux noms (carte scindée, aventure) : deux parties sur la même face.
  const sides = image_uris
    ? [{ name, image_uris, parts: card_faces ?? [{ name, mana_cost }] }]
    : (card_faces ?? []).map((face) => ({ ...face, parts: [face] }));
  const faces = sides.flatMap((side) =>
    side.image_uris
      ? [
          {
            name: side.name,
            previewUrl: side.image_uris.normal,
            originalUrl: side.image_uris.png,
            parts: side.parts.map((part) => toPart(part.name, part.mana_cost)),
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
  const faceFlavors = (card_faces ?? []).flatMap((face) => face.flavor_name ?? []);
  const flavorNames = [
    ...(flavor_name ? [flavor_name] : []),
    ...faceFlavors,
    ...(faceFlavors.length > 1 ? [faceFlavors.join(" // ")] : []),
  ];
  const printedNames = [
    ...new Set([printed_name, ...(card_faces ?? []).map((face) => face.printed_name)]),
  ].filter((each): each is string => each !== undefined && each !== name);
  const names = [...mainNames, ...otherFaces.flatMap(faceNames)];
  const fullNames = [
    ...faceNames({ name, printed_name }),
    (card_faces ?? []).map((face) => face.printed_name ?? face.name).join(" // "),
    // Quelques tirages français portent le nom entier sur chaque face.
    ...names.filter((faceName) => faceName.includes(" // ")),
  ];
  tokenSources.set(faces, {
    name,
    all_parts: parsed.output.all_parts,
    oracle_text: parsed.output.oracle_text,
    card_faces: card_faces?.map(({ oracle_text }) => ({ oracle_text })),
  });
  return faces.length > 0
    ? {
        card: {
          id,
          ...(oracle_id !== undefined ? { oracleId: oracle_id } : {}),
          name,
          set,
          number,
          lang,
          // La première face décide : son type d'abord, sinon celui de la carte.
          ...((card_faces?.[0]?.type_line ?? type_line)
            ? { typeLine: card_faces?.[0]?.type_line ?? type_line }
            : {}),
          ...(printedNames.length > 0 ? { printedNames } : {}),
          lowRes: image_status === "lowres",
          faces,
        },
        oracleId: oracle_id,
        names,
        mainNames,
        fullNames,
        flavorNames,
        imageStatus: image_status,
        releasedAt: released_at,
        setName: set_name ?? "",
        layout: layout ?? "",
        fullArt: full_art ?? false,
        finishes: finishes ?? [],
      }
    : null;
}

const STORAGE_KEY = "phyrexian-foundry:scryfall-next";
const NETWORK_RETRY_MS = [1_000, 3_000];
/** Un tour dure 550 ms au plus. Sans mouvement pendant ce temps, la page qui le tient est endormie. */
const STUCK_MS = 3_000;
/** Firefox montre aux autres onglets l'heure gardée avec un léger retard : le tour attend qu'elle arrive. */
const SETTLE_MS = 100;

/** `Retry-After` en secondes entières. Absent ou illisible, il vaut 30 s. */
const retryAfterMs = (response: Response): number => {
  const raw = response.headers.get("Retry-After");
  if (!raw || !/^\d+$/.test(raw.trim())) return RATE_LIMIT_PAUSE_MS;
  const seconds = Number(raw.trim());
  return seconds >= 1 ? seconds * 1000 : RATE_LIMIT_PAUSE_MS;
};

/** Délai partagé par tous les clients qui utilisent le même `fetch` : une requête toutes les 550 ms pour tout le site. */
const rateGates = new Map<
  typeof fetch,
  { nextAt: number; chain: Promise<void>; isStealing: boolean }
>();

/** Fait les requêtes l'une après l'autre, avec les pauses demandées. Un 404 rend une liste vide. */
export function createClient(options: LookupOptions) {
  const { fetch: send = fetch, wait = pause, signal } = options;
  let locks: LockManagerLike | undefined = options.locks;
  let storage: StorageLike | undefined = options.storage;
  if (locks === undefined || storage === undefined) {
    try {
      locks ??= globalThis.navigator?.locks as LockManagerLike | undefined;
      storage ??= globalThis.localStorage as StorageLike | undefined;
    } catch {
      locks = undefined;
      storage = undefined;
    }
  }
  const shared = Boolean(
    locks &&
      storage &&
      typeof locks.request === "function" &&
      typeof storage.getItem === "function" &&
      typeof storage.setItem === "function",
  );
  const gate = (() => {
    const existing = rateGates.get(send);
    if (existing) return existing;
    const created = { nextAt: 0, chain: Promise.resolve(), isStealing: false };
    rateGates.set(send, created);
    return created;
  })();

  /** Attend `ms` via `wait`, mais s'arrête aussitôt si le signal tombe, en gardant son erreur. */
  const waitAbortable = (ms: number): Promise<void> => {
    signal?.throwIfAborted();
    if (!signal) return wait(ms);
    return new Promise<void>((resolve, reject) => {
      const onAbort = () => reject(signal.reason);
      signal.addEventListener("abort", onAbort, { once: true });
      wait(ms).then(
        () => {
          signal.removeEventListener("abort", onAbort);
          resolve();
        },
        (error) => {
          signal.removeEventListener("abort", onAbort);
          reject(error);
        },
      );
    });
  };

  /** L'heure gardée par le site. Illisible ou refusée : 0. */
  const storedAt = (): number => {
    try {
      return Number(storage?.getItem(STORAGE_KEY)) || 0;
    } catch {
      return 0;
    }
  };

  const acquireShared = (): Promise<void> =>
    new Promise<void>((resolve, reject) => {
      signal?.throwIfAborted();
      let isOver = false;
      let watch: ReturnType<typeof setInterval> | undefined;
      const onAbort = () => finish(() => reject(signal?.reason));
      const finish = (end: () => void) => {
        isOver = true;
        clearInterval(watch);
        signal?.removeEventListener("abort", onAbort);
        end();
      };
      // Arrêt pendant l'attente du verrou : on rejette aussitôt, et le tour, quand il vient, passe.
      signal?.addEventListener("abort", onAbort, { once: true });
      // Tout se passe dans le rappel : le verrou se rend quand il finit,
      // la réponse n'est jamais attendue dedans.
      const turn = async () => {
        if (isOver) return;
        clearInterval(watch);
        // L'heure gardée en mémoire tient la pause de cet onglet si le stockage refuse.
        // Scryfall souffle aussi après sa réponse. Le tour précédent a déjà gardé le verrou un instant.
        const left = Math.max(gate.nextAt, storedAt()) - Date.now();
        if (left > 0) await waitAbortable(Math.max(PAUSE_MS - SETTLE_MS, Math.min(left, PAUSE_MS)));
        gate.nextAt = Date.now() + PAUSE_MS;
        try {
          storage?.setItem(STORAGE_KEY, String(gate.nextAt));
        } catch {
          // Stockage plein ou refusé : la demande part quand même.
        }
        // La demande part tout de suite ; seul le tour suivant attend.
        finish(resolve);
        await pause(SETTLE_MS);
      };
      // Un verrou repris par une autre page rejette aussi : la demande part quand même.
      const pass = () => finish(resolve);
      locks?.request("scryfall", turn).then(pass, pass);

      // Un onglet endormi, ou une page rechargée dans Safari, peut garder le verrou sans fin.
      const mark = () => `${gate.nextAt} ${storedAt()}`;
      let seen = mark();
      let since = Date.now();
      if (isOver) return;
      watch = setInterval(() => {
        const now = mark();
        if (now !== seen) {
          seen = now;
          since = Date.now();
        }
        // Une seule reprise à la fois : les autres demandes de cet onglet suivent leur tour.
        if (Date.now() - since < STUCK_MS || gate.isStealing) return;
        gate.isStealing = true;
        const done = () => {
          gate.isStealing = false;
          pass();
        };
        locks?.request("scryfall", { steal: true }, turn).then(done, done);
      }, 500);
    });

  const acquireLocal = (skipWait: boolean): Promise<void> => {
    const slot = gate.chain.then(async () => {
      signal?.throwIfAborted();
      if (!skipWait) {
        const delay = Math.max(0, gate.nextAt - Date.now());
        if (delay > 0) await waitAbortable(PAUSE_MS);
      }
      gate.nextAt = Date.now() + PAUSE_MS;
    });
    gate.chain = slot.catch(() => undefined);
    return slot;
  };

  const acquire = (afterPause = false): Promise<void> =>
    shared ? acquireShared() : acquireLocal(afterPause);

  return async (
    url: string,
    init: RequestInit = {},
  ): Promise<{ data: unknown[]; nextPage?: string | undefined; total?: number | undefined }> => {
    let networkRetries = 0;
    let retriedRateLimit = false;
    for (;;) {
      await acquire(networkRetries > 0 || retriedRateLimit);
      signal?.throwIfAborted();
      let response: Response;
      try {
        response = await send(url, signal ? { ...init, signal } : init);
      } catch (error) {
        signal?.throwIfAborted();
        if (networkRetries < NETWORK_RETRY_MS.length) {
          await waitAbortable(NETWORK_RETRY_MS[networkRetries] as number);
          networkRetries += 1;
          continue;
        }
        throw unavailable(error);
      }
      if (response.status === 429 && !retriedRateLimit) {
        retriedRateLimit = true;
        const asked = retryAfterMs(response);
        // Trop long pour attendre devant l'écran : on le dit, sans revenir plus tôt que demandé.
        if (asked > MAX_RETRY_AFTER_MS) throw unavailable();
        await waitAbortable(asked);
        continue;
      }
      if (response.status === 404) return { data: [] };
      if (!response.ok) throw unavailable();
      try {
        const parsed = v.parse(CardList, await response.json());
        return { data: parsed.data, nextPage: parsed.next_page, total: parsed.total_cards };
      } catch (error) {
        signal?.throwIfAborted();
        throw unavailable(error);
      }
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
  /** Trouvée par son nom alternatif : ce visuel est celui demandé. */
  flavor: boolean;
};

const requestKey = (request: CardRequest): string =>
  request.set && request.number
    ? // Le nom fait partie de la clé : deux noms pour le même set+numéro
      // ne doivent pas partager le tirage de l'un (P1).
      `set:${request.set.toLowerCase()}:${request.number}:${nameKey(request.name)}`
    : request.set
      ? `set-name:${request.set.toLowerCase()}:${nameKey(request.name)}`
      : `${request.isToken ? "token" : "name"}:${request.oracleId ?? ""}:${nameKey(request.name)}`;

const isRequested = (request: CardRequest): boolean => Boolean(request.set);

export async function findCards(
  requests: CardRequest[],
  options: FindOptions = {},
): Promise<LookupResult> {
  const { signal } = options;
  const request = createClient({
    ...options,
    wait: (ms) => {
      if (ms >= RATE_LIMIT_PAUSE_MS) options.onStep?.({ kind: "pause", seconds: ms / 1000 });
      return (options.wait ?? pause)(ms);
    },
  });
  /** Annonce un groupe de `size` cartes, à partir de la position `start` dans `cards`. */
  const announce = (
    kind: "lookup" | "french" | "name" | "flavor" | "edition" | "token",
    cards: Request[],
    start = 0,
    size = cards.length,
  ) => {
    const names = cards.slice(start, start + size).map((entry) => entry.request.name);
    const step = { kind, from: start + 1, to: start + names.length, total: cards.length, names };
    options.onStep?.(step);
    return step;
  };
  let progress = 0;
  /** Part déjà comptée de l'étape en cours. */
  let counted = 0;
  /**
   * Avance de `part` dans l'étape en cours. `left` : les étapes d'après, estimées au mieux.
   * Chaque avancée prend sa part de ce qui reste : la barre bouge toujours, même quand
   * l'estimation grandit en route.
   */
  const advance = (left: number, part = 1) => {
    const delta = part - counted;
    progress += ((1 - progress) * delta) / (delta + 1 - part + Math.max(left, 0) || 1);
    counted = part === 1 ? 0 : part;
    options.onProgress?.(progress);
  };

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
        flavor: false,
      });
    }
  }
  const named = [...unique.values()].filter((entry) => firstFace(entry.request.name) !== "");
  // Un jeton sans extension se cherche à part : son nom désigne parfois aussi une vraie carte.
  const isTokenName = (entry: Request) => entry.request.isToken === true && !entry.requested;
  const tokens = named.filter(isTokenName);
  const pending = named.filter((entry) => !isTokenName(entry));

  /** Tous les tirages français imprimables qui répondent à la recherche, page après page. */
  const searchFrench = async (
    query: string,
    left: number,
    step: ReturnType<typeof announce>,
  ): Promise<ValidCard[]> => {
    const params = new URLSearchParams({
      unique: "prints",
      include_multilingual: "true",
      q: `(${query}) lang:fr`,
    });
    const found: ValidCard[] = [];
    let read = 0;
    let pageNumber = 1;
    let url: string | undefined = `${API}/search?${params}`;
    while (url) {
      const page: Awaited<ReturnType<typeof request>> = await request(url);
      for (const raw of page.data) {
        const valid = toCard(raw);
        if (valid?.oracleId && valid.card.lang === "fr") found.push(valid);
      }
      url = page.nextPage;
      // Les terrains de base ont plusieurs pages : la barre avance à chacune.
      read += page.data.length;
      if (url && page.total) {
        advance(left, Math.min(read / page.total, 0.99));
        pageNumber += 1;
        const pages = Math.max(pageNumber, Math.ceil(page.total / SEARCH_PAGE_SIZE));
        options.onStep?.({ ...step, page: { number: pageNumber, total: pages } });
      }
    }
    return found;
  };

  const apply = (entry: Request, valid: ValidCard) => {
    entry.flavor = hasFlavorName(entry.request.name, valid);
    entry.card = valid.card;
    entry.oracleId = valid.oracleId;
  };

  /** Prend le visuel qui porte ce nom alternatif : extension demandée, puis français, anglais. */
  const applyFlavor = (entry: Request, candidates: ValidCard[]): boolean => {
    const { name, set, number } = entry.request;
    const named = candidates.filter((candidate) => hasFlavorName(name, candidate));
    const inSet = named.find(
      ({ card }) =>
        card.set.toLowerCase() === set?.toLowerCase() && (!number || card.number === number),
    );
    // Beaucoup de ces cartes existent aussi en japonais.
    const readable = ["fr", "en"].flatMap((lang) => named.filter(({ card }) => card.lang === lang));
    const chosen = inSet ?? readable[0] ?? named[0];
    if (!chosen) return false;
    entry.fallback = entry.requested && !inSet;
    apply(entry, chosen);
    return true;
  };

  // Paquets de 75 : { set, collector_number } si numéro, { name, set } si
  // extension seule, { name } sinon.
  const identifiers = pending.flatMap<Record<string, string>>(
    ({ request: { name, set, number } }) =>
      set && number
        ? [{ set, collector_number: number }]
        : namesToAsk(name).map((asked) => (set ? { name: asked, set } : { name: asked })),
  );
  const batches = (count: number, size: number) => Math.ceil(count / size);
  const requestedCount = pending.filter((entry) => entry.requested).length;
  const laterSteps =
    batches(pending.length - requestedCount, FRENCH_BATCH_SIZE) +
    batches(requestedCount, FRENCH_BATCH_SIZE) +
    tokens.length;
  for (let start = 0; start < identifiers.length; start += BATCH_SIZE) {
    // Un nom à barre est demandé deux fois : la position en cartes reste une bonne approximation.
    announce("lookup", pending, Math.min(start, pending.length - 1), BATCH_SIZE);
    const { data } = await request(`${API}/collection`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifiers: identifiers.slice(start, start + BATCH_SIZE) }),
    });
    const cards = data.map(toCard).filter((valid) => valid !== null);
    // D'abord les éditions demandées : un nom ne doit pas capter le tirage
    // d'une édition demandée, et un nom différent ne l'octroie jamais (C3).
    const taken = new Set<ValidCard>();
    for (const requested of [true, false]) {
      for (const entry of pending) {
        if (entry.card || entry.requested !== requested) continue;
        const { name, set, number } = entry.request;
        const valid = requested
          ? bestMatch(
              name,
              cards.filter(
                ({ card }) =>
                  card.set.toLowerCase() === set?.toLowerCase() &&
                  (number === undefined || card.number === number),
              ),
            )
          : bestMatch(
              name,
              cards.filter((candidate) => !taken.has(candidate)),
              2,
            );
        if (!valid) continue;
        apply(entry, valid);
        if (requested) taken.add(valid);
      }
    }
    for (const valid of cards) {
      for (const entry of pending) {
        if (
          entry.request.number === valid.card.number &&
          entry.request.set?.toLowerCase() === valid.card.set.toLowerCase()
        ) {
          entry.otherName = valid;
        }
      }
    }
    advance(batches(identifiers.length - start - BATCH_SIZE, BATCH_SIZE) + laterSteps);
  }

  // Sans édition écrite : chercher une version française du même tirage logique (oracle_id),
  // par petits groupes. Un tirage demandé n'est jamais remplacé par une autre édition.
  const frenchable = pending.filter(
    (entry) =>
      !entry.requested && !entry.flavor && entry.card !== null && entry.oracleId !== undefined,
  );
  const missingCount = pending.filter((entry) => !entry.card).length;
  const editionSteps = batches(requestedCount, FRENCH_BATCH_SIZE);
  const frenchByOracle = new Map<string, ValidCard>();
  for (let start = 0; start < frenchable.length; start += FRENCH_BATCH_SIZE) {
    const query = frenchable
      .slice(start, start + FRENCH_BATCH_SIZE)
      .map((entry) => `oracle_id:"${entry.oracleId as string}"`)
      .join(" or ");
    const left =
      batches(frenchable.length - start - FRENCH_BATCH_SIZE, FRENCH_BATCH_SIZE) +
      missingCount +
      editionSteps;
    for (const valid of await searchFrench(
      query,
      left,
      announce("french", frenchable, start, FRENCH_BATCH_SIZE),
    )) {
      const oracleId = valid.oracleId as string;
      const current = frenchByOracle.get(oracleId);
      if (!current || isBetterFrench(valid, current)) frenchByOracle.set(oracleId, valid);
    }
    advance(left);
  }
  for (const entry of frenchable) {
    const french = entry.oracleId ? frenchByOracle.get(entry.oracleId) : undefined;
    if (french) entry.card = french.card;
  }

  // Restes : recherche par nom, avec tous les tirages. Une édition demandée absente
  // retombe ici et est marquée comme repli ; une version française du même oracle
  // peut encore remplacer une carte anglaise trouvée par son nom.
  let searched = 0;
  const unknown = pending.filter((entry) => !entry.card);
  for (const entry of pending) {
    if (entry.card) continue;
    if (searched > 0) advance(missingCount - searched + editionSteps);
    announce("name", unknown, searched, 1);
    searched += 1;
    // Tous les tirages non numériques : un seul tirage numérique ne doit pas
    // masquer une carte imprimée (C1).
    const params = new URLSearchParams({
      unique: "prints",
      include_multilingual: "true",
      q: `${exactName(entry.request.name)} lang:any -is:digital`,
    });
    const { data } = await request(`${API}/search?${params}`);
    // Comme en phase collection (C3) : un candidat au nom différent est sauté,
    // jamais affiché (P2).
    const candidates = data.map(toCard).filter((candidate) => candidate !== null);
    // Le nom principal d'abord : « Lightning Bolt » est aussi la deuxième face d'une autre carte.
    const valid = bestMatch(entry.request.name, candidates);
    if (!valid) continue;
    if (valid.oracleId && valid.oracleId === entry.otherName?.oracleId) {
      apply(entry, entry.otherName);
      continue;
    }
    entry.fallback = entry.requested;
    apply(entry, valid);
    // Un nom alternatif désigne un visuel précis : ne pas le remplacer par une autre édition.
    if (hasFlavorName(entry.request.name, valid) && applyFlavor(entry, candidates)) continue;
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

  // Scryfall ne cherche pas le nom alternatif d'une face (« Optimus Prime »). Ces cartes sont
  // une vingtaine : une seule recherche les rend toutes, seulement s'il manque quelque chose.
  const missing = pending.filter((entry) => !entry.card);
  if (missing.length > 0) {
    const params = new URLSearchParams({
      unique: "prints",
      include_multilingual: "true",
      q: "has:flavorname is:dfc -is:digital",
    });
    try {
      announce("flavor", missing);
      const { data } = await request(`${API}/search?${params}`);
      const candidates = data.map(toCard).filter((candidate) => candidate !== null);
      for (const entry of missing) applyFlavor(entry, candidates);
    } catch {
      // Un complément : sa panne ne doit pas faire perdre les cartes déjà trouvées.
      signal?.throwIfAborted();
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
    const left = batches(sameEdition.length - start - FRENCH_BATCH_SIZE, FRENCH_BATCH_SIZE);
    const step = announce("edition", sameEdition, start, FRENCH_BATCH_SIZE);
    const french = await searchFrench(query, left, step);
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
    advance(left);
  }

  for (const [index, entry] of tokens.entries()) {
    announce("token", tokens, index, 1);
    const { name, oracleId } = entry.request;
    const identity = oracleId ? `oracleid:${oracleId}` : exactName(name);
    const params = new URLSearchParams({
      unique: "prints",
      include_multilingual: "true",
      include_extras: "true",
      q: `${identity} is:token (lang:fr or lang:en) -is:digital`,
    });
    const { data } = await request(`${API}/search?${params}`);
    const best = data
      .map(toCard)
      .filter((valid) => valid !== null && matchLevel(name, valid) > 0)
      .reduce<ValidCard | null>(
        (chosen, valid) =>
          valid && (!chosen || isBetterToken(name, valid, chosen)) ? valid : chosen,
        null,
      );
    if (best) apply(entry, best);
    advance(tokens.length - index - 1);
  }

  options.onProgress?.(1);
  return {
    results: requests.map((raw) => {
      const entry = unique.get(requestKey(raw));
      return {
        request: raw,
        card: entry?.card ?? null,
        fallback: entry?.fallback ?? false,
        flavor: entry?.flavor ?? false,
      };
    }),
  };
}
