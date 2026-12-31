import * as v from "valibot";
import { aidePath, isAideRemote } from "../domain/aide-path.ts";
import { type Card, GATHERER_IMAGE_ORIGIN } from "../domain/card.ts";
import type { Printing } from "../domain/printing.ts";

/** Un serveur gratuit s'endort sans visite : son réveil prend environ une minute. */
const AIDE_TIMEOUT_MS = isAideRemote ? 90_000 : 2000;
const FILE_PATTERN = /^medium\/[0-9a-fA-F]{64}\.png$/;

export class GathererError extends Error {
  reason: "unknown" | "down";
  constructor(reason: "unknown" | "down", cause?: unknown) {
    super(reason === "unknown" ? "Carte absente de Gatherer" : "Aide locale indisponible", {
      cause,
    });
    this.name = "GathererError";
    this.reason = reason;
  }
}

export type GathererOptions = {
  fetch?: typeof fetch;
  signal?: AbortSignal;
  onPage?: (
    printings: Printing[],
    info: { lang: "fr" | "en"; page: number; pages: number },
  ) => void;
};

const Etat = v.strictObject({ version: v.literal(1) });

/** Une requête par fonction `fetch` : une seule fois par visite pour le `fetch` par défaut. */
const aideCache = new Map<typeof fetch, Promise<boolean>>();

export function hasAide(options: { fetch?: typeof fetch } = {}): Promise<boolean> {
  const send = options.fetch ?? fetch;
  const cached = aideCache.get(send);
  if (cached) return cached;
  const promise = (async (): Promise<boolean> => {
    try {
      const response = await send(aidePath("etat"), {
        signal: AbortSignal.timeout(AIDE_TIMEOUT_MS),
      });
      if (!response.ok) return false;
      v.parse(Etat, await response.json());
      return true;
    } catch {
      return false;
    }
  })();
  aideCache.set(send, promise);
  return promise;
}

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

/** Première face du nom anglais, sans accents ni apostrophes, en tirets. */
export function gathererSlug(name: string): string {
  const first = name.split(/\/+/)[0]?.trim() ?? "";
  return foldName(first)
    .replaceAll("'", "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const GathererFace = v.object({
  name: v.pipe(v.string(), v.minLength(1)),
  file: v.pipe(v.string(), v.regex(FILE_PATTERN)),
});
const GathererPrinting = v.object({
  id: v.pipe(v.string(), v.minLength(1)),
  name: v.pipe(v.string(), v.minLength(1)),
  oracleName: v.pipe(v.string(), v.minLength(1)),
  set: v.pipe(v.string(), v.minLength(1)),
  setName: v.string(),
  number: v.pipe(v.string(), v.minLength(1)),
  lang: v.picklist(["fr", "en"]),
  releasedAt: v.string(),
  faces: v.pipe(v.array(GathererFace), v.minLength(1)),
});
const PageBody = v.object({
  page: v.number(),
  pages: v.number(),
  editions: v.array(v.unknown()),
});

type ValidEdition = v.InferOutput<typeof GathererPrinting>;

function toPrinting(source: Card, edition: ValidEdition): Printing | null {
  // Une carte que Scryfall ne connaît pas n'a pas encore de face : celles de Gatherer servent.
  const known = source.faces.length > 0 ? source.faces : edition.faces;
  if (edition.faces.length !== known.length) return null;
  const accepted = new Set([foldName(source.name), foldName(source.name.split(/\/+/)[0] ?? "")]);
  if (!accepted.has(foldName(edition.oracleName))) return null;
  const faces = known.map((face, index) => {
    const editionFace = edition.faces[index];
    if (editionFace === undefined) return null;
    const url = `${GATHERER_IMAGE_ORIGIN}${editionFace.file}`;
    return {
      name: face.name,
      previewUrl: url,
      originalUrl: url,
      parts: "parts" in face ? face.parts : undefined,
    };
  });
  if (faces.includes(null)) return null;
  return {
    card: {
      id: `gatherer:${edition.id}`,
      ...(source.oracleId !== undefined ? { oracleId: source.oracleId } : {}),
      name: source.name,
      set: edition.set.toLowerCase(),
      number: edition.number,
      lang: edition.lang,
      faces: faces as NonNullable<(typeof faces)[number]>[],
    },
    source: "gatherer",
    setName: edition.setName,
    releasedAt: edition.releasedAt,
    fullArt: false,
    foil: false,
    highRes: undefined,
  };
}

export async function listGathererPrintings(
  card: Card,
  options: GathererOptions = {},
): Promise<Printing[]> {
  const { fetch: send = fetch, signal, onPage } = options;
  const slug = gathererSlug(card.name);
  const found: Printing[] = [];
  const seen = new Set<string>();
  let unknown = true;

  for (const lang of ["fr", "en"] as const) {
    let page = 1;
    let pages = 1;
    let langMissing = false;
    while (page <= pages) {
      signal?.throwIfAborted();
      const url = `${aidePath("gatherer/editions")}?${new URLSearchParams({
        slug,
        lang,
        page: String(page),
        nom: card.name.split(/\/+/)[0]?.trim() ?? card.name,
      })}`;
      let response: Response;
      try {
        response = await send(url, signal ? { signal } : {});
      } catch (error) {
        signal?.throwIfAborted();
        throw new GathererError("down", error);
      }
      if (response.status === 404) {
        langMissing = true;
        break;
      }
      if (!response.ok) throw new GathererError("down");
      let parsed: v.InferOutput<typeof PageBody>;
      try {
        parsed = v.parse(PageBody, await response.json());
      } catch (error) {
        signal?.throwIfAborted();
        throw new GathererError("down", error);
      }
      if (
        !Number.isInteger(parsed.page) ||
        parsed.page !== page ||
        !Number.isInteger(parsed.pages) ||
        parsed.pages < 1
      ) {
        throw new GathererError("down");
      }
      pages = parsed.pages;
      for (const raw of parsed.editions) {
        const edition = v.safeParse(GathererPrinting, raw);
        if (!edition.success) continue;
        const printing = toPrinting(card, edition.output);
        if (printing && !seen.has(printing.card.id)) {
          seen.add(printing.card.id);
          found.push(printing);
        }
      }
      onPage?.([...found], { lang, page, pages });
      page += 1;
    }
    if (!langMissing) unknown = false;
  }
  if (unknown) throw new GathererError("unknown");
  return found;
}
