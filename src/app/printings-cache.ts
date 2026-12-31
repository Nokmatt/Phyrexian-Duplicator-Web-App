import type { Card } from "../domain/card.ts";
import type { Printing } from "../domain/printing.ts";

/** Listes d'éditions complètes déjà cherchées, gardées en mémoire pour la visite. */
const cache = new Map<string, Printing[]>();

export function printingCacheKey(card: Card): string {
  return card.oracleId ? `oracle:${card.oracleId}` : `name:${card.name}`;
}

export function getCachedPrintings(card: Card): Printing[] | undefined {
  return cache.get(printingCacheKey(card));
}

/** Une liste partielle n'est jamais gardée : seul le résultat complet entre en cache. */
export function setCachedPrintings(card: Card, printings: Printing[]): void {
  cache.set(printingCacheKey(card), printings);
}
