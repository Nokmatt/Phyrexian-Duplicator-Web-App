import type { Card } from "./card.ts";
import type { DeckLine, DeckProblem } from "./decklist.ts";

/** Version du format enregistré. Toute autre valeur est illisible. */
export const PROJECT_VERSION = 1 as const;
/** Seul projet pour l'instant : le deck en cours. */
export const CURRENT_PROJECT_ID = "current";
/** Nombre de révisions conservées, la plus récente y compris. */
export const RETAINED_REVISIONS = 2;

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
