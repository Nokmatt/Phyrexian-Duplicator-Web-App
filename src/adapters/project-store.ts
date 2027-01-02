import { type IDBPDatabase, openDB } from "idb";
import * as v from "valibot";
import { type Card, isCardImage } from "../domain/card.ts";
import type { OnlyFace } from "../domain/faces.ts";
import { MANA_COST_PATTERN } from "../domain/mana.ts";
import {
  CURRENT_PROJECT_ID,
  defaultPrintChoices,
  EXPORT_VERSION,
  isSameDeck,
  isStaleRevision,
  isValidDeckName,
  type LibraryDeck,
  type LibrarySummary,
  MAX_DECK_NAME_LENGTH,
  MAX_EXPORT_CHARS,
  MAX_IMPORT_LINES,
  MAX_LIBRARY_DECKS,
  nextRevision,
  normalizeDeckName,
  PROJECT_VERSION,
  type ProjectPointer,
  type ProjectSnapshot,
  prunedRevisionIds,
  type RevisionRecord,
  revisionId,
  type StoredDeckSnapshot,
  summarizeDeck,
  uniqueDeckName,
} from "../domain/project.ts";
import { MAX_QUANTITY, MIN_QUANTITY } from "../domain/quantity.ts";
import { keepStorage } from "./keep-storage.ts";

export const DB_NAME = "phyrexian-foundry";
export const DB_VERSION = 2;

type Schema = {
  revisions: { key: string; value: RevisionRecord };
  projects: { key: string; value: ProjectPointer };
  library: { key: string; value: LibraryDeck };
};

const DeckSection = v.picklist([
  "main",
  "commander",
  "sideboard",
  "companion",
  "maybeboard",
  "tokens",
]);
const DeckLineSchema = v.object({
  line: v.number(),
  quantity: v.pipe(v.number(), v.integer(), v.minValue(MIN_QUANTITY), v.maxValue(MAX_QUANTITY)),
  name: v.string(),
  section: DeckSection,
  set: v.optional(v.string()),
  number: v.optional(v.string()),
});
/** Exemplaires d'une ligne dont le visuel peut différer. */
const MAX_COPIES = 500;
const ImageUrl = v.pipe(v.string(), v.check(isCardImage));
/** « Who // What // When // Where // Why » en a cinq. */
const MAX_CARD_PARTS = 5;
const CardPartSchema = v.object({
  name: v.string(),
  manaCost: v.optional(v.pipe(v.string(), v.regex(MANA_COST_PATTERN))),
});
const CardFaceSchema = v.object({
  name: v.string(),
  previewUrl: ImageUrl,
  originalUrl: ImageUrl,
  // Absent des decks enregistrés avant l'affichage des coûts.
  parts: v.optional(v.pipe(v.array(CardPartSchema), v.maxLength(MAX_CARD_PARTS))),
});
const CardSchema = v.object({
  id: v.string(),
  oracleId: v.optional(v.string()),
  name: v.string(),
  set: v.string(),
  number: v.string(),
  lang: v.string(),
  typeLine: v.optional(v.string()),
  printedNames: v.optional(v.array(v.string())),
  lowRes: v.optional(v.boolean()),
  faces: v.array(CardFaceSchema),
  // Absent des decks enregistrés avant le choix de chaque face.
  back: v.optional(
    v.object({
      id: v.string(),
      set: v.string(),
      number: v.string(),
      lang: v.string(),
      lowRes: v.optional(v.boolean()),
    }),
  ),
});
const SavedEntrySchema = v.pipe(
  v.object({
    line: DeckLineSchema,
    card: v.nullable(CardSchema),
    fallback: v.boolean(),
    onlyFace: v.optional(v.picklist([0, 1])),
    makers: v.optional(v.pipe(v.array(v.string()), v.maxLength(MAX_IMPORT_LINES))),
    lastNonZero: v.optional(
      v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(MAX_QUANTITY)),
    ),
    // Absents des decks enregistrés avant le choix d'un visuel par exemplaire.
    alternates: v.optional(v.pipe(v.array(CardSchema), v.maxLength(MAX_COPIES))),
    copyChoices: v.optional(
      v.pipe(v.array(v.pipe(v.number(), v.integer(), v.minValue(0))), v.maxLength(MAX_COPIES)),
    ),
  }),
  v.check(({ alternates = [], copyChoices = [] }) =>
    copyChoices.every((choice) => choice <= alternates.length),
  ),
);
const DeckProblemSchema = v.object({
  line: v.number(),
  text: v.string(),
  reason: v.picklist(["quantity", "name", "limitText", "limitLine"]),
});
const PrintChoicesSchema = v.object({
  sideboard: v.boolean(),
  maybeboard: v.boolean(),
  tokens: v.boolean(),
});
const SnapshotCoreSchema = v.object({
  version: v.literal(PROJECT_VERSION),
  savedAt: v.string(),
  text: v.string(),
  status: v.picklist(["idle", "ready"]),
  entries: v.array(SavedEntrySchema),
  problems: v.array(DeckProblemSchema),
  printChoices: v.optional(PrintChoicesSchema),
});
export const SnapshotSchema = v.object({
  ...SnapshotCoreSchema.entries,
  revision: v.pipe(v.number(), v.integer(), v.minValue(1)),
});
const LibraryDeckSchema = v.object({
  id: v.string(),
  name: v.pipe(v.string(), v.minLength(1)),
  savedAt: v.string(),
  snapshot: SnapshotCoreSchema,
});
/** Un fichier vient de n'importe où : il est plus borné que nos propres données. */
export const ExportFileSchema = v.object({
  version: v.literal(EXPORT_VERSION),
  name: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(MAX_DECK_NAME_LENGTH)),
  savedAt: v.pipe(v.string(), v.isoTimestamp()),
  snapshot: v.object({
    ...SnapshotCoreSchema.entries,
    savedAt: v.pipe(v.string(), v.isoTimestamp()),
    text: v.pipe(v.string(), v.regex(/\S/)),
    entries: v.pipe(v.array(SavedEntrySchema), v.maxLength(MAX_IMPORT_LINES)),
    problems: v.pipe(v.array(DeckProblemSchema), v.maxLength(MAX_IMPORT_LINES)),
  }),
});

type RawEntry = {
  line: {
    line: number;
    quantity: number;
    name: string;
    section: string;
    set?: string | undefined;
    number?: string | undefined;
  };
  card: StoredDeckSnapshot["entries"][number]["card"];
  fallback: boolean;
  lastNonZero?: number | undefined;
  alternates?: Card[] | undefined;
  copyChoices?: number[] | undefined;
  onlyFace?: OnlyFace | undefined;
  makers?: string[] | undefined;
};
type RawSnapshot = {
  version: 1;
  savedAt: string;
  text: string;
  status: "idle" | "ready";
  entries: RawEntry[];
  problems: StoredDeckSnapshot["problems"];
  printChoices?: StoredDeckSnapshot["printChoices"];
};

function cleanEntries(entries: RawEntry[]): StoredDeckSnapshot["entries"] {
  return entries.map((entry) => ({
    line: {
      line: entry.line.line,
      quantity: entry.line.quantity,
      name: entry.line.name,
      section: entry.line.section as StoredDeckSnapshot["entries"][number]["line"]["section"],
      ...(entry.line.set !== undefined ? { set: entry.line.set } : {}),
      ...(entry.line.number !== undefined ? { number: entry.line.number } : {}),
    },
    card: entry.card,
    fallback: entry.fallback,
    ...(entry.lastNonZero !== undefined ? { lastNonZero: entry.lastNonZero } : {}),
    ...(entry.alternates ? { alternates: entry.alternates } : {}),
    ...(entry.copyChoices ? { copyChoices: entry.copyChoices } : {}),
    ...(entry.onlyFace !== undefined ? { onlyFace: entry.onlyFace } : {}),
    ...(entry.makers ? { makers: entry.makers } : {}),
  }));
}

function toCore(parsed: RawSnapshot): StoredDeckSnapshot {
  const entries = cleanEntries(parsed.entries);
  return {
    version: parsed.version,
    savedAt: parsed.savedAt,
    text: parsed.text,
    status: parsed.status,
    entries,
    problems: parsed.problems,
    printChoices: parsed.printChoices ?? defaultPrintChoices(entries.map((entry) => entry.line)),
  };
}
export const PointerSchema = v.object({
  projectId: v.string(),
  revision: v.pipe(v.number(), v.integer(), v.minValue(0)),
  updatedAt: v.string(),
});

export type ParseResult<T> = { ok: true; value: T } | { ok: false };

export function parseStoredSnapshot(value: unknown): ParseResult<ProjectSnapshot> {
  const parsed = v.safeParse(SnapshotSchema, value);
  if (!parsed.success) return { ok: false };
  return {
    ok: true,
    value: { ...toCore(parsed.output), revision: parsed.output.revision },
  };
}

export function parseStoredLibraryDeck(value: unknown): ParseResult<LibraryDeck> {
  const parsed = v.safeParse(LibraryDeckSchema, value);
  if (!parsed.success) return { ok: false };
  return {
    ok: true,
    value: {
      id: parsed.output.id,
      name: parsed.output.name,
      savedAt: parsed.output.savedAt,
      snapshot: toCore(parsed.output.snapshot),
    },
  };
}

export type ExportParseResult =
  | { kind: "ok"; name: string; savedAt: string; snapshot: StoredDeckSnapshot }
  | { kind: "tooLarge" }
  | { kind: "unknownVersion" }
  | { kind: "invalid" };

/** La limite est vérifiée avant tout décodage ; la version avant le schéma complet. */
export function parseExportText(text: string): ExportParseResult {
  if (text.length > MAX_EXPORT_CHARS) return { kind: "tooLarge" };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { kind: "invalid" };
  }
  if (
    typeof raw === "object" &&
    raw !== null &&
    "version" in raw &&
    (raw as { version: unknown }).version !== EXPORT_VERSION
  )
    return { kind: "unknownVersion" };
  const parsed = v.safeParse(ExportFileSchema, raw);
  if (!parsed.success) return { kind: "invalid" };
  return {
    kind: "ok",
    name: parsed.output.name,
    savedAt: parsed.output.savedAt,
    snapshot: toCore(parsed.output.snapshot),
  };
}

export function serializeExport(deck: LibraryDeck): string {
  return JSON.stringify({
    version: EXPORT_VERSION,
    name: deck.name,
    savedAt: deck.savedAt,
    snapshot: deck.snapshot,
  });
}

export function parseStoredPointer(value: unknown): ParseResult<ProjectPointer> {
  const parsed = v.safeParse(PointerSchema, value);
  return parsed.success ? { ok: true, value: parsed.output } : { ok: false };
}

export type LoadResult =
  | { kind: "empty" }
  | { kind: "ok"; snapshot: ProjectSnapshot }
  | { kind: "corrupt" }
  | { kind: "blocked" }
  | { kind: "unavailable" };

export type SaveResult =
  { ok: true; revision: number } | { ok: false; reason: "stale" | StorageFailure };

export type SaveInput = Omit<ProjectSnapshot, "revision"> & {
  /** Révision connue par l'appelant ; une plus récente entre-temps rejette l'écriture. */
  baseRevision?: number;
};

function isQuotaError(error: unknown): boolean {
  return (
    error instanceof DOMException &&
    (error.name === "QuotaExceededError" || error.name === "StorageQuotaExceededError")
  );
}

/** `blocked` : un autre onglet garde l'ancienne version de la base ouverte. */
export type StorageFailure = "quota" | "blocked" | "unavailable";
class BlockedError extends Error {}
const failureOf = (error: unknown): StorageFailure =>
  error instanceof BlockedError ? "blocked" : isQuotaError(error) ? "quota" : "unavailable";

type OpenEvents = { onBlocked: () => void; onClosed: () => void };
type OpenDatabase = (events: OpenEvents) => Promise<IDBPDatabase<Schema>>;

function defaultOpen({ onBlocked, onClosed }: OpenEvents): Promise<IDBPDatabase<Schema>> {
  return openDB<Schema>(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains("revisions"))
        db.createObjectStore("revisions", { keyPath: "id" });
      if (!db.objectStoreNames.contains("projects"))
        db.createObjectStore("projects", { keyPath: "projectId" });
      if (!db.objectStoreNames.contains("library"))
        db.createObjectStore("library", { keyPath: "id" });
    },
    blocked: onBlocked,
    blocking(_current, _blocked, event) {
      // Une version plus récente attend dans un autre onglet : lui laisser la place.
      (event.target as IDBDatabase).close();
      onClosed();
    },
    terminated: onClosed,
  });
}

/** Stockage IndexedDB du deck en cours et des decks nommés. `open` est injectable pour les tests. */
export function createProjectStore(options: { open?: OpenDatabase } = {}) {
  const open = options.open ?? defaultOpen;
  let dbPromise: Promise<IDBPDatabase<Schema>> | null = null;

  function database(): Promise<IDBPDatabase<Schema>> {
    if (dbPromise) return dbPromise;
    const reset = () => {
      dbPromise = null;
    };
    let block = () => {};
    const blocked = new Promise<never>((_resolve, reject) => {
      block = () => reject(new BlockedError());
    });
    const opening = open({ onBlocked: () => block(), onClosed: reset });
    // Bloquée, l'ouverture reste en attente : répondre tout de suite, puis la reprendre
    // telle quelle si l'autre onglet se ferme.
    dbPromise = Promise.race([opening, blocked]);
    opening.then(() => {
      dbPromise = opening;
    }, reset);
    return dbPromise;
  }

  type PointerRead =
    { kind: "absent" } | { kind: "ok"; pointer: ProjectPointer } | { kind: "corrupt" };

  async function readPointer(db: IDBPDatabase<Schema>): Promise<PointerRead> {
    const raw = await db.get("projects", CURRENT_PROJECT_ID);
    if (raw === undefined) return { kind: "absent" };
    const parsed = parseStoredPointer(raw);
    return parsed.ok ? { kind: "ok", pointer: parsed.value } : { kind: "corrupt" };
  }

  async function load(): Promise<LoadResult> {
    let db: IDBPDatabase<Schema>;
    try {
      db = await database();
    } catch (error) {
      return { kind: failureOf(error) === "blocked" ? "blocked" : "unavailable" };
    }
    let pointerRead: PointerRead;
    try {
      pointerRead = await readPointer(db);
    } catch {
      return { kind: "unavailable" };
    }
    if (pointerRead.kind === "corrupt") return { kind: "corrupt" };
    if (pointerRead.kind === "absent" || pointerRead.pointer.revision === 0)
      return { kind: "empty" };
    const pointer = pointerRead.pointer;
    try {
      const record = await db.get("revisions", revisionId(CURRENT_PROJECT_ID, pointer.revision));
      if (!record) return { kind: "corrupt" };
      const parsed = parseStoredSnapshot(record.snapshot);
      if (!parsed.ok || parsed.value.revision !== pointer.revision) return { kind: "corrupt" };
      return { kind: "ok", snapshot: parsed.value };
    } catch {
      return { kind: "unavailable" };
    }
  }

  /** `forget` : cette écriture prend toujours la place, et efface toutes les précédentes. */
  async function save(input: SaveInput, { forget = false } = {}): Promise<SaveResult> {
    let db: IDBPDatabase<Schema>;
    try {
      db = await database();
    } catch (error) {
      return { ok: false, reason: failureOf(error) };
    }
    const savedAt = input.savedAt;
    // La transaction relit le pointeur : une écriture en retard est rejetée
    // avant tout changement, et la révision n'est écrite que si elle gagne.
    try {
      const tx = db.transaction(["revisions", "projects"], "readwrite");
      const rawCurrent = await tx.objectStore("projects").get(CURRENT_PROJECT_ID);
      const parsedCurrent = rawCurrent === undefined ? null : parseStoredPointer(rawCurrent);
      // Un pointeur illisible ne doit pas faire retomber sur la révision 1 :
      // le plancher est le plus grand numéro déjà présent, pointeur compris.
      const existing = await tx.objectStore("revisions").getAll();
      const maxExisting = existing.reduce<number>(
        (max, record) =>
          typeof record.revision === "number" &&
          Number.isInteger(record.revision) &&
          record.revision >= 1
            ? Math.max(max, record.revision)
            : max,
        0,
      );
      const floor = Math.max(parsedCurrent?.ok ? parsedCurrent.value.revision : 0, maxExisting);
      const revision = nextRevision(
        (forget ? undefined : input.baseRevision) ?? (floor > 0 ? floor : undefined),
      );
      if (floor > 0 && isStaleRevision(revision, floor)) {
        // L'arrêt volontaire rejette aussi `done` : ce n'est pas une erreur à signaler.
        tx.done.catch(() => {});
        tx.abort();
        return { ok: false, reason: "stale" };
      }
      const snapshot: ProjectSnapshot = { ...input, revision };
      const record: RevisionRecord = {
        id: revisionId(CURRENT_PROJECT_ID, revision),
        projectId: CURRENT_PROJECT_ID,
        revision,
        snapshot,
      };
      await tx.objectStore("revisions").put(record);
      await tx.objectStore("projects").put({
        projectId: CURRENT_PROJECT_ID,
        revision,
        updatedAt: savedAt,
      } satisfies ProjectPointer);
      const all = await tx.objectStore("revisions").getAll();
      // Une révision illisible n'est effacée que sur demande : l'écran promet de la conserver.
      const readable = all.filter((stored) => parseStoredSnapshot(stored.snapshot).ok);
      const outdated = forget
        ? all.map(({ id }) => id).filter((id) => id !== record.id)
        : prunedRevisionIds(readable);
      for (const id of outdated) {
        await tx.objectStore("revisions").delete(id);
      }
      await tx.done;
      return { ok: true, revision };
    } catch (error) {
      // Une transaction avortée par une écriture concurrente : la plus récente gagne.
      if (error instanceof DOMException && error.name === "AbortError") {
        return { ok: false, reason: "stale" };
      }
      return { ok: false, reason: failureOf(error) };
    }
  }

  type Failed<Reason extends string = never> = { ok: false; reason: StorageFailure | Reason };
  type Library = { decks: LibraryDeck[]; summaries: LibrarySummary[] };

  /** Lit toute la bibliothèque. Un deck illisible est compté et montré, jamais ouvert. */
  async function readLibrary(): Promise<Library> {
    const library: Library = { decks: [], summaries: [] };
    for (const raw of await (await database()).getAll("library")) {
      const parsed = parseStoredLibraryDeck(raw);
      if (parsed.ok) {
        const { id, name, savedAt, snapshot } = parsed.value;
        library.decks.push(parsed.value);
        library.summaries.push({ id, name, savedAt, corrupt: false, ...summarizeDeck(snapshot) });
      } else {
        library.summaries.push({
          id: raw.id,
          name: null,
          savedAt: null,
          corrupt: true,
          cards: 0,
          faces: 0,
          covers: [],
          colors: "",
        });
      }
    }
    return library;
  }

  const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  const namesOf = (library: Library) => new Set(library.decks.map((d) => d.name.toLowerCase()));
  const isFull = (library: Library) => library.summaries.length >= MAX_LIBRARY_DECKS;

  async function putDeck(deck: LibraryDeck): Promise<void> {
    await (await database()).put("library", deck);
  }

  function newId(): string {
    return typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  async function listDecks(): Promise<
    { kind: "ok"; decks: LibrarySummary[] } | { kind: StorageFailure }
  > {
    try {
      const { summaries } = await readLibrary();
      summaries.sort((a, b) => {
        if (a.corrupt !== b.corrupt) return a.corrupt ? 1 : -1;
        return (b.savedAt ?? "").localeCompare(a.savedAt ?? "");
      });
      return { kind: "ok", decks: summaries };
    } catch (error) {
      return { kind: failureOf(error) };
    }
  }

  /** Le nom sous lequel ce contenu est déjà gardé, à l'identique. */
  async function savedName(snapshot: StoredDeckSnapshot): Promise<string | null> {
    try {
      const { decks } = await readLibrary();
      return decks.find((deck) => isSameDeck(deck.snapshot, snapshot))?.name ?? null;
    } catch {
      return null;
    }
  }

  const isInLibrary = async (snapshot: StoredDeckSnapshot) => (await savedName(snapshot)) !== null;

  async function getDeck(
    id: string,
  ): Promise<{ kind: "ok"; deck: LibraryDeck } | { kind: "absent" | "corrupt" | StorageFailure }> {
    try {
      const raw = await (await database()).get("library", id);
      if (raw === undefined) return { kind: "absent" };
      const parsed = parseStoredLibraryDeck(raw);
      return parsed.ok ? { kind: "ok", deck: parsed.value } : { kind: "corrupt" };
    } catch (error) {
      return { kind: failureOf(error) };
    }
  }

  async function saveNamed(
    name: string,
    snapshot: StoredDeckSnapshot,
    options: { overwrite?: boolean } = {},
  ): Promise<{ ok: true; id: string } | Failed<"invalidName" | "duplicate" | "libraryFull">> {
    if (!isValidDeckName(name)) return { ok: false, reason: "invalidName" };
    const normalized = normalizeDeckName(name);
    try {
      const library = await readLibrary();
      const clash = library.decks.find((deck) => sameName(deck.name, normalized));
      if (clash && !options.overwrite) return { ok: false, reason: "duplicate" };
      if (!clash && isFull(library)) return { ok: false, reason: "libraryFull" };
      const id = clash?.id ?? newId();
      await putDeck({ id, name: normalized, savedAt: snapshot.savedAt, snapshot });
      keepStorage();
      return { ok: true, id };
    } catch (error) {
      return { ok: false, reason: failureOf(error) };
    }
  }

  async function renameDeck(
    id: string,
    name: string,
    options: { overwrite?: boolean } = {},
  ): Promise<{ ok: true } | Failed<"invalidName" | "duplicate" | "absent" | "corrupt">> {
    if (!isValidDeckName(name)) return { ok: false, reason: "invalidName" };
    const normalized = normalizeDeckName(name);
    const found = await getDeck(id);
    if (found.kind !== "ok") return { ok: false, reason: found.kind };
    try {
      const { decks } = await readLibrary();
      const clash = decks.find((deck) => deck.id !== id && sameName(deck.name, normalized));
      if (clash && !options.overwrite) return { ok: false, reason: "duplicate" };
      await putDeck({ ...found.deck, name: normalized, savedAt: new Date().toISOString() });
      // Avec confirmation, le nom déjà pris est remplacé : un seul deck porte ce nom.
      if (clash) await (await database()).delete("library", clash.id);
      return { ok: true };
    } catch (error) {
      return { ok: false, reason: failureOf(error) };
    }
  }

  /** `copyWord` : le mot ajouté entre parenthèses, dans la langue affichée. */
  async function addCopy(
    source: Omit<LibraryDeck, "id">,
    copyWord?: string,
  ): Promise<{ ok: true; id: string; name: string } | Failed<"libraryFull">> {
    try {
      const library = await readLibrary();
      if (isFull(library)) return { ok: false, reason: "libraryFull" };
      const id = newId();
      const name = uniqueDeckName(source.name, namesOf(library), copyWord);
      await putDeck({ ...source, id, name });
      return { ok: true, id, name };
    } catch (error) {
      return { ok: false, reason: failureOf(error) };
    }
  }

  async function duplicateDeck(
    id: string,
    copyWord?: string,
  ): Promise<
    { ok: true; id: string; name: string } | Failed<"absent" | "corrupt" | "libraryFull">
  > {
    const found = await getDeck(id);
    if (found.kind !== "ok") return { ok: false, reason: found.kind };
    return addCopy({ ...found.deck, savedAt: new Date().toISOString() }, copyWord);
  }

  async function deleteDeck(id: string): Promise<{ ok: true } | Failed> {
    try {
      await (await database()).delete("library", id);
      return { ok: true };
    } catch (error) {
      return { ok: false, reason: failureOf(error) };
    }
  }

  async function exportDeck(
    id: string,
  ): Promise<{ ok: true; text: string } | Failed<"absent" | "corrupt" | "exportTooLarge">> {
    const found = await getDeck(id);
    if (found.kind !== "ok") return { ok: false, reason: found.kind };
    const text = serializeExport(found.deck);
    // Ne jamais donner un fichier que l'import refuserait ensuite.
    return parseExportText(text).kind === "ok"
      ? { ok: true, text }
      : { ok: false, reason: "exportTooLarge" };
  }

  async function importDeck(
    text: string,
    copyWord?: string,
  ): Promise<
    | { ok: true; id: string; name: string }
    | Failed<"tooLarge" | "unknownVersion" | "invalid" | "libraryFull">
  > {
    const parsed = parseExportText(text);
    if (parsed.kind !== "ok") return { ok: false, reason: parsed.kind };
    const { name, savedAt, snapshot } = parsed;
    return addCopy({ name, savedAt, snapshot }, copyWord);
  }

  return {
    load,
    save,
    listDecks,
    isInLibrary,
    savedName,
    getDeck,
    saveNamed,
    renameDeck,
    duplicateDeck,
    deleteDeck,
    exportDeck,
    importDeck,
  };
}

export type ProjectStore = ReturnType<typeof createProjectStore>;
export const projectStore = createProjectStore();
