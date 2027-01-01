import { openDB } from "idb";
import * as v from "valibot";
import { isCreationUrl } from "../domain/card.ts";
import {
  CREATION_ID,
  type Creation,
  creationUrl,
  isWritableName,
  MAX_CREATION_NAME,
} from "../domain/creation.ts";

/** À part des decks : effacer l'un ne touche pas l'autre. */
const DB_NAME = "phyrexian-foundry-creations";
const STORE = "creations";
/** Une image de 600 DPI pèse 1 à 6 Mo. */
const MAX_IMAGE_CHARS = 30_000_000;

const Info = {
  id: v.pipe(v.string(), v.regex(CREATION_ID)),
  name: v.pipe(v.string(), v.maxLength(MAX_CREATION_NAME), v.check(isWritableName)),
  typeLine: v.pipe(v.string(), v.maxLength(200)),
  createdAt: v.pipe(v.string(), v.isoTimestamp()),
};
const Stored = v.object({
  ...Info,
  images: v.pipe(v.array(v.instance(Blob)), v.minLength(1), v.maxLength(2)),
});
type Stored = v.InferOutput<typeof Stored>;
const Shared = v.object({
  ...Info,
  images: v.pipe(
    v.array(
      v.pipe(
        v.string(),
        v.maxLength(MAX_IMAGE_CHARS),
        v.regex(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/),
      ),
    ),
    v.minLength(1),
    v.maxLength(2),
  ),
});

const open = () =>
  openDB(DB_NAME, 1, { upgrade: (db) => void db.createObjectStore(STORE, { keyPath: "id" }) });

/** Adresses des images déjà lues, pour l'écran et pour le PDF. */
const urls = new Map<string, string>();

function keep({ id, name, typeLine, createdAt, images }: Stored): Creation {
  for (const [face, image] of images.entries()) {
    const key = creationUrl(id, face);
    if (!urls.has(key)) urls.set(key, URL.createObjectURL(image));
  }
  return { id, name, typeLine, createdAt, faces: images.length === 2 ? 2 : 1 };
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
  Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");

async function write(stored: Stored): Promise<Creation> {
  const db = await open();
  await db.put(STORE, stored);
  db.close();
  reading = null;
  return keep(stored);
}

export const saveCreation = (
  creation: Pick<Creation, "name" | "typeLine">,
  images: Blob[],
): Promise<Creation> =>
  write({ ...creation, id: newCreationId(), createdAt: new Date().toISOString(), images });

export async function deleteCreation(id: string): Promise<void> {
  const db = await open();
  await db.delete(STORE, id);
  db.close();
  reading = null;
  for (const face of [0, 1]) {
    const url = urls.get(creationUrl(id, face));
    if (url) URL.revokeObjectURL(url);
    urls.delete(creationUrl(id, face));
  }
}

/** L'adresse à donner au navigateur. Absente : la création a été supprimée, ou n'est pas encore lue. */
export const shownUrl = (url: string): string | undefined =>
  isCreationUrl(url) ? urls.get(url) : url;

/** La même, après avoir lu les créations si besoin. */
export async function readableUrl(url: string): Promise<string> {
  if (!isCreationUrl(url)) return url;
  if (!urls.has(url)) await readCreations();
  const shown = urls.get(url);
  if (!shown) throw new Error("Création introuvable");
  return shown;
}

const toDataUrl = (image: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve(String(reader.result)));
    reader.addEventListener("error", () => reject(reader.error));
    reader.readAsDataURL(image);
  });

/** Dans un fichier de deck, chaque création occupe une ligne après celle du deck. */
const LINE_START = '\n{"creation":';

/** Les créations d'un deck, à la suite de son fichier : il s'ouvre complet sur un autre appareil. */
export async function withCreations(deckFile: string): Promise<string> {
  const ids = new Set(Array.from(deckFile.matchAll(/"perso:([0-9a-f]{16})\//g), ([, id]) => id));
  if (ids.size === 0) return deckFile;
  const db = await open();
  const lines: string[] = [];
  for (const id of ids) {
    const parsed = v.safeParse(Stored, await db.get(STORE, id as string));
    if (!parsed.success) continue;
    const images = await Promise.all(parsed.output.images.map(toDataUrl));
    lines.push(JSON.stringify({ creation: { ...parsed.output, images } }));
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
export async function importCreations(lines: string[]): Promise<void> {
  if (lines.length === 0) return;
  const known = new Set((await readCreations()).map(({ id }) => id));
  for (const line of lines) {
    let raw: unknown;
    try {
      raw = (JSON.parse(line) as { creation?: unknown }).creation;
    } catch {
      continue;
    }
    const parsed = v.safeParse(Shared, raw);
    // Déjà là : un fichier venu d'ailleurs ne remplace jamais une création de la personne.
    if (!parsed.success || known.has(parsed.output.id)) continue;
    const images = await Promise.all(
      parsed.output.images.map(async (each) => {
        const [head = "", body = ""] = each.split(";base64,");
        const bytes = Uint8Array.from(atob(body), (char) => char.charCodeAt(0));
        return new Blob([bytes], { type: head.slice("data:".length) });
      }),
    );
    await write({ ...parsed.output, images });
  }
}
