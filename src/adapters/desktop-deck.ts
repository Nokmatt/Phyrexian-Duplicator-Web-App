import * as v from "valibot";
import {
  type Card,
  GATHERER_IMAGE_ORIGIN,
  isCardImage,
  WIZARDS_IMAGE_ORIGIN,
} from "../domain/card.ts";
import { chooseCopyCard } from "../domain/copies.ts";
import { DECK_TITLES, writeLine } from "../domain/deck-link.ts";
import { type DeckSection, parseDecklist } from "../domain/decklist.ts";
import { isDoubleFaced, mixFaces } from "../domain/faces.ts";
import {
  defaultPrintChoices,
  EXPORT_VERSION,
  PROJECT_VERSION,
  type SavedEntry,
  type StoredDeckSnapshot,
  uniqueDeckName,
} from "../domain/project.ts";
import { MAX_QUANTITY } from "../domain/quantity.ts";
import { toCard } from "./scryfall.ts";

/**
 * Un deck enregistré par l'application de bureau. Il contient déjà toutes les éditions de chaque
 * carte : rien n'est demandé au réseau, et les visuels choisis reviennent tels quels.
 */
const START = /^\s*\{\s*"version"\s*:\s*1\s*,\s*"source"\s*:/;

export async function isDesktopDeck(file: Blob): Promise<boolean> {
  return START.test(await file.slice(0, 200).text());
}

const Item = v.object({
  kind: v.optional(v.string()),
  name: v.pipe(v.string(), v.minLength(1), v.maxLength(300)),
  quantity: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(MAX_QUANTITY)),
  board: v.optional(v.nullable(v.string())),
  candidates: v.array(v.unknown()),
  selected: v.optional(v.unknown()),
  face_mode: v.optional(v.string()),
  copy_printing_ids: v.optional(v.array(v.unknown())),
});
type Item = v.InferOutput<typeof Item>;
const Session = v.object({
  version: v.literal(1),
  source: v.string(),
  url: v.optional(v.string(), ""),
  custom_back: v.optional(v.nullable(v.string())),
  deck: v.nullish(v.object({ cards: v.array(Item), tokens: v.array(Item) })),
});

const Identified = v.object({ id: v.string() });
const Mixed = v.object({ mixed_face_source_ids: v.tuple([v.string(), v.string()]) });
const Side = v.object({ image_uris: v.object({ png: v.pipe(v.string(), v.check(isCardImage)) }) });
/** Une édition de Gatherer ou de Wizards : l'application a déjà rangé ses champs comme Scryfall. */
const Other = v.object({
  id: v.string(),
  set: v.string(),
  collector_number: v.string(),
  lang: v.string(),
  oracleTypeLine: v.optional(v.string()),
  image_uris: v.optional(v.unknown()),
  card_faces: v.optional(v.nullable(v.array(v.unknown()))),
});

const idOf = (raw: unknown) => {
  const parsed = v.safeParse(Identified, raw);
  return parsed.success ? parsed.output.id : undefined;
};

/** Le site écarte les tirages numériques ; celui que la personne a choisi dans l'application reste. */
const officialCard = (raw: unknown): Card | null =>
  typeof raw === "object" && raw !== null
    ? (toCard({ ...raw, digital: false })?.card ?? null)
    : null;
/** L'application remplace l'adresse d'une image de la personne par ce repère. */
const isOwnImage = (raw: unknown) => JSON.stringify(raw ?? null).includes('"custom-asset:');

/** `known` : la même carte chez Scryfall, pour ses noms de faces, ses coûts et son identifiant. */
function otherCard(raw: unknown, name: string, known: Card | undefined): Card | null {
  const parsed = v.safeParse(Other, raw);
  if (!parsed.success) return null;
  const { id, set, collector_number: number, lang, oracleTypeLine, card_faces } = parsed.output;
  const sides = v.safeParse(
    v.pipe(v.array(Side), v.minLength(1), v.maxLength(2)),
    parsed.output.image_uris && !(card_faces && card_faces.length > 1) ? [raw] : card_faces,
  );
  if (!sides.success) return null;
  const urls = sides.output.map(({ image_uris }) => image_uris.png);
  const [first = ""] = urls;
  const isGatherer = first.startsWith(GATHERER_IMAGE_ORIGIN);
  if (!isGatherer && !first.startsWith(WIZARDS_IMAGE_ORIGIN)) return null;
  const faces = known?.faces.length === urls.length ? known.faces : undefined;
  const typeLine = known?.typeLine ?? oracleTypeLine;
  return {
    // Les mêmes identifiants que dans la galerie : le visuel choisi y est coché.
    id: isGatherer ? `gatherer:${id}` : `wizards:${first.slice(WIZARDS_IMAGE_ORIGIN.length)}`,
    ...(known?.oracleId ? { oracleId: known.oracleId } : {}),
    name: known?.name ?? name,
    set: set.toLowerCase(),
    number,
    lang,
    ...(typeLine ? { typeLine } : {}),
    faces: urls.map((url, index) => ({
      name: faces?.[index]?.name ?? name,
      previewUrl: url,
      originalUrl: url,
      ...(faces?.[index]?.parts ? { parts: faces[index].parts } : {}),
    })),
  };
}

/**
 * Le visuel de chaque exemplaire. `isLost` : une image de la personne n'est pas dans ce fichier.
 * `isReplaced` : l'édition choisie ne se lit pas, une autre la remplace.
 */
function readCopies({
  name,
  quantity,
  candidates,
  selected,
  copy_printing_ids: copies = [],
}: Item) {
  const raws = new Map<string, unknown>();
  for (const raw of [...candidates, selected]) {
    const id = idOf(raw);
    if (id) raws.set(id, raw);
  }
  let known: Card | undefined;
  for (const raw of candidates) {
    known = officialCard(raw) ?? undefined;
    if (known) break;
  }
  const read = (id: string | undefined): Card | null => {
    const raw = id && raws.get(id);
    if (!raw) return null;
    const mixed = v.safeParse(Mixed, raw);
    if (!mixed.success) return officialCard(raw) ?? otherCard(raw, name, known);
    const [front, back] = mixed.output.mixed_face_source_ids.map((source) => {
      const side = raws.get(source);
      return officialCard(side) ?? otherCard(side, name, known);
    });
    return front && back && isDoubleFaced(front) && isDoubleFaced(back)
      ? mixFaces(front, back)
      : null;
  };
  const wanted = idOf(selected);
  let isLost = false;
  let isReplaced = false;
  const readOr = (id: string | undefined, otherwise: () => Card | null) => {
    const card = read(id);
    if (!card && id) {
      if (isOwnImage(raws.get(id))) isLost = true;
      else isReplaced = true;
    }
    return card ?? otherwise();
  };
  const official = () => {
    for (const id of raws.keys()) {
      const card = read(id);
      if (card) return card;
    }
    return null;
  };
  const card = readOr(wanted, official);
  const choices = copies
    .slice(0, quantity)
    .map((id) =>
      typeof id === "string" && id !== "" && id !== wanted ? readOr(id, () => card) : card,
    );
  return { card, choices, isLost, isReplaced };
}

const SECTIONS: Record<string, DeckSection> = {
  commander: "commander",
  commanders: "commander",
  companion: "companion",
  companions: "companion",
  sideboard: "sideboard",
  maybeboard: "maybeboard",
  token: "tokens",
  tokens: "tokens",
};

const FACES: Record<string, 0 | 1> = { face1: 0, face2: 1 };

export type DesktopDeck =
  | {
      kind: "ok";
      /** Le même deck, au format des exports de Vault. */
      text: string;
      /** Cartes dont l'image venait du PC de la personne. */
      lost: number;
      hasOwnBack: boolean;
    }
  | { kind: "invalid" };

export function readDesktopDeck(text: string, fileName: string, savedAt: string): DesktopDeck {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { kind: "invalid" };
  }
  const parsed = v.safeParse(Session, raw);
  if (!parsed.success) return { kind: "invalid" };
  const { deck, source, url, custom_back } = parsed.output;
  const write = (snapshot: Omit<StoredDeckSnapshot, "version" | "savedAt">, lost: number) => ({
    kind: "ok" as const,
    text: JSON.stringify({
      version: EXPORT_VERSION,
      name: uniqueDeckName(fileName.replace(/\.json$/i, "").slice(0, 80) || "Deck", new Set()),
      savedAt,
      snapshot: { version: PROJECT_VERSION, savedAt, ...snapshot },
    }),
    lost,
    hasOwnBack: Boolean(custom_back),
  });
  if (!deck) {
    // Une liste saisie, jamais préparée : Duplicator la préparera.
    const list = source.trim() || url.trim();
    return list
      ? write({ text: list, status: "idle", entries: [], problems: [] }, 0)
      : { kind: "invalid" };
  }

  const cards = [...deck.cards, ...deck.tokens].map((item) => {
    const visuals = readCopies(item);
    const section: DeckSection =
      item.kind === "token" ? "tokens" : (SECTIONS[item.board?.toLowerCase() ?? ""] ?? "main");
    const written = writeLine({
      quantity: item.quantity,
      name: item.name.replace(/\s+/g, " ").trim(),
      section,
      set: visuals.card?.set,
      number: visuals.card?.number,
    });
    return { item, visuals, section, written };
  });
  const groups = DECK_TITLES.map(([section, title]) => ({
    title,
    cards: cards.filter((card) => card.section === section),
  })).filter((group) => group.cards.length > 0);
  const ordered = groups.flatMap((group) => group.cards);
  const list = groups
    .map((group) => [group.title, ...group.cards.map(({ written }) => written)].join("\n"))
    .join("\n\n");
  const { entries: lines } = parseDecklist(list);
  // Chaque carte doit retrouver sa ligne : sinon les visuels iraient à une autre.
  if (lines.length === 0 || lines.length !== cards.length) return { kind: "invalid" };
  const entries = lines.map((line, index): SavedEntry => {
    const { item, visuals } = ordered[index] as (typeof cards)[number];
    const { card, choices, isReplaced } = visuals;
    const onlyFace = card && isDoubleFaced(card) ? FACES[item.face_mode ?? ""] : undefined;
    return choices.reduce<SavedEntry>(
      (entry, choice, copy) => (choice ? chooseCopyCard(entry, copy, choice) : entry),
      {
        line,
        card,
        fallback: isReplaced && card !== null,
        ...(onlyFace === undefined ? {} : { onlyFace }),
      },
    );
  });
  // L'application imprime tout ce qu'elle a préparé, réserve comprise.
  const has = (section: DeckSection) => lines.some((line) => line.section === section);
  const printChoices = {
    ...defaultPrintChoices(lines),
    sideboard: has("sideboard"),
    maybeboard: has("maybeboard"),
  };
  return write(
    { text: list, status: "ready", entries, problems: [], printChoices },
    cards.filter(({ visuals }) => visuals.isLost).length,
  );
}
