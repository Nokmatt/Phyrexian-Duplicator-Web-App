import { deckKey, type LibraryDeck, MAX_LIBRARY_DECKS } from "../domain/project.ts";
import { checkCreationLine, creationLine, importCreationLine, storedIds } from "./creations.ts";
import { type ProjectStore, parseExportText, projectStore } from "./project-store.ts";

/**
 * Tout Vault en un fichier : une ligne d'en-tête, une par deck, une par carte à soi. Il se lit ligne
 * par ligne, car les images de cent cartes ne tiendraient pas dans un seul texte.
 */
const VERSION = 1;
export const MAX_VAULT_BYTES = 2_000_000_000;
const DECK = '{"version":';
const CARD = '{"creation":';
const HEADER = '{"vault":';

/** Ce fichier est-il pour Vault entier, ou une carte seule ? Sinon, c'est un deck. */
export async function isVaultFile(file: Blob): Promise<boolean> {
  const start = await file.slice(0, 20).text();
  return start.startsWith(HEADER) || start.startsWith(CARD);
}

/** Où lire et ranger. Remplacé dans les essais. */
export type Shelf = {
  decks: Pick<ProjectStore, "listDecks" | "getDeck" | "exportDeck" | "importDeck">;
  cards: {
    ids: () => Promise<string[]>;
    line: (id: string) => Promise<string | null>;
    check: (line: string) => { id: string; name: string } | null;
    add: (line: string) => Promise<void>;
  };
};
const SHELF: Shelf = {
  decks: projectStore,
  cards: {
    ids: storedIds,
    line: creationLine,
    check: checkCreationLine,
    add: importCreationLine,
  },
};

/** De 0 à 1, et le nom de ce qui est en cours. */
export type Progress = (value: number, name: string) => void;

/** « Phyrexian Foundry 2027-01-31.json », à la date de l'appareil. */
export function vaultFileName(date: Date): string {
  const two = (value: number) => String(value).padStart(2, "0");
  return `Phyrexian Foundry ${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}.json`;
}

export type SaveResult =
  /** `missing` : illisibles ou trop gros, ils ne sont pas dans le fichier. */
  | { kind: "ok"; file: Blob; decks: number; cards: number; missing: number }
  | { kind: "unavailable" | "vaultTooLarge" };

export async function saveVault(
  savedAt: string,
  onProgress: Progress = () => {},
  { decks, cards }: Shelf = SHELF,
): Promise<SaveResult> {
  const list = await decks.listDecks();
  if (list.kind !== "ok") return { kind: "unavailable" };
  const ids = await cards.ids();
  const total = list.decks.length + ids.length;
  const saved = { decks: 0, cards: 0 };
  // Un morceau par ligne : le navigateur peut les ranger hors de la mémoire.
  const lines: Blob[] = [];
  let done = 0;
  for (const { id, name } of list.decks) {
    onProgress(done++ / total, name ?? "");
    const exported = await decks.exportDeck(id);
    if (!exported.ok) continue;
    lines.push(new Blob(["\n", exported.text]));
    saved.decks++;
  }
  for (const id of ids) {
    const line = await cards.line(id);
    const card = line && cards.check(line);
    onProgress(done++ / total, card ? card.name : "");
    // Ne jamais donner un fichier que l'import refuserait ensuite.
    if (!line || !card) continue;
    lines.push(new Blob(["\n", line]));
    saved.cards++;
  }
  const header = JSON.stringify({
    vault: VERSION,
    savedAt,
    decks: saved.decks,
    creations: saved.cards,
  });
  const file = new Blob([header, ...lines], { type: "application/json" });
  if (file.size > MAX_VAULT_BYTES) return { kind: "vaultTooLarge" };
  return { kind: "ok", file, ...saved, missing: total - saved.decks - saved.cards };
}

async function* linesOf(file: Blob): AsyncGenerator<string> {
  const reader = file.stream().pipeThrough(new TextDecoderStream()).getReader();
  let pieces: string[] = [];
  for (;;) {
    const { done, value = "" } = await reader.read();
    const [first = "", ...others] = value.split("\n");
    pieces.push(first);
    for (const next of others) {
      yield pieces.join("").trim();
      pieces = [next];
    }
    if (done) break;
  }
  yield pieces.join("").trim();
}

type Counts = { decks: number; cards: number };
type Entry =
  | { kind: "deck"; line: string; name: string; snapshot: LibraryDeck["snapshot"] }
  | { kind: "card"; line: string; name: string; id: string };
type Refusal = "invalid" | "unknownVersion" | "truncated";

function readHeader(line: string): Counts | Refusal {
  // Une carte exportée seule n'a pas d'en-tête.
  if (line.startsWith(CARD)) return { decks: 0, cards: 1 };
  let header: { vault?: unknown; decks?: unknown; creations?: unknown };
  try {
    header = JSON.parse(line);
  } catch {
    return "invalid";
  }
  if (header.vault !== VERSION) return "unknownVersion";
  const { decks, creations: cards } = header;
  return typeof decks === "number" && typeof cards === "number" ? { decks, cards } : "invalid";
}

function readEntry(line: string, { cards }: Shelf): Entry | Refusal {
  if (line.startsWith(CARD)) {
    const card = cards.check(line);
    return card ? { kind: "card", line, ...card } : "invalid";
  }
  const deck = line.startsWith(DECK) ? parseExportText(line) : null;
  if (deck?.kind === "ok") return { ...deck, kind: "deck", line };
  return deck?.kind === "unknownVersion" ? "unknownVersion" : "invalid";
}

/** Donne chaque ligne vérifiée à `use`. Une seule ligne abîmée ou manquante refuse le fichier. */
async function readVault(
  file: Blob,
  shelf: Shelf,
  use: (entry: Entry, done: number, total: number) => Promise<void> | void,
): Promise<Refusal | null> {
  let expected: Counts | null = null;
  const seen: Counts = { decks: 0, cards: 0 };
  for await (const line of linesOf(file)) {
    if (!expected) {
      const header = readHeader(line);
      if (typeof header === "string") return header;
      expected = header;
      if (!line.startsWith(CARD)) continue;
    }
    if (line === "") continue;
    const entry = readEntry(line, shelf);
    if (typeof entry === "string") return entry;
    await use(entry, seen.decks + seen.cards, expected.decks + expected.cards);
    seen[entry.kind === "deck" ? "decks" : "cards"]++;
  }
  return seen.decks === expected?.decks && seen.cards === expected.cards ? null : "truncated";
}

export type RestoreResult =
  | { kind: "ok" | "partial"; added: Counts; present: Counts }
  | { kind: Refusal | "tooManyDecks" | "unavailable" | "vaultTooLarge" };

/** Ajoute ce qui manque. Rien n'est écrit avant que tout le fichier soit vérifié. */
export async function restoreVault(
  file: Blob,
  copyWord: string,
  onProgress: Progress = () => {},
  shelf: Shelf = SHELF,
): Promise<RestoreResult> {
  if (file.size > MAX_VAULT_BYTES) return { kind: "vaultTooLarge" };
  const { decks, cards } = shelf;
  const list = await decks.listDecks();
  if (list.kind !== "ok") return { kind: "unavailable" };
  // Seulement ce qui était là avant : deux decks pareils sous deux noms reviennent tous les deux.
  const knownDecks = new Set<string>();
  for (const { id } of list.decks) {
    const found = await decks.getDeck(id);
    if (found.kind === "ok") knownDecks.add(deckKey(found.deck.snapshot));
  }
  const knownCards = new Set(await cards.ids());

  let newDecks = 0;
  const refusal = await readVault(file, shelf, (entry, done, total) => {
    onProgress(done / total / 2, entry.name);
    if (entry.kind === "deck" && !knownDecks.has(deckKey(entry.snapshot))) newDecks++;
  }).catch((): Refusal => "invalid");
  if (refusal) return { kind: refusal };
  if (newDecks > 0 && list.decks.length + newDecks > MAX_LIBRARY_DECKS)
    return { kind: "tooManyDecks" };

  const added: Counts = { decks: 0, cards: 0 };
  const present: Counts = { decks: 0, cards: 0 };
  try {
    const changed = await readVault(file, shelf, async (entry, done, total) => {
      onProgress(0.5 + done / total / 2, entry.name);
      if (entry.kind === "deck") {
        if (knownDecks.has(deckKey(entry.snapshot))) present.decks++;
        else if ((await decks.importDeck(entry.line, copyWord)).ok) added.decks++;
        else throw new Error("Deck non enregistré");
      } else if (knownCards.has(entry.id)) present.cards++;
      else {
        await cards.add(entry.line);
        knownCards.add(entry.id);
        added.cards++;
      }
    });
    return { kind: changed ? "partial" : "ok", added, present };
  } catch {
    return { kind: "partial", added, present };
  }
}
