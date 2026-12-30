import type { Card } from "./card.ts";
import type { DeckLine, DeckProblem, DeckSection } from "./decklist.ts";
import { parseDecklist } from "./decklist.ts";

/** Version du format enregistré. Toute autre valeur est illisible. */
export const PROJECT_VERSION = 1 as const;
/** Seul projet pour l'instant : le deck en cours. */
export const CURRENT_PROJECT_ID = "current";
/** Nombre de révisions conservées, la plus récente y compris. */
export const RETAINED_REVISIONS = 2;

export type PrintGroup = "sideboard" | "maybeboard" | "tokens";
export type PrintChoices = Record<PrintGroup, boolean>;
export const PRINT_GROUPS: readonly PrintGroup[] = ["sideboard", "maybeboard", "tokens"];
/** Deck, commandant et compagnon s'impriment toujours ; les autres suivent leur case. */
export function isPrintGroup(section: DeckSection): section is PrintGroup {
  return PRINT_GROUPS.some((group) => group === section);
}
export function defaultPrintChoices(
  entries: ReadonlyArray<{ section: string }> = [],
): PrintChoices {
  return {
    sideboard: false,
    maybeboard: false,
    tokens: entries.some((e) => e.section === "tokens"),
  };
}
export function normalizePrintChoices(
  value: unknown,
  entries: ReadonlyArray<{ section: string }> = [],
): PrintChoices {
  const base = defaultPrintChoices(entries);
  if (typeof value !== "object" || value === null) return base;
  const record = value as Partial<Record<PrintGroup, unknown>>;
  for (const group of PRINT_GROUPS)
    if (typeof record[group] === "boolean") base[group] = record[group];
  return base;
}

export type SavedEntry = {
  line: DeckLine;
  card: Card | null;
  fallback: boolean;
  lastNonZero?: number;
};

export type ProjectSnapshot = {
  version: typeof PROJECT_VERSION;
  revision: number;
  savedAt: string;
  text: string;
  status: "idle" | "ready";
  entries: SavedEntry[];
  problems: DeckProblem[];
  printChoices?: PrintChoices;
};

export type ProjectPointer = {
  projectId: string;
  revision: number;
  updatedAt: string;
};

export type RevisionRecord = {
  /** Clé : `${projectId}:${revision}`. */
  id: string;
  projectId: string;
  revision: number;
  snapshot: ProjectSnapshot;
};

export function revisionId(projectId: string, revision: number): string {
  return `${projectId}:${revision}`;
}

/** Le suivant d'une révision : 1 quand aucune n'existe encore. */
export function nextRevision(current: number | undefined): number {
  return (current ?? 0) + 1;
}

/** Une écriture dont le numéro n'est pas strictement plus grand est en retard. */
export function isStaleRevision(incoming: number, stored: number | undefined): boolean {
  return stored !== undefined && incoming <= stored;
}

/** Les identifiants des révisions à supprimer pour ne garder que les plus récentes. */
export function prunedRevisionIds(records: RevisionRecord[]): string[] {
  const sorted = [...records].sort((a, b) => b.revision - a.revision);
  return sorted.slice(RETAINED_REVISIONS).map((record) => record.id);
}

/** Longueur maximale d'un nom de deck, après suppression des espaces autour. */
export const MAX_DECK_NAME_LENGTH = 80;
/** Taille maximale d'un fichier d'export, en caractères, vérifiée avant lecture. */
export const MAX_EXPORT_CHARS = 1_000_000;
/** Nombre maximal de lignes de cartes dans un fichier importé. */
export const MAX_IMPORT_LINES = 1_000;
/** Nombre maximal de decks gardés dans la bibliothèque. */
export const MAX_LIBRARY_DECKS = 200;
/** Version du fichier d'export. Toute autre valeur est rejetée. */
export const EXPORT_VERSION = 1 as const;

/** Snapshot d'un deck nommé : comme le projet courant, sans numéro de révision. */
export type StoredDeckSnapshot = Omit<ProjectSnapshot, "revision">;

export type LibraryDeck = {
  id: string;
  name: string;
  savedAt: string;
  snapshot: StoredDeckSnapshot;
};

/** Vue d'un deck de la bibliothèque ; un deck illisible garde son identifiant. */
export type LibrarySummary = {
  id: string;
  name: string | null;
  savedAt: string | null;
  corrupt: boolean;
};

export function normalizeDeckName(name: string): string {
  return name.trim();
}

export function isValidDeckName(name: string): boolean {
  const normalized = normalizeDeckName(name);
  return normalized.length >= 1 && normalized.length <= MAX_DECK_NAME_LENGTH;
}

/**
 * Nom proposé : le premier commandant de la section « commander ».
 * Sans commandant connu, rien n'est proposé : on n'invente pas à partir de la première carte.
 */
export function suggestedDeckName(
  entries: ReadonlyArray<{ line: { name: string; section: string; quantity: number } }>,
): string {
  const commander = entries.find(
    (entry) => entry.line.section === "commander" && entry.line.quantity > 0,
  );
  return commander ? commander.line.name : "";
}

export function suggestedDeckNameFromText(text: string): string {
  const { entries } = parseDecklist(text);
  return suggestedDeckName(entries.map((entry) => ({ line: entry })));
}

/** Nom de copie libre, 80 caractères au plus : « nom (copie) », puis « nom (copie 2) », etc. */
export function uniqueDeckName(name: string, taken: ReadonlySet<string>, word = "copie"): string {
  const normalized = normalizeDeckName(name);
  if (!taken.has(normalized.toLowerCase())) return normalized;
  for (let index = 1; ; index += 1) {
    const suffix = index === 1 ? ` (${word})` : ` (${word} ${index})`;
    const base = normalized
      .slice(0, MAX_DECK_NAME_LENGTH - suffix.length)
      // Ne pas laisser la moitié d'un émoji au bout du nom raccourci.
      .replace(/[\uD800-\uDBFF]$/, "")
      .trimEnd();
    const candidate = base + suffix;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}

export function isEmptyDeck(deck: Pick<StoredDeckSnapshot, "text" | "entries">): boolean {
  return deck.text.trim() === "" && deck.entries.length === 0;
}

/** Même contenu : liste, cartes trouvées et quantités. La date ne compte pas. */
export function isSameDeck(a: StoredDeckSnapshot, b: StoredDeckSnapshot): boolean {
  const key = ({ text, status, entries, printChoices }: StoredDeckSnapshot) =>
    JSON.stringify([
      text,
      status,
      entries.map(({ line, card, fallback, lastNonZero }) => [
        line.line,
        line.quantity,
        line.name,
        line.section,
        line.set ?? null,
        line.number ?? null,
        card?.id ?? null,
        fallback,
        lastNonZero ?? null,
      ]),
      normalizePrintChoices(
        printChoices,
        entries.map((entry) => entry.line),
      ),
    ]);
  return key(a) === key(b);
}
