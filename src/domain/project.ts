import type { Card } from "./card.ts";
import { type CopyChoices, clearCopies } from "./copies.ts";
import type { DeckLine, DeckProblem, DeckSection } from "./decklist.ts";
import { parseDecklist } from "./decklist.ts";
import { printedFaces } from "./faces.ts";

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

export type SavedEntry = CopyChoices & {
  line: DeckLine;
  fallback: boolean;
  lastNonZero?: number;
  /** Pour un jeton : les cartes qui le créent, connues après « Ajouter les jetons ». */
  makers?: string[];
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
  /** Ce qui s'imprime : exemplaires et faces, comme dans Duplicator. */
  cards: number;
  faces: number;
  /** Aperçus de trois cartes au plus, commandant d'abord. */
  covers: string[];
  /** Les couleurs des coûts du deck, écrites comme un coût : « {W}{U} ». */
  colors: string;
};

const MAX_COVERS = 3;

/**
 * Vrai si ces cartes viennent bien de cette liste. Les quantités ne comptent pas : elles se
 * changent aussi à l'écran.
 */
export function matchesList(text: string, entries: ReadonlyArray<{ line: DeckLine }>): boolean {
  const key = ({ line, name, set, number, section }: DeckLine) =>
    [line, name, set, number, section].join("|");
  const written = parseDecklist(text).entries;
  return written.map(key).join("\n") === entries.map(({ line }) => key(line)).join("\n");
}

export function summarizeDeck({
  text,
  entries,
  printChoices,
}: Pick<StoredDeckSnapshot, "text" | "entries" | "printChoices">): Pick<
  LibrarySummary,
  "cards" | "faces" | "covers" | "colors"
> {
  // Des cartes absentes, ou préparées pour une autre liste : on compte les lignes écrites.
  const all = matchesList(text, entries)
    ? entries
    : parseDecklist(text).entries.map((line) => ({ line, card: null }));
  const choices = printChoices ?? defaultPrintChoices(all.map(({ line }) => line));
  const printed = all.filter(
    ({ line }) => line.quantity > 0 && (!isPrintGroup(line.section) || choices[line.section]),
  );
  const sum = (count: (entry: (typeof all)[number]) => number) =>
    printed.reduce((total, entry) => total + entry.line.quantity * count(entry), 0);
  const facesOf = ({ card, onlyFace }: CopyChoices) => (card ? printedFaces(card, onlyFace) : []);
  const costs = printed
    .flatMap(({ card }) => card?.faces ?? [])
    .flatMap(({ parts }) => parts ?? [])
    .map(({ manaCost }) => manaCost ?? "")
    .join("");
  const isCommander = ({ line }: (typeof all)[number]) => line.section === "commander";
  return {
    cards: sum(() => 1),
    faces: sum((entry) => (entry.card ? facesOf(entry).length : 1)),
    covers: [...printed.filter(isCommander), ...printed.filter((entry) => !isCommander(entry))]
      .flatMap((entry) => facesOf(entry)[0]?.face.previewUrl ?? [])
      .slice(0, MAX_COVERS),
    colors: [..."WUBRG"]
      .filter((color) => costs.includes(color))
      .map((color) => `{${color}}`)
      .join(""),
  };
}

/**
 * Ce que contient le deck, imprimé ou non. Les jetons se comptent à part.
 * `multiples` : les cartes différentes présentes au moins deux fois, même sur deux lignes.
 */
export function deckCounts(
  entries: ReadonlyArray<{
    line: Pick<DeckLine, "name" | "quantity" | "section">;
    card: Pick<Card, "name"> | null;
  }>,
): { cards: number; multiples: number; tokens: number } {
  const copies = new Map<string, number>();
  let tokens = 0;
  for (const { line, card } of entries) {
    const name = card?.name ?? line.name;
    if (line.section === "tokens") tokens += line.quantity;
    else copies.set(name, (copies.get(name) ?? 0) + line.quantity);
  }
  const quantities = [...copies.values()];
  return {
    cards: quantities.reduce((total, quantity) => total + quantity, 0),
    multiples: quantities.filter((quantity) => quantity > 1).length,
    tokens,
  };
}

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

type NamedEntry = { line: { name: string }; card: { name: string } | null };
/**
 * Le vrai nom du commandant. Une édition spéciale peut en porter un autre, que la liste recopie :
 * « Bartz Klauser » est Winota.
 */
export function commanderName(text: string, entries: readonly NamedEntry[]): string {
  const written = suggestedDeckNameFromText(text);
  const card = entries.find(({ line, card }) => card && line.name === written)?.card;
  return card?.name.split(" // ")[0] ?? written;
}

/** Nom du fichier PDF : celui du deck dans Vault, sinon le commandant. Windows refuse certains caractères. */
export function pdfFileName(
  text: string,
  savedName: string | null = null,
  entries: readonly NamedEntry[] = [],
): string {
  const name = (savedName ?? commanderName(text, entries))
    .replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[. ]+|[. ]+$/g, "");
  return `${name || "phyrexian-foundry"}.pdf`;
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

/** Un autre visuel ignore parfois le type ou le nom français : la carte garde ceux déjà connus. */
export function withType(
  card: Card,
  typeLine: string | undefined,
  printedNames?: string[] | undefined,
): Card {
  const isTyped = card.typeLine !== undefined || typeLine === undefined;
  const isNamed = card.printedNames !== undefined || !printedNames?.length;
  if (isTyped && isNamed) return card;
  return { ...card, ...(!isTyped && { typeLine }), ...(!isNamed && { printedNames }) };
}

/** Un visuel pour tous les exemplaires. Rend la même liste, le même objet, si rien ne change. */
export function chooseCard<E extends CopyChoices & { line: { line: number }; fallback: boolean }>(
  entries: E[],
  line: number,
  card: Card,
): E[] {
  const entry = entries.find((candidate) => candidate.line.line === line);
  if (!entry || (entry.card?.id === card.id && !entry.copyChoices)) return entries;
  return entries.map((candidate) =>
    candidate.line.line === line
      ? {
          ...clearCopies(candidate),
          card: withType(card, entry.card?.typeLine, entry.card?.printedNames),
          fallback: false,
        }
      : candidate,
  );
}

export function isEmptyDeck(deck: Pick<StoredDeckSnapshot, "text" | "entries">): boolean {
  return deck.text.trim() === "" && deck.entries.length === 0;
}

function sameLine(a: DeckLine, b: DeckLine): boolean {
  return (
    a.name.trim().toLowerCase() === b.name.trim().toLowerCase() &&
    a.set === b.set &&
    a.number === b.number &&
    a.section === b.section
  );
}

/** L'entrée déjà connue pour chaque nouvelle ligne, ou `null` s'il faut chercher sa carte. */
export function reuseCards<E extends { line: DeckLine; card: Card | null }>(
  lines: DeckLine[],
  previous: readonly E[],
): ((E & { card: Card }) | null)[] {
  const left = previous.filter((entry): entry is E & { card: Card } => entry.card !== null);
  return lines.map((line) => {
    const index = left.findIndex((entry) => sameLine(line, entry.line));
    // Chaque ancienne ligne sert une seule fois : un doublon garde ses deux choix.
    return index < 0 ? null : (left.splice(index, 1)[0] ?? null);
  });
}

/** Le contenu d'un deck : liste, cartes trouvées et quantités. La date ne compte pas. */
export const deckKey = ({ text, status, entries, printChoices }: StoredDeckSnapshot): string =>
  JSON.stringify([
    text,
    status,
    entries.map(({ line, card, fallback, lastNonZero, alternates, copyChoices, onlyFace }) => [
      line.line,
      line.quantity,
      line.name,
      line.section,
      line.set ?? null,
      line.number ?? null,
      card?.id ?? null,
      fallback,
      lastNonZero ?? null,
      alternates?.map(({ id }) => id) ?? null,
      copyChoices ?? null,
      onlyFace ?? null,
    ]),
    normalizePrintChoices(
      printChoices,
      entries.map((entry) => entry.line),
    ),
  ]);

export const isSameDeck = (a: StoredDeckSnapshot, b: StoredDeckSnapshot): boolean =>
  deckKey(a) === deckKey(b);
