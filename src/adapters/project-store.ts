import { type IDBPDatabase, openDB } from "idb";
import * as v from "valibot";
import {
  CURRENT_PROJECT_ID,
  isStaleRevision,
  nextRevision,
  PROJECT_VERSION,
  type ProjectPointer,
  type ProjectSnapshot,
  prunedRevisionIds,
  type RevisionRecord,
  revisionId,
} from "../domain/project.ts";

export const DB_NAME = "phyrexian-foundry";
export const DB_VERSION = 1;

type Schema = {
  revisions: { key: string; value: RevisionRecord };
  projects: { key: string; value: ProjectPointer };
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
  quantity: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(500)),
  name: v.string(),
  section: DeckSection,
  set: v.optional(v.string()),
  number: v.optional(v.string()),
});
const CardFaceSchema = v.object({
  name: v.string(),
  previewUrl: v.string(),
  originalUrl: v.string(),
});
const CardSchema = v.object({
  id: v.string(),
  name: v.string(),
  set: v.string(),
  number: v.string(),
  lang: v.string(),
  faces: v.array(CardFaceSchema),
});
const SavedEntrySchema = v.object({
  line: DeckLineSchema,
  card: v.nullable(CardSchema),
  fallback: v.boolean(),
  lastNonZero: v.optional(v.number()),
});
const DeckProblemSchema = v.object({
  line: v.number(),
  text: v.string(),
  reason: v.picklist(["quantity", "name"]),
});
export const SnapshotSchema = v.object({
  version: v.literal(PROJECT_VERSION),
  revision: v.pipe(v.number(), v.integer(), v.minValue(1)),
  savedAt: v.string(),
  text: v.string(),
  status: v.picklist(["idle", "ready"]),
  entries: v.array(SavedEntrySchema),
  problems: v.array(DeckProblemSchema),
});
export const PointerSchema = v.object({
  projectId: v.string(),
  revision: v.pipe(v.number(), v.integer(), v.minValue(0)),
  updatedAt: v.string(),
});

export type ParseResult<T> = { ok: true; value: T } | { ok: false };

export function parseStoredSnapshot(value: unknown): ParseResult<ProjectSnapshot> {
  const parsed = v.safeParse(SnapshotSchema, value);
  if (!parsed.success) return { ok: false };
  // Valibot rend les champs optionnels présents à `undefined` ; on les retire
  // pour retrouver la forme exacte de DeckLine.
  const snapshot: ProjectSnapshot = {
    ...parsed.output,
    entries: parsed.output.entries.map((entry) => ({
      line: {
        line: entry.line.line,
        quantity: entry.line.quantity,
        name: entry.line.name,
        section: entry.line.section,
        ...(entry.line.set !== undefined ? { set: entry.line.set } : {}),
        ...(entry.line.number !== undefined ? { number: entry.line.number } : {}),
      },
      card: entry.card,
      fallback: entry.fallback,
      ...(entry.lastNonZero !== undefined ? { lastNonZero: entry.lastNonZero } : {}),
    })),
  };
  return { ok: true, value: snapshot };
}

export function parseStoredPointer(value: unknown): ParseResult<ProjectPointer> {
  const parsed = v.safeParse(PointerSchema, value);
  return parsed.success ? { ok: true, value: parsed.output } : { ok: false };
}

export type LoadResult =
  | { kind: "empty" }
  | { kind: "ok"; snapshot: ProjectSnapshot }
  | { kind: "corrupt" }
  | { kind: "unavailable" };

export type SaveResult =
  { ok: true; revision: number } | { ok: false; reason: "stale" | "quota" | "unavailable" };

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

type OpenDatabase = () => Promise<IDBPDatabase<Schema>>;

function defaultOpen(): Promise<IDBPDatabase<Schema>> {
  return openDB<Schema>(DB_NAME, DB_VERSION, {
    upgrade(db) {
      db.createObjectStore("revisions", { keyPath: "id" });
      db.createObjectStore("projects", { keyPath: "projectId" });
    },
  });
}

/** Stockage IndexedDB du deck en cours. `open` est injectable pour les tests. */
export function createProjectStore(options: { open?: OpenDatabase } = {}) {
  const open = options.open ?? defaultOpen;
  let dbPromise: Promise<IDBPDatabase<Schema>> | null = null;

  async function database(): Promise<IDBPDatabase<Schema>> {
    if (!dbPromise)
      dbPromise = open().catch((error: unknown) => {
        dbPromise = null;
        throw error;
      });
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
    } catch {
      return { kind: "unavailable" };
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

  async function save(input: SaveInput): Promise<SaveResult> {
    let db: IDBPDatabase<Schema>;
    try {
      db = await database();
    } catch {
      return { ok: false, reason: "unavailable" };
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
      const revision = nextRevision(input.baseRevision ?? (floor > 0 ? floor : undefined));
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
      // Une révision illisible n'est jamais effacée : l'écran promet de la conserver.
      const readable = all.filter((stored) => parseStoredSnapshot(stored.snapshot).ok);
      for (const id of prunedRevisionIds(readable)) {
        await tx.objectStore("revisions").delete(id);
      }
      await tx.done;
      return { ok: true, revision };
    } catch (error) {
      // Une transaction avortée par une écriture concurrente : la plus récente gagne.
      if (error instanceof DOMException && error.name === "AbortError") {
        return { ok: false, reason: "stale" };
      }
      return { ok: false, reason: isQuotaError(error) ? "quota" : "unavailable" };
    }
  }

  return { load, save };
}

export type ProjectStore = ReturnType<typeof createProjectStore>;
export const projectStore = createProjectStore();
