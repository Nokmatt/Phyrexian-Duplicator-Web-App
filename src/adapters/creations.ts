import { openDB } from "idb";
import * as v from "valibot";
import { EFFECTS } from "../domain/art-effects.ts";
import {
  CREATION_ID,
  type Creation,
  creationUrl,
  isWritableName,
  MAX_CREATION_NAME,
} from "../domain/creation.ts";
import { FONT_NAME, HEX, LAYER_LIMITS, LAYER_SHAPES, MAX_LAYERS } from "../domain/layers.ts";
import { isPart, MAX_COPIES, PART_LIMITS, PARTS, type PartId } from "../domain/parts.ts";
import type { ImageSize } from "../domain/resolution.ts";
import {
  ART_LIMITS,
  artResolution,
  EMPTY_SCENE,
  ERAS,
  RARITIES,
  SCENE_COLORS,
  SCENE_LAYOUTS,
  SCENE_LIMITS,
  SCENE_SIZE,
  SIDE_MARKS,
} from "../domain/scene.ts";
import { forget, showAs, shownUrl } from "./creation-urls.ts";
import { keepStorage } from "./keep-storage.ts";
import { detachImage, StoredImage, storeImages } from "./stored-images.ts";

/** À part des decks : effacer l'un ne touche pas l'autre. */
const DB_NAME = "phyrexian-foundry-creations";
const STORE = "creations";
/** La carte en cours dans l'éditeur. */
const DRAFTS = "drafts";
const DRAFT = "current";
/** Une image de 600 DPI pèse 1 à 6 Mo. */
const MAX_IMAGE_CHARS = 30_000_000;

const text = (limit: number) => v.pipe(v.string(), v.maxLength(limit));
const between = (min: number, max: number) => v.pipe(v.number(), v.minValue(min), v.maxValue(max));
const Color = v.pipe(v.string(), v.regex(HEX));
/** Un nom de police, sans rien qui puisse sortir d'une consigne de style. */
const Font = v.pipe(v.string(), v.regex(FONT_NAME));
const Placed = {
  id: v.pipe(v.string(), v.regex(CREATION_ID)),
  x: between(...PART_LIMITS.x),
  y: between(...PART_LIMITS.y),
  angle: between(...PART_LIMITS.angle),
  opacity: between(0, 100),
  isHidden: v.boolean(),
  isLocked: v.boolean(),
};
const LayerSchema = v.variant("kind", [
  v.object({
    ...Placed,
    kind: v.literal("text"),
    text: text(LAYER_LIMITS.text),
    color: v.pipe(v.string(), v.regex(HEX)),
    hasOutline: v.boolean(),
    /** Absents des textes posés avant le choix du contour et de la police. */
    outline: v.optional(v.nullable(Color), null),
    outlineWidth: v.optional(v.nullable(between(...PART_LIMITS.outlineWidth)), null),
    font: v.optional(v.nullable(Font), null),
    size: between(1, LAYER_LIMITS.size),
  }),
  v.object({
    ...Placed,
    kind: v.literal("image"),
    name: text(LAYER_LIMITS.name),
    image: v.pipe(
      text(LAYER_LIMITS.image),
      v.regex(/^data:image\/(?:png|webp);base64,[A-Za-z0-9+/=]+$/),
    ),
    size: between(1, LAYER_LIMITS.size),
    /** Absents des images posées avant la découpe. */
    shape: v.optional(v.picklist(LAYER_SHAPES), "whole"),
    isFlipped: v.optional(v.boolean(), false),
    tint: v.optional(v.nullable(v.pipe(v.string(), v.regex(HEX))), null),
  }),
]);
const SetCode = v.pipe(v.string(), v.regex(/^[a-z0-9]{2,8}$/));
const PartSchema = v.partial(
  v.object({
    x: between(...PART_LIMITS.x),
    y: between(...PART_LIMITS.y),
    scale: between(...PART_LIMITS.scale),
    angle: between(...PART_LIMITS.angle),
    opacity: between(...PART_LIMITS.opacity),
    isHidden: v.boolean(),
    isLocked: v.boolean(),
    isRemoved: v.boolean(),
    color: v.nullable(v.pipe(v.string(), v.regex(HEX))),
    era: v.nullable(v.picklist(ERAS)),
    set: v.nullable(SetCode),
    text: v.nullable(text(SCENE_LIMITS.rules)),
    outline: v.nullable(Color),
    outlineWidth: between(...PART_LIMITS.outlineWidth),
    font: v.nullable(Font),
    size: v.nullable(between(...PART_LIMITS.size)),
  }),
);
const SceneSchema = v.object({
  version: v.literal(1),
  layout: v.picklist(SCENE_LAYOUTS),
  era: v.optional(v.picklist(ERAS), "2015"),
  set: v.optional(v.nullable(SetCode), null),
  color: v.picklist(["auto", "custom", ...SCENE_COLORS]),
  /** Absents des premières cartes gardées. */
  tint: v.optional(v.pipe(v.string(), v.regex(HEX)), EMPTY_SCENE.tint),
  secondTint: v.optional(v.nullable(v.pipe(v.string(), v.regex(HEX))), null),
  hasCrown: v.optional(v.boolean(), false),
  isBorderless: v.optional(v.boolean(), false),
  isInverted: v.optional(v.boolean(), false),
  rarity: v.optional(v.picklist(RARITIES), "common"),
  name: text(SCENE_LIMITS.name),
  secondName: v.optional(text(SCENE_LIMITS.secondName), ""),
  sideMark: v.optional(v.nullable(v.picklist(SIDE_MARKS)), null),
  otherFace: v.optional(text(SCENE_LIMITS.otherFace), ""),
  colorDot: v.optional(text(SCENE_LIMITS.colorDot), ""),
  cost: text(SCENE_LIMITS.cost),
  typeText: text(SCENE_LIMITS.typeText),
  rules: text(SCENE_LIMITS.rules),
  flavor: text(SCENE_LIMITS.flavor),
  stats: text(SCENE_LIMITS.stats),
  artist: text(SCENE_LIMITS.artist),
  veil: between(0, 100),
  art: v.object({
    zoom: between(...ART_LIMITS.zoom),
    x: between(...ART_LIMITS.place),
    y: between(...ART_LIMITS.place),
    effects: v.exactOptional(
      v.object({
        ...v.entriesFromList(EFFECTS, v.exactOptional(between(-100, 100))),
        glowColor: v.exactOptional(v.pipe(v.string(), v.regex(HEX))),
      }),
    ),
  }),
  /** Absents des cartes gardées avant les calques. */
  layers: v.optional(v.pipe(v.array(LayerSchema), v.maxLength(MAX_LAYERS)), []),
  /** Absents des cartes gardées avant les calques de chaque élément. */
  hasStamp: v.optional(v.nullable(v.boolean()), null),
  parts: v.optional(
    v.pipe(
      v.record(
        v.custom<PartId>((id) => typeof id === "string" && isPart(id)),
        v.optional(PartSchema),
      ),
      v.maxEntries(PARTS.length + MAX_COPIES),
    ),
    {},
  ),
  order: v.optional(
    v.pipe(v.array(text(20)), v.maxLength(PARTS.length + MAX_COPIES + MAX_LAYERS)),
    [],
  ),
});

const Info = {
  id: v.pipe(v.string(), v.regex(CREATION_ID)),
  name: v.pipe(v.string(), v.maxLength(MAX_CREATION_NAME), v.check(isWritableName)),
  typeLine: v.pipe(v.string(), v.maxLength(200)),
  createdAt: v.pipe(v.string(), v.isoTimestamp()),
  scene: v.optional(SceneSchema),
  /** Le verso, s'il est dessiné lui aussi. */
  back: v.optional(SceneSchema),
  /** La carte qu'elle refait : son visuel se propose avec les autres. */
  of: v.optional(v.object({ oracleId: text(80), face: v.picklist([0, 1]) })),
};
const Stored = v.object({
  ...Info,
  images: v.pipe(v.array(StoredImage), v.minLength(1), v.maxLength(2)),
  /** L'illustration choisie, avant tout recadrage. */
  art: v.optional(StoredImage),
  backArt: v.optional(StoredImage),
});
type Stored = v.InferOutput<typeof Stored>;
const DataUrl = v.pipe(
  v.string(),
  v.maxLength(MAX_IMAGE_CHARS),
  v.regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/),
);
const Shared = v.object({
  ...Info,
  images: v.pipe(v.array(DataUrl), v.minLength(1), v.maxLength(2)),
  art: v.optional(DataUrl),
  backArt: v.optional(DataUrl),
});
const Draft = v.object({
  /** Change à chaque écriture : un autre onglet a-t-il écrit entre-temps ? */
  revision: v.optional(text(40)),
  scene: SceneSchema,
  type: text(30),
  art: v.optional(StoredImage),
  back: v.optional(SceneSchema),
  backArt: v.optional(StoredImage),
});
export type Draft = v.InferOutput<typeof Draft>;

const open = () =>
  openDB(DB_NAME, 1, {
    upgrade: (db) => {
      db.createObjectStore(STORE, { keyPath: "id" });
      db.createObjectStore(DRAFTS);
    },
  });

function keep({ id, name, typeLine, createdAt, images, scene, back, of }: Stored): Creation {
  for (const [face, image] of images.entries()) {
    const key = creationUrl(id, face);
    if (!shownUrl(key)) showAs(key, URL.createObjectURL(image));
  }
  return {
    id,
    name,
    typeLine,
    createdAt,
    faces: images.length === 2 ? 2 : 1,
    ...(scene ? { scene } : {}),
    ...(back ? { back } : {}),
    ...(of ? { of } : {}),
  };
}

let reading: Promise<Creation[]> | null = null;

/** Toutes les créations, de la plus récente à la plus ancienne. Un enregistrement abîmé est ignoré. */
export function readCreations(): Promise<Creation[]> {
  reading ??= (async () => {
    const db = await open();
    const stored: unknown[] = await db.getAll(STORE);
    db.close();
    return stored
      .flatMap((each) => {
        const parsed = v.safeParse(Stored, each);
        return parsed.success ? [keep(parsed.output)] : [];
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  })();
  // Une lecture ratée se retente à la demande suivante.
  reading.catch(() => {
    reading = null;
  });
  return reading;
}

export const newCreationId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(4)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");

async function write(stored: Stored): Promise<Creation> {
  const db = await open();
  try {
    await storeImages(stored, (value) => db.put(STORE, value));
  } finally {
    db.close();
  }
  keepStorage();
  reading = null;
  return keep(stored);
}

/** Les illustrations d'origine, recto puis verso. Une clé absente : aucune image choisie. */
export type Arts = { art?: Blob; backArt?: Blob };

const newStored = (
  creation: Pick<Creation, "name" | "typeLine" | "scene" | "back" | "of">,
  images: Blob[],
  arts: Arts = {},
): Stored => ({
  ...creation,
  id: newCreationId(),
  createdAt: new Date().toISOString(),
  images,
  ...arts,
});

export const saveCreation = (
  creation: Pick<Creation, "name" | "typeLine" | "scene" | "back" | "of">,
  images: Blob[],
  arts: Arts = {},
): Promise<Creation> => write(newStored(creation, images, arts));

async function readOne(store: string, key: string): Promise<unknown> {
  const db = await open();
  const stored: unknown = await db.get(store, key);
  db.close();
  return stored;
}

type ReadArts = { art?: Blob | undefined; backArt?: Blob | undefined };
const detachArts = async ({ art, backArt }: ReadArts): Promise<Arts> => ({
  ...(art && { art: await detachImage(art) }),
  ...(backArt && { backArt: await detachImage(backArt) }),
});

/** Les illustrations d'une création, pour la reprendre dans l'éditeur. */
export async function readArts(id: string): Promise<Arts> {
  const parsed = v.safeParse(Stored, await readOne(STORE, id));
  if (!parsed.success) return {};
  return detachArts(parsed.output);
}

/** La vraie finesse d'une carte dessinée : celle de son illustration. `null` : l'image suffit à le dire. */
export async function drawnSize(url: string): Promise<ImageSize | null> {
  const [id = "", face] = url.replace(/^perso:/, "").split("/");
  const parsed = v.safeParse(Stored, await readOne(STORE, id));
  if (!parsed.success) return null;
  const { scene, back, art, backArt } = parsed.output;
  const [drawn, source] = face === "1" ? [back, backArt] : [scene, art];
  if (!drawn || !source) return null;
  const bitmap = await createImageBitmap(source);
  const size = artResolution(bitmap, drawn);
  bitmap.close();
  return size.width < SCENE_SIZE.width ? size : null;
}

export async function readDraft(): Promise<Draft | null> {
  const parsed = v.safeParse(Draft, await readOne(DRAFTS, DRAFT));
  return parsed.success ? { ...parsed.output, ...(await detachArts(parsed.output)) } : null;
}

/**
 * `null` : la carte est finie, ou abandonnée. `seen` est la dernière version lue ou écrite ici.
 * Rend la nouvelle version, ou « conflict » si un autre onglet a écrit entre-temps : rien n'est perdu.
 */
export async function writeDraft(
  draft: Draft | null,
  seen: string | undefined,
): Promise<{ revision: string | undefined } | "conflict"> {
  const db = await open();
  const write = async (value: unknown) => {
    const transaction = db.transaction(DRAFTS, "readwrite");
    // Un enregistrement refusé se voit ci-dessous, au moment de l'écrire.
    transaction.done.catch(() => {});
    const now = v.safeParse(Draft, await transaction.store.get(DRAFT));
    const isOther = now.success && now.output.revision !== seen;
    // Finir sa carte ici ne jette pas celle de l'autre onglet.
    if (isOther) return draft ? ("conflict" as const) : { revision: undefined };
    const revision = value ? newCreationId() : undefined;
    await (value
      ? transaction.store.put({ ...value, revision }, DRAFT)
      : transaction.store.delete(DRAFT));
    await transaction.done;
    return { revision };
  };
  try {
    return await (draft ? storeImages(draft, write) : write(null));
  } finally {
    db.close();
  }
}

export async function deleteCreation(id: string): Promise<void> {
  const db = await open();
  await db.delete(STORE, id);
  db.close();
  reading = null;
  for (const face of [0, 1]) {
    forget(creationUrl(id, face));
  }
}

const toDataUrl = (image: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve(String(reader.result)));
    reader.addEventListener("error", () => reject(reader.error));
    reader.readAsDataURL(image);
  });

function fromDataUrl(url: string): Blob {
  const [head = "", body = ""] = url.split(";base64,");
  const bytes = Uint8Array.from(atob(body), (char) => char.charCodeAt(0));
  return new Blob([bytes], { type: head.slice("data:".length) });
}

const toLine = async ({ images, art, backArt, ...info }: Stored) =>
  JSON.stringify({
    creation: {
      ...info,
      images: await Promise.all(images.map(toDataUrl)),
      art: art && (await toDataUrl(art)),
      backArt: backArt && (await toDataUrl(backArt)),
    },
  });

/** La carte ouverte dans l'éditeur, en un fichier qui se rouvre ici ou ailleurs. */
export const cardFile = (...[creation, images, arts]: Parameters<typeof saveCreation>) =>
  toLine(newStored(creation, images, arts));

const readLine = (line: string) => {
  let raw: unknown;
  try {
    raw = (JSON.parse(line) as { creation?: unknown }).creation;
  } catch {
    return null;
  }
  const parsed = v.safeParse(Shared, raw);
  return parsed.success ? parsed.output : null;
};

const writeShared = ({ art, backArt, ...rest }: v.InferOutput<typeof Shared>) =>
  write({
    ...rest,
    images: rest.images.map(fromDataUrl),
    ...(art ? { art: fromDataUrl(art) } : {}),
    ...(backArt ? { backArt: fromDataUrl(backArt) } : {}),
  });

/** Les numéros de toutes les créations gardées, même illisibles. */
export async function storedIds(): Promise<string[]> {
  const db = await open();
  const keys = await db.getAllKeys(STORE);
  db.close();
  return keys.map(String);
}

/** Une création en une ligne, images comprises. `null` : elle est illisible. */
export async function creationLine(id: string): Promise<string | null> {
  const parsed = v.safeParse(Stored, await readOne(STORE, id));
  return parsed.success ? toLine(parsed.output) : null;
}

/** Le numéro et le nom de la création d'une ligne. `null` : la ligne est abîmée. */
export function checkCreationLine(line: string): Pick<Creation, "id" | "name"> | null {
  const shared = readLine(line);
  return shared && { id: shared.id, name: shared.name };
}

/** Range la création d'une ligne déjà vérifiée. */
export async function importCreationLine(line: string): Promise<void> {
  const shared = readLine(line);
  if (!shared) throw new Error("Ligne de création abîmée");
  await writeShared(shared);
}

/** Dans un fichier de deck, chaque création occupe une ligne après celle du deck. */
const LINE_START = '\n{"creation":';

/** Les créations d'un deck, à la suite de son fichier : il s'ouvre complet sur un autre appareil. */
export async function withCreations(deckFile: string): Promise<string> {
  const ids = new Set(Array.from(deckFile.matchAll(/"perso:([0-9a-f]{8,16})\//g), ([, id]) => id));
  if (ids.size === 0) return deckFile;
  const db = await open();
  const lines: string[] = [];
  for (const id of ids) {
    const parsed = v.safeParse(Stored, await db.get(STORE, id as string));
    if (!parsed.success) continue;
    lines.push(await toLine(parsed.output));
  }
  db.close();
  return [deckFile, ...lines].join("\n");
}

/** Sépare le deck de ses créations, encore écrites en texte. */
export function splitDeckFile(text: string): { deck: string; creations: string[] } {
  const [deck = "", ...creations] = text.split(LINE_START);
  return { deck, creations: creations.map((each) => LINE_START.trimStart() + each) };
}

/** Range les créations d'un fichier. Une ligne abîmée est ignorée : sa carte n'aura pas d'image. */
/** Rend les numéros des créations reconnues, déjà présentes ou non. */
export async function importCreations(lines: string[]): Promise<string[]> {
  if (lines.length === 0) return [];
  const ids: string[] = [];
  const known = new Set((await readCreations()).map(({ id }) => id));
  for (const line of lines) {
    const shared = readLine(line);
    if (!shared) continue;
    ids.push(shared.id);
    // Déjà là : un fichier venu d'ailleurs ne remplace jamais une création de la personne.
    if (known.has(shared.id)) continue;
    await writeShared(shared);
  }
  return ids;
}
